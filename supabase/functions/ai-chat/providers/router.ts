// supabase/functions/ai-chat/providers/router.ts
// Opens a streaming round on the first model that works. A rate-limited model
// is put on cooldown and skipped immediately; there is no waiting on 429.
// When every model of one service is refused, the next service is tried
// (see registry.ts for the services and their order).

import { MAX_OUTPUT_TOKENS, MAX_QUEUE_WAIT_MS } from "../config.ts";
import type { OAIMessage } from "../types.ts";
import { sleep } from "../lib/util.ts";
import {
  cooldownLeftMs,
  isUnsuitable,
  markCooldown,
  markUnsuitable,
  soonestReadyMs,
} from "./cooldown.ts";
import {
  outputTokenLimit,
  shrinkForOutputLimit,
  shrinkForTokenLimit,
} from "./budget.ts";
import { effortFor, requestRound } from "./groq.ts";
import { activeProviders, type Provider } from "./registry.ts";
import type { ToolOptions } from "./types.ts";

export type OpenSuccess = {
  readonly ok: true;
  readonly body: ReadableStream<Uint8Array>;
  readonly model: string;
  readonly withTools: boolean;
};

export type OpenFailure = {
  readonly ok: false;
  readonly error: string;
  readonly retryable: boolean;
};

export type OpenResult = OpenSuccess | OpenFailure;

type PassResult =
  | {
      readonly kind: "ok";
      readonly body: ReadableStream<Uint8Array>;
      readonly model: string;
    }
  | {
      readonly kind: "failed";
      readonly error: string;
      readonly retryable: boolean;
      readonly sawBadRequest: boolean;
      readonly rateLimited: boolean;
    };

async function tryModels(
  provider: Provider,
  models: readonly string[],
  messages: readonly OAIMessage[],
  tools: ToolOptions,
  master: AbortSignal,
  mayWait: boolean,
): Promise<PassResult> {
  const { apiKey, endpoint } = provider;
  const usable = (model: string): boolean =>
    cooldownLeftMs(model) === 0 && !isUnsuitable(model);

  let ready = models.filter(usable);

  // Waiting for a cooldown is only worth it when no other service is left.
  if (ready.length === 0 && mayWait) {
    const wait = soonestReadyMs(models);

    if (wait <= MAX_QUEUE_WAIT_MS) {
      await sleep(wait + 100);
      ready = models.filter(usable);
    }
  }

  if (ready.length === 0) {
    return {
      kind: "failed",
      error: "All AI models are rate limited right now.",
      retryable: true,
      sawBadRequest: false,
      rateLimited: true,
    };
  }

  let lastError = "No AI model answered.";
  let sawBadRequest = false;
  let rateLimited = false;

  for (const model of ready) {
    if (master.aborted) {
      break;
    }

    const effort = effortFor(tools);
    let round = await requestRound(
      apiKey,
      model,
      messages,
      tools,
      master,
      effort,
      MAX_OUTPUT_TOKENS,
      endpoint,
    );

    // Refused only because this minute's token allowance is nearly used up
    // (429) or because input plus the room reserved for the answer exceeds
    // the model's per-minute limit on its own (413): ask the same model again
    // with less room for the answer, if that fits. A 413 whose input alone
    // exceeds the limit returns null here and falls through unchanged.
    if (!round.ok && (round.status === 429 || round.status === 413)) {
      const outputLimit = outputTokenLimit(round.error);
      const smaller =
        outputLimit !== null
          ? shrinkForOutputLimit(outputLimit, MAX_OUTPUT_TOKENS, effort)
          : shrinkForTokenLimit(round.error, MAX_OUTPUT_TOKENS, effort);

      if (smaller) {
        round = await requestRound(
          apiKey,
          model,
          messages,
          tools,
          master,
          smaller.effort,
          smaller.maxTokens,
          endpoint,
        );
      } else if (outputLimit !== null) {
        // The model may produce too little per minute for any useful answer:
        // it is set aside for a while instead of being tried every time.
        markUnsuitable(model);
        console.log(
          JSON.stringify({ event: "model_unsuitable", model, outputLimit }),
        );
      }
    }

    if (round.ok) {
      // Which model answered; never any user text.
      console.log(
        JSON.stringify({ event: "model_used", provider: provider.name, model }),
      );

      return { kind: "ok", body: round.body, model };
    }

    console.error(
      `${provider.name} model ${model} failed (status ${round.status}): ${round.error.slice(0, 500)}`,
    );

    lastError = round.error;

    if (round.status === 429) {
      rateLimited = true;
      markCooldown(model, round.retryAfterMs);
    } else if (round.status === 400) {
      sawBadRequest = true;
    } else {
      markCooldown(model, 10_000);
    }
  }

  return {
    kind: "failed",
    error: lastError,
    retryable: !sawBadRequest,
    sawBadRequest,
    rateLimited,
  };
}

// True when any message carries a photo: only vision models can read those.
export function hasPhotos(messages: readonly OAIMessage[]): boolean {
  return messages.some(
    (message) =>
      message.role === "user" &&
      typeof message.content !== "string" &&
      message.content.some((part) => part.type === "image_url"),
  );
}

// Tries each service in order and returns the first round that opens. The
// failure it returns is the last one seen, but "rate limited" and "bad
// request" are remembered from every service.
async function tryProviders(
  providers: readonly Provider[],
  exclude: ReadonlySet<string>,
  messages: readonly OAIMessage[],
  tools: ToolOptions,
  master: AbortSignal,
): Promise<PassResult> {
  let last: PassResult | null = null;
  let sawBadRequest = false;
  let rateLimited = false;

  for (const [index, provider] of providers.entries()) {
    const models = provider.models.filter((model) => !exclude.has(model));

    if (models.length === 0) {
      continue;
    }

    const result = await tryModels(
      provider,
      models,
      messages,
      tools,
      master,
      index === providers.length - 1,
    );

    if (result.kind === "ok") {
      return result;
    }

    last = result;
    sawBadRequest = sawBadRequest || result.sawBadRequest;
    rateLimited = rateLimited || result.rateLimited;

    if (master.aborted) {
      break;
    }
  }

  return last
    ? { ...last, sawBadRequest, rateLimited }
    : {
        kind: "failed",
        error: "No AI model is left to try.",
        retryable: true,
        sawBadRequest: false,
        rateLimited: false,
      };
}

export async function openRound(
  messages: readonly OAIMessage[],
  toolOptions: ToolOptions,
  master: AbortSignal,
  exclude: ReadonlySet<string>,
): Promise<OpenResult> {
  // Every round of a conversation that holds a photo goes to a vision model;
  // all other requests use the normal models.
  const providers = activeProviders(hasPhotos(messages));

  if (providers.length === 0) {
    return {
      ok: false,
      error: "GROQ_API_KEY is not configured.",
      retryable: false,
    };
  }

  const anyModel = providers.some((provider) =>
    provider.models.some((model) => !exclude.has(model)),
  );

  if (!anyModel) {
    return {
      ok: false,
      error: "No AI model is left to try.",
      retryable: true,
    };
  }

  let tools = toolOptions;

  while (true) {
    const result = await tryProviders(providers, exclude, messages, tools, master);

    if (result.kind === "ok") {
      return {
        ok: true,
        body: result.body,
        model: result.model,
        withTools: tools !== null,
      };
    }

    // A 400 with tools usually means the model rejected the tool format:
    // retry once without tools before giving up.
    if (result.sawBadRequest && tools !== null) {
      tools = null;
      continue;
    }

    return {
      ok: false,
      // The raw refusal of the model service is for the logs, not for the user.
      error: result.rateLimited
        ? "The AI models are busy for a few seconds. Please try again."
        : result.error.slice(0, 300),
      retryable: result.retryable,
    };
  }
}

// supabase/functions/ai-chat/providers/groq.ts
// One streaming request to Groq, and a reader that turns the stream into a turn.

import {
  GROQ_ENDPOINT,
  MAX_OUTPUT_TOKENS,
  TEMPERATURE,
} from "../config.ts";
import type { OAIMessage } from "../types.ts";
import { describeError, getOptionalEnv, isRecord } from "../lib/util.ts";
import { createAttempt, readSseData } from "../lib/http.ts";
import { parseRetryDelayMs } from "./cooldown.ts";
import type {
  ModelTurn,
  ParsedToolCall,
  RoundResult,
  ToolOptions,
} from "./types.ts";

export type ReasoningEffort = "low" | "medium" | "high";

// How hard the model that WRITES the answer thinks: "high" by default. The
// router and the freshness check stay on "low" because the answer waits for
// them and they have a short time limit. The secret GROQ_REASONING_EFFORT can
// set this to low, medium or high.
export function answerEffort(): ReasoningEffort {
  const value = getOptionalEnv("GROQ_REASONING_EFFORT")?.trim().toLowerCase();

  return value === "low" || value === "medium" || value === "high"
    ? value
    : "high";
}

// Choosing a tool and its arguments needs little thinking, and the user waits
// for it, so a round that must call a tool thinks one step lower than the
// round that writes the answer.
export function effortFor(tools: ToolOptions): ReasoningEffort {
  const effort = tools === null ? "low" : answerEffort();

  if (tools !== null && tools.toolChoice === "required" && effort === "high") {
    return "medium";
  }

  return effort;
}

// Some services insist that every message has text. A turn that only called a
// tool has none (null on Groq), so for them it becomes an empty string.
function withTextEverywhere(
  messages: readonly OAIMessage[],
): readonly OAIMessage[] {
  return messages.map((message) =>
    message.role === "assistant" && message.content === null
      ? { ...message, content: "" }
      : message,
  );
}

export async function requestRound(
  apiKey: string,
  model: string,
  messages: readonly OAIMessage[],
  toolOptions: ToolOptions,
  master: AbortSignal,
  effort: ReasoningEffort = "low",
  maxTokens: number = MAX_OUTPUT_TOKENS,
  endpoint: string = GROQ_ENDPOINT,
): Promise<RoundResult> {
  const attempt = createAttempt(master);

  try {
    // Any other OpenAI-style service gets only the long-standing field names;
    // the Groq-specific ones stay on Groq.
    const isGroq = endpoint === GROQ_ENDPOINT;

    const payload: Record<string, unknown> = {
      model,
      messages: isGroq ? messages : withTextEverywhere(messages),
      temperature: TEMPERATURE,
      stream: true,
    };

    if (isGroq) {
      payload.max_completion_tokens = maxTokens;
    } else {
      payload.max_tokens = maxTokens;
    }

    if (isGroq && model.includes("gpt-oss")) {
      payload.reasoning_effort = effort;
    }

    if (toolOptions) {
      payload.tools = toolOptions.tools;
      payload.tool_choice = toolOptions.toolChoice;
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: attempt.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      const headerSeconds = Number(response.headers.get("retry-after"));
      const retryAfterMs =
        Number.isFinite(headerSeconds) && headerSeconds > 0
          ? Math.ceil(headerSeconds * 1_000)
          : parseRetryDelayMs(errorText);

      return {
        ok: false,
        status: response.status,
        error:
          errorText.slice(0, 500) ||
          `Groq request failed with status ${response.status}.`,
        retryAfterMs,
      };
    }

    if (!response.body) {
      return {
        ok: false,
        status: 502,
        error: "Groq returned an empty stream.",
        retryAfterMs: null,
      };
    }

    return { ok: true, body: response.body };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: describeError(error),
      retryAfterMs: null,
    };
  } finally {
    attempt.clearConnectTimer();
  }
}

function extractDelta(payload: unknown): Record<string, unknown> | null {
  if (!isRecord(payload)) {
    return null;
  }

  const choices = payload.choices;

  if (!Array.isArray(choices) || choices.length === 0) {
    return null;
  }

  const first: unknown = choices[0];

  if (!isRecord(first) || !isRecord(first.delta)) {
    return null;
  }

  return first.delta;
}

// Why the model stopped ("stop", "length", "tool_calls", ...), when stated.
function finishReasonOf(payload: unknown): string | null {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) {
    return null;
  }

  const first: unknown = payload.choices[0];

  return isRecord(first) &&
    typeof first.finish_reason === "string" &&
    first.finish_reason
    ? first.finish_reason.slice(0, 30)
    : null;
}

// Yields text chunks as they arrive and returns the full turn at the end.
// A turn whose text starts with "{" or a code fence is not streamed: it may be
// a tool call written as text, which must never be shown to the user. Its text
// is returned whole with held = true and the caller decides (see
// text-tool-call.ts). Ordinary answers stream as before.
export async function* readTurn(
  body: ReadableStream<Uint8Array>,
  model: string,
): AsyncGenerator<string, ModelTurn, void> {
  let text = "";
  let decided = false;
  let held = false;
  let flushed = 0;
  let finish = "";
  let thought = false;
  const calls = new Map<number, { id: string; name: string; args: string }>();

  for await (const data of readSseData(body)) {
    if (data === "[DONE]") {
      break;
    }

    if (!data) {
      continue;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(data);
    } catch {
      continue;
    }

    finish = finishReasonOf(parsed) ?? finish;

    const delta = extractDelta(parsed);

    if (!delta) {
      continue;
    }

    if (
      (typeof delta.reasoning === "string" && delta.reasoning) ||
      (typeof delta.reasoning_content === "string" && delta.reasoning_content)
    ) {
      thought = true;
    }

    const content = delta.content;

    if (typeof content === "string" && content) {
      text += content;

      if (!decided) {
        const first = text.trimStart()[0];

        if (first !== undefined) {
          decided = true;
          held = first === "{" || first === "`";
        }
      }

      if (decided && !held) {
        yield text.slice(flushed);
        flushed = text.length;
      }
    }

    const toolDeltas = delta.tool_calls;

    if (Array.isArray(toolDeltas)) {
      for (const item of toolDeltas) {
        if (!isRecord(item)) {
          continue;
        }

        const index = typeof item.index === "number" ? item.index : 0;
        const fn = isRecord(item.function) ? item.function : {};
        const current = calls.get(index) ?? { id: "", name: "", args: "" };

        if (typeof item.id === "string" && item.id) {
          current.id = item.id;
        }

        if (typeof fn.name === "string" && fn.name && !current.name) {
          current.name = fn.name;
        }

        if (typeof fn.arguments === "string") {
          current.args += fn.arguments;
        }

        calls.set(index, current);
      }
    }
  }

  const toolCalls: ParsedToolCall[] = [...calls.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, call]) => ({
      id: call.id || `call_${index}`,
      name: call.name,
      arguments: call.args,
    }))
    .filter((call) => call.name);

  return {
    text,
    toolCalls,
    model,
    ...(held ? { held: true } : {}),
    ...(finish ? { finish } : {}),
    ...(thought ? { thought: true } : {}),
  };
}

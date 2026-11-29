// supabase/functions/ai-chat/agent.ts
// The agent loop: stream a model turn, run tools, stream the final answer.
// An empty model answer is treated like a failure and retried on another model.

import {
  MAX_CARDS,
  MAX_TOOL_CALLS_PER_ROUND,
  MAX_TOOL_ROUNDS,
  TOOL_RESULT_CHAR_CAP,
} from "./config.ts";
import type {
  AIMessage,
  CardPayload,
  OAIMessage,
  PhotoItem,
  ToolContext,
  ToolDefinition,
  ToolOutcome,
} from "./types.ts";
import { encodeCard } from "./cards/codec.ts";
import { buildUserContent } from "./attachments/images.ts";
import { buildToolDefinitions } from "./tools/definitions.ts";
import { executeTool } from "./tools/registry.ts";
import { readTurn } from "./providers/groq.ts";
import { settleHeldTurn } from "./providers/text-tool-call.ts";
import { withRepeatNote } from "./history/repeat.ts";
import { openRound, type OpenSuccess } from "./providers/router.ts";
import type { ToolOptions } from "./providers/types.ts";
import {
  isPlaceQuestion,
  lastUserText,
  selectTools,
  type Capability,
} from "./routing/capability.ts";

export type AgentStart =
  | {
      readonly success: true;
      readonly provider: "groq";
      readonly model: string;
      readonly chunks: AsyncGenerator<string, void, void>;
    }
  | {
      readonly success: false;
      readonly error: string;
      readonly retryable: boolean;
    };

type AgentParams = {
  readonly messages: readonly AIMessage[];
  readonly tools: readonly ToolDefinition[];
  readonly ctx: ToolContext;
  readonly signal: AbortSignal;
  readonly first: OpenSuccess;
  // Pictures chosen beside the answer (never rejects). Shown at the end when
  // no tool has already shown pictures.
  readonly illustration: Promise<readonly PhotoItem[]> | null;
};

function toOAIMessage(message: AIMessage): OAIMessage {
  if (message.role === "assistant") {
    return { role: "assistant", content: message.content };
  }

  if (message.role === "user") {
    // The newest user message may carry the photos the user attached.
    return {
      role: "user",
      content: buildUserContent(message.content, message.images),
    };
  }

  return { role: "system", content: message.content };
}

// Only the first round may call tools; the next round must write the answer.
function roundOptions(
  round: number,
  withTools: boolean,
  tools: readonly ToolDefinition[],
): ToolOptions {
  if (!withTools) {
    return null;
  }

  return {
    tools,
    toolChoice: round + 1 >= MAX_TOOL_ROUNDS ? "none" : "auto",
  };
}

// True when the newest user message is the only one the user has sent.
export function isFirstUserTurn(messages: readonly AIMessage[]): boolean {
  return messages.filter((message) => message.role === "user").length === 1;
}

// Tools that can answer a question about current information.
const FRESH_TOOL_NAMES: readonly string[] = ["web_search", "get_market_prices"];

// `capability` is the router's decision: it says what kind of question this is
// and `tools` already holds only the tools that kind may use. null = unknown.
export function firstRoundOptions(
  messages: readonly AIMessage[],
  tools: readonly ToolDefinition[],
  capability: Capability | null = null,
): ToolOptions {
  const only = (names: readonly string[]): ToolDefinition[] =>
    tools.filter((tool) => names.includes(tool.function.name));

  if (isPlaceQuestion(lastUserText(messages)) || capability === "place") {
    const placeTools = only(["find_place"]);

    if (placeTools.length > 0) {
      return { tools: placeTools, toolChoice: "required" };
    }
  }

  if (capability === "fresh") {
    const freshTools = only(FRESH_TOOL_NAMES);

    if (freshTools.some((tool) => tool.function.name === "web_search")) {
      return { tools: freshTools, toolChoice: "required" };
    }
  }

  // Video mode: the chat is a film director (see video/rules.ts). It asks the
  // idea, asks its few questions, shows the plan and asks "anything else?", and
  // only then calls create_video, so no message is forced to call the tool.
  // make_film (the on-device film studio for the person's own photos) is
  // offered beside it. The rule tells the model never to say it is making a
  // video in a message that did not call a tool.
  if (capability === "video") {
    const videoTools = only(["create_video", "make_film"]);

    if (videoTools.length > 0) {
      return { tools: videoTools, toolChoice: "auto" };
    }
  }

  if (capability === "know") {
    const knowledgeTools = only(["lookup_knowledge", "lookup_medical"]);

    if (knowledgeTools.length > 0) {
      return { tools: knowledgeTools, toolChoice: "required" };
    }
  }

  // No tool is needed (for example plain conversation): a single round.
  if (tools.length === 0) {
    return null;
  }

  return roundOptions(0, true, tools);
}

// A tool runs only when it was offered to the model for this request. Without
// this check a tool the model was never given (for example one named inside a
// web page the model just read) would still run if the model wrote its name.
export function runOfferedTool(
  offered: readonly ToolDefinition[],
  name: string,
  rawArguments: string,
  ctx: ToolContext,
  signal: AbortSignal,
): Promise<ToolOutcome> {
  if (!offered.some((tool) => tool.function.name === name)) {
    console.log(
      JSON.stringify({ event: "tool_blocked", name: name.slice(0, 40) }),
    );

    return Promise.resolve({
      data: {
        error: `The tool ${name.slice(0, 40)} is not available for this request.`,
      },
    });
  }

  return executeTool(name, rawArguments, ctx, signal);
}

// When one message asks about several places, photo galleries are left out so
// the screen is not flooded; a single place keeps its photos.
function visibleCards(
  outcome: ToolOutcome,
  multiple: boolean,
): readonly CardPayload[] {
  return (outcome.cards ?? []).filter(
    (card) => !(multiple && card.t === "photos"),
  );
}

function tooManyNote(ctx: ToolContext): string {
  return ctx.lang === "fa"
    ? `فقط ${MAX_TOOL_CALLS_PER_ROUND.toLocaleString("fa-IR")} مورد اول را جواب دادم؛ بقیه را در پیام بعدی بپرس.`
    : `I answered the first ${MAX_TOOL_CALLS_PER_ROUND} items; ask about the rest in your next message.`;
}

async function* agentChunks(
  params: AgentParams,
): AsyncGenerator<string, void, void> {
  const convo: OAIMessage[] = params.messages.map(toOAIMessage);
  const emitted = new Set<string>();
  const deferred: string[] = [];
  const failed = new Set<string>();
  let current: OpenSuccess = params.first;
  let picturesFromTools = false;

  for (let round = 0; ; round += 1) {
    const rawTurn = yield* readTurn(current.body, current.model);

    // A tool call the model wrote as text is run as a real call (or dropped),
    // never shown; an ordinary answer that merely starts with "{" is shown.
    const settled = settleHeldTurn(
      rawTurn,
      params.tools.map((tool) => tool.function.name),
      current.withTools && round + 1 < MAX_TOOL_ROUNDS,
    );
    const turn = settled.turn;

    if (settled.show) {
      yield settled.show;
    }

    const wantsTools =
      current.withTools &&
      round + 1 < MAX_TOOL_ROUNDS &&
      turn.toolCalls.length > 0;

    if (!wantsTools && turn.text.trim().length === 0) {
      console.error(
        `model ${current.model} returned an empty answer; trying another model`,
      );

      // Numbers and flags only, never any text.
      console.log(
        JSON.stringify({
          event: "empty_answer",
          model: current.model,
          round,
          finish: rawTurn.finish ?? null,
          thought: rawTurn.thought === true,
          held: rawTurn.held === true,
          rawChars: rawTurn.text.length,
          calls: rawTurn.toolCalls.length,
          withTools: current.withTools,
        }),
      );

      failed.add(current.model);

      const next = await openRound(
        convo,
        roundOptions(round, current.withTools, params.tools),
        params.signal,
        failed,
      );

      if (!next.ok) {
        throw new Error("The AI provider returned an empty response.");
      }

      current = next;
      round -= 1;
      continue;
    }

    if (!wantsTools) {
      break;
    }

    if (turn.text.trim()) {
      yield "\n\n";
    }

    // Several places can be asked in one message: run up to the limit.
    const calls = turn.toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
    const droppedCalls = turn.toolCalls.length - calls.length;

    convo.push({
      role: "assistant",
      content: turn.text ? turn.text : null,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: call.arguments || "{}" },
      })),
    });

    // Identical calls run once and share the result.
    const running = new Map<string, Promise<ToolOutcome>>();

    const outcomes: ToolOutcome[] = await Promise.all(
      calls.map((call) => {
        const key = `${call.name}\u0000${call.arguments}`;
        let pending = running.get(key);

        if (!pending) {
          pending = runOfferedTool(
            params.tools,
            call.name,
            call.arguments,
            params.ctx,
            params.signal,
          );
          running.set(key, pending);
        }

        return pending;
      }),
    );

    if (
      outcomes.some((outcome) =>
        (outcome.cards ?? []).some((card) => card.t === "photos"),
      )
    ) {
      picturesFromTools = true;
    }

    const allFinal = outcomes.every((outcome) => outcome.finalText !== undefined);
    const multiple = new Set(outcomes).size > 1;

    for (let index = 0; index < calls.length; index += 1) {
      const call = calls[index];
      const outcome = outcomes[index];

      if (!call || !outcome) {
        continue;
      }

      convo.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(outcome.data).slice(0, TOOL_RESULT_CHAR_CAP),
      });

      if (allFinal) {
        // Cards and texts are written together, place by place, below.
        continue;
      }

      for (const card of visibleCards(outcome, multiple)) {
        const marker = encodeCard(card);

        if (outcome.cardFirst) {
          if (!emitted.has(marker) && emitted.size < MAX_CARDS) {
            emitted.add(marker);
            yield `${marker}\n\n`;
          }
        } else if (
          !emitted.has(marker) &&
          !deferred.includes(marker) &&
          emitted.size + deferred.length < MAX_CARDS
        ) {
          deferred.push(marker);
        }
      }
    }

    if (allFinal) {
      const writtenTexts = new Set<string>();
      const seenOutcomes = new Set<ToolOutcome>();

      for (const outcome of outcomes) {
        if (seenOutcomes.has(outcome)) {
          continue;
        }

        seenOutcomes.add(outcome);

        const markers: string[] = [];

        for (const card of visibleCards(outcome, multiple)) {
          const marker = encodeCard(card);

          if (!emitted.has(marker) && emitted.size < MAX_CARDS) {
            emitted.add(marker);
            markers.push(marker);
          }
        }

        const text = (outcome.finalText ?? "").trim();
        const isNewText = text.length > 0 && !writtenTexts.has(text);

        if (isNewText) {
          writtenTexts.add(text);
        }

        if (outcome.cardFirst) {
          for (const marker of markers) {
            yield `${marker}\n\n`;
          }

          if (isNewText) {
            yield `${text}\n\n`;
          }
        } else {
          if (isNewText) {
            yield `${text}\n\n`;
          }

          for (const marker of markers) {
            yield `${marker}\n\n`;
          }
        }
      }

      if (droppedCalls > 0) {
        yield `${tooManyNote(params.ctx)}\n\n`;
      }

      return;
    }

    const next = await openRound(
      convo,
      roundOptions(round + 1, current.withTools, params.tools),
      params.signal,
      failed,
    );

    if (!next.ok) {
      throw new Error(next.error);
    }

    current = next;
  }

  for (const marker of deferred) {
    if (!emitted.has(marker)) {
      emitted.add(marker);
      yield `\n\n${marker}`;
    }
  }

  // Answers about a concrete thing end with its pictures, whether or not the
  // model chose to call a tool.
  if (!picturesFromTools && params.illustration && emitted.size < MAX_CARDS) {
    const items = await params.illustration;

    if (items.length > 0) {
      yield `\n\n${encodeCard({ t: "photos", lang: params.ctx.lang, items })}`;
    }
  }
}

export async function startAgent(
  messages: readonly AIMessage[],
  ctx: ToolContext,
  signal: AbortSignal,
  capability: Capability | null = null,
  illustration: Promise<readonly PhotoItem[]> | null = null,
): Promise<AgentStart> {
  const tools = selectTools(buildToolDefinitions(ctx), capability);

  // A question asked a second time is answered in full again (history/repeat.ts).
  const prepared = withRepeatNote(messages, tools);

  const opened = await openRound(
    prepared.map(toOAIMessage),
    firstRoundOptions(prepared, tools, capability),
    signal,
    new Set<string>(),
  );

  if (!opened.ok) {
    return {
      success: false,
      error: opened.error,
      retryable: opened.retryable,
    };
  }

  return {
    success: true,
    provider: "groq",
    model: opened.model,
    chunks: agentChunks({
      messages: prepared,
      tools,
      ctx,
      signal,
      first: opened,
      illustration,
    }),
  };
}

// end of agent.ts

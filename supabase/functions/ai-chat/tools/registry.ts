// supabase/functions/ai-chat/tools/registry.ts
// Dispatches a tool call from the model to its implementation.

import type { ToolContext, ToolOutcome } from "../types.ts";
import { describeError, isRecord } from "../lib/util.ts";
import { runGetDatetime } from "./datetime.ts";
import { runFindPlace } from "./places.ts";
import { runWebSearch } from "./web.ts";
import { runRemember } from "./remember.ts";
import { runMarketPrices } from "./prices.ts";
import { runKnowledgeLookup } from "./knowledge.ts";
import { runMedicalLookup } from "./medical.ts";
import { runMakeFilm } from "./film.ts";
import { runCreateVideo } from "./video.ts";

function parseToolArguments(raw: string): Record<string, unknown> {
  if (!raw.trim()) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const PICTURES_NOTE =
  "Freely licensed pictures with credits are already shown to the user right under your answer. Never say that no picture was found, never describe or promise pictures, and never mention this note.";

// Whatever tool found the pictures, the model is told, so it cannot claim that
// none exist (or invent what they show) while the app displays them.
function withPicturesNote(outcome: ToolOutcome): ToolOutcome {
  const shown = (outcome.cards ?? []).some((card) => card.t === "photos");

  if (!shown || !isRecord(outcome.data)) {
    return outcome;
  }

  return { ...outcome, data: { ...outcome.data, pictures: PICTURES_NOTE } };
}

async function runTool(
  name: string,
  rawArguments: string,
  ctx: ToolContext,
  signal: AbortSignal,
): Promise<ToolOutcome> {
  const args = parseToolArguments(rawArguments);

  try {
    switch (name) {
      case "get_datetime":
        return runGetDatetime(args, ctx);
      case "find_place":
        return await runFindPlace(args, ctx, signal);
      case "web_search":
        return await runWebSearch(args, ctx, signal);
      case "get_market_prices":
        return await runMarketPrices(args, ctx, signal);
      case "lookup_knowledge":
        return await runKnowledgeLookup(args, ctx, signal);
      case "lookup_medical":
        return await runMedicalLookup(args, ctx, signal);
      case "remember":
        return await runRemember(args, ctx);
      case "create_video":
        return await runCreateVideo(args, ctx);
      case "make_film":
        return runMakeFilm(args, ctx);
      default:
        return { data: { error: `Unknown tool: ${name}` } };
    }
  } catch (error) {
    console.error(`tool ${name} threw: ${describeError(error)}`);

    return { data: { error: describeError(error) } };
  }
}

// What is logged: the tool name, the time, success and the number of results.
// Never the question, the arguments or the answer (privacy).
function summarize(outcome: ToolOutcome): { ok: boolean; results: number } {
  const data = outcome.data;

  if (!isRecord(data)) {
    return { ok: true, results: 0 };
  }

  const count = (key: string): number => {
    const value = data[key];

    return Array.isArray(value) ? value.length : 0;
  };

  const results = count("results") + count("topics") + count("studies");

  return { ok: typeof data.error !== "string", results };
}

export async function executeTool(
  name: string,
  rawArguments: string,
  ctx: ToolContext,
  signal: AbortSignal,
): Promise<ToolOutcome> {
  const started = Date.now();
  const outcome = withPicturesNote(await runTool(name, rawArguments, ctx, signal));
  const { ok, results } = summarize(outcome);

  console.log(
    JSON.stringify({
      event: "tool",
      name: name.slice(0, 40),
      ms: Date.now() - started,
      ok,
      results,
    }),
  );

  return outcome;
}

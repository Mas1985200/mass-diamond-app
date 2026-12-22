// tests/prompt/answer-quality.test.ts
// Every model route receives the same evidence, speech-understanding and
// Persian proofreading rules. These tests are deterministic and offline.

import test from "node:test";
import assert from "node:assert/strict";

import {
  ANSWER_QUALITY_RULES,
  buildSystemPrompt,
} from "../../supabase/functions/ai-chat/prompt/system.ts";
import type { Capability } from "../../supabase/functions/ai-chat/routing/capability.ts";
import type { ToolContext } from "../../supabase/functions/ai-chat/types.ts";

const ctx: ToolContext = {
  now: new Date("2026-12-20T12:00:00Z"),
  timeZone: "Europe/Berlin",
  location: null,
  lang: "fa",
  tavilyKey: "test-key",
  memory: null,
};

const capabilities: ReadonlyArray<Capability | null> = [
  null, "chat", "know", "fresh", "place", "time", "attach", "video",
];

test("accuracy, evidence and proofreading rules are always present", () => {
  for (const capability of capabilities) {
    const prompt = buildSystemPrompt(ctx, undefined, capability);
    for (const rule of ANSWER_QUALITY_RULES.filter(Boolean)) {
      assert.ok(prompt.includes(rule), `missing rule for ${String(capability)}: ${rule}`);
    }
  }
});

test("unclear speech transcripts are clarified rather than guessed", () => {
  const rules = ANSWER_QUALITY_RULES.join("\n");
  assert.match(rules, /imperfect speech-to-text transcript/);
  assert.match(rules, /ask ONE short, respectful clarification/);
  assert.match(rules, /Never repeat malformed wording/);
});

test("unsupported statistics and weak sources cannot be presented as verified facts", () => {
  const rules = ANSWER_QUALITY_RULES.join("\n");
  assert.match(rules, /Wikipedia is a starting reference, not an official authority/);
  assert.match(rules, /Never invent or extrapolate population, area, dates/);
  assert.match(rules, /exact figure, unit, place and time period/);
  assert.match(rules, /cite the most relevant source with a short Markdown link/);
});

test("simple location answers do not gain unrequested demographic claims", () => {
  const rules = ANSWER_QUALITY_RULES.join("\n");
  assert.match(rules, /For a simple location question/);
  assert.match(rules, /Do not add population, area, neighboring cities/);
});

test("Persian proofreading and natural wording are explicit", () => {
  const rules = ANSWER_QUALITY_RULES.join("\n");
  assert.match(rules, /fluent idiomatic Persian/);
  assert.match(rules, /correct half-spaces/);
  assert.match(rules, /spelling, grammar, punctuation, word choice/);
});

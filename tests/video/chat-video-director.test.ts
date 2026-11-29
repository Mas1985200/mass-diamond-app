// tests/video/chat-video-director.test.ts
// The film director reads its looks and questions from the catalog, and a look
// reaches the engines without touching them: the video function and its
// database only know six style words, so a new look must never be sent as a new
// word. These tests lock that, plus the questions (one per message, only what
// can be made today) and the wiring into the create_video tool and the port.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { PHOTO_ACTIONS } from "../../supabase/functions/ai-chat/video/catalog/actions.ts";
import { STYLES } from "../../supabase/functions/ai-chat/video/catalog/styles.ts";
import {
  ENGINE_STYLES,
  MAX_STYLED_PROMPT_CHARS,
  engineStyleOf,
  withStyleRecipe,
} from "../../supabase/functions/ai-chat/video/catalog/engine-style.ts";
import { styleIds } from "../../supabase/functions/ai-chat/video/catalog/lookup.ts";
import {
  DIRECTOR_QUESTIONS,
  FEATURED_STYLE_IDS,
  directorQuestionsText,
  liveQuestions,
} from "../../supabase/functions/ai-chat/video/catalog/questions.ts";
import { parseCreateVideoArgs } from "../../supabase/functions/ai-chat/video/args.ts";
import { createVideoPort } from "../../supabase/functions/ai-chat/video/port.ts";
import { CREATE_VIDEO_TOOL, runCreateVideo } from "../../supabase/functions/ai-chat/tools/video.ts";
import type { ToolContext } from "../../supabase/functions/ai-chat/types.ts";
import type {
  VideoCreateOptions,
  VideoCreateResult,
  VideoPort,
} from "../../supabase/functions/ai-chat/video/port.ts";
import type { CreateVideoArgs } from "../../supabase/functions/ai-chat/video/args.ts";
import type { PhotoAction } from "../../supabase/functions/ai-chat/video/catalog/types.ts";

function wordsIn(source: string, pattern: RegExp): string[] {
  const match = pattern.exec(source);

  assert.ok(match, "the list of style words was found");

  return [...(match[1] as string).matchAll(/'([a-z]+)'|"([a-z]+)"/g)].map(
    (item) => (item[1] ?? item[2]) as string,
  );
}

test("the six style words of the code are exactly the ones the video function and its database accept", () => {
  const migration = readFileSync(
    new URL("../../supabase/migrations/20261107_video_jobs.sql", import.meta.url),
    "utf8",
  );
  const request = readFileSync(
    new URL("../../supabase/functions/video-engine/request.ts", import.meta.url),
    "utf8",
  );
  const inDatabase = wordsIn(migration, /style in \(([^)]*)\)/);
  const inFunction = wordsIn(request, /const STYLES: readonly VideoStyle\[\] = \[([^\]]*)\]/);

  assert.deepEqual([...ENGINE_STYLES].sort(), [...inDatabase].sort());
  assert.deepEqual([...ENGINE_STYLES].sort(), [...inFunction].sort());
});

test("engineStyleOf: every look of the catalog becomes one of the six words", () => {
  for (const style of STYLES) {
    assert.ok(
      ENGINE_STYLES.includes(engineStyleOf(style.id)),
      `${style.id} -> ${engineStyleOf(style.id)}`,
    );
  }
});

test("engineStyleOf: old words keep their meaning, new looks go to the nearest, unknown is auto", () => {
  for (const word of ["realistic", "cinematic", "advertising", "educational"]) {
    assert.equal(engineStyleOf(word), word);
  }

  assert.equal(engineStyleOf("animation"), "animation");
  assert.equal(engineStyleOf("anime"), "animation");
  assert.equal(engineStyleOf("انیمه"), "animation");
  assert.equal(engineStyleOf("watercolor"), "animation");
  assert.equal(engineStyleOf("retro-vhs"), "auto");
  assert.equal(engineStyleOf("auto"), "auto");
  assert.equal(engineStyleOf("nothing like this"), "auto");
  assert.equal(engineStyleOf(undefined), "auto");
  assert.equal(engineStyleOf(7), "auto");
});

test("withStyleRecipe: the look is added at the end, once, and the prompt is trimmed", () => {
  const anime = STYLES.find((style) => style.id === "anime")?.recipe as string;
  const once = withStyleRecipe("  A fox runs through snow.  ", "anime");

  assert.equal(once, `A fox runs through snow. Visual style: ${anime}.`);
  assert.equal(withStyleRecipe(once, "anime"), once, "never added twice");
  assert.equal(withStyleRecipe("A fox.", "انیمه"), `A fox. Visual style: ${anime}.`);
});

test("withStyleRecipe: auto, an unknown look or none leave the prompt as it is", () => {
  assert.equal(withStyleRecipe(" A fox. ", "auto"), "A fox.");
  assert.equal(withStyleRecipe("A fox.", "no such look"), "A fox.");
  assert.equal(withStyleRecipe("A fox.", undefined), "A fox.");
});

test("withStyleRecipe: a long prompt is shortened, never the look, and the cap holds", () => {
  const anime = STYLES.find((style) => style.id === "anime")?.recipe as string;
  const long = withStyleRecipe("word ".repeat(1000), "anime");

  assert.ok(long.length <= MAX_STYLED_PROMPT_CHARS);
  assert.ok(long.endsWith(`Visual style: ${anime}.`));
  assert.ok(withStyleRecipe("x".repeat(5000), "anime", 400).length <= 400);
});

test("questions: only genre and look are live today, in that order", () => {
  assert.deepEqual(
    liveQuestions().map((question) => question.id),
    ["genre", "look"],
  );
  assert.deepEqual(
    DIRECTOR_QUESTIONS.filter((question) => question.status === "planned").map((question) => question.id),
    ["length", "sound", "text"],
  );
});

test("questions: every question has 2 to 5 short choices and the featured looks exist", () => {
  for (const question of DIRECTOR_QUESTIONS) {
    assert.ok(question.choices.length >= 2 && question.choices.length <= 5, question.id);
    assert.ok(question.ask.trim().length > 0);

    for (const choice of question.choices) {
      assert.ok(choice.trim().length > 0 && choice.length <= 30, choice);
      assert.equal(choice.includes("|"), false);
    }
  }

  for (const id of FEATURED_STYLE_IDS) {
    assert.ok(styleIds().includes(id), `${id} is a look of the catalog`);
  }

  const look = DIRECTOR_QUESTIONS.find((question) => question.id === "look");

  assert.equal(look?.choices.length, FEATURED_STYLE_IDS.length);
});

test("directorQuestionsText: one line, one question per message, planned ones are not offered", () => {
  const text = directorQuestionsText();

  assert.equal(text.includes("\n"), false);
  assert.match(text, /ONE question per message, never two in the same message/);
  assert.match(text, /1\) find out what kind of story or genre it should be/);
  assert.match(text, /2\) find out how it should look/);
  assert.match(text, /\[\[choices: Adventure \| Comedy \| Drama \| Sci-fi \| Fantasy\]\]/);
  assert.match(text, /Skip a question whose answer the person already gave/);
  assert.match(text, /Never ask about shape, size, quality or any technical setting/);
  assert.match(text, /Do not ask about or promise yet: how long it should be; which music and sound it should have; whether text should appear on the screen/);
  assert.equal(text.includes("find out how long"), false);
});

test("directorQuestionsText: one live photo ability is done without asking, two make a question", () => {
  const oneOnly = directorQuestionsText(DIRECTOR_QUESTIONS, PHOTO_ACTIONS);

  assert.match(oneOnly, /do this with them without asking: bring the photo to life/);
  assert.equal(oneOnly.includes("find out what to do with them"), false);

  const animate = PHOTO_ACTIONS.find((action) => action.id === "animate") as PhotoAction;
  const restyle = PHOTO_ACTIONS.find((action) => action.id === "restyle") as PhotoAction;
  const two = directorQuestionsText(DIRECTOR_QUESTIONS, [animate, { ...restyle, status: "live" }]);

  assert.match(two, /3\) when the person sent photos, find out what to do with them/);
  assert.match(two, /\[\[choices: Bring the photo to life \| Change the photo's style\]\]/);
  assert.equal(two.includes("without asking"), false);

  const none = directorQuestionsText(DIRECTOR_QUESTIONS, []);

  assert.equal(none.includes("photos"), false);
});

test("directorQuestionsText: a question that becomes live is asked, nothing else changes", () => {
  const sound = DIRECTOR_QUESTIONS.map((question) =>
    question.id === "sound" ? { ...question, status: "live" as const } : question,
  );
  const text = directorQuestionsText(sound, PHOTO_ACTIONS);

  assert.match(text, /3\) find out which music and sound it should have/);
  assert.equal(text.includes("promise yet: how long it should be; whether text"), true);
  assert.equal(text.includes("promise yet: how long it should be; which music"), false);
});

test("create_video: the style choices are the looks of the catalog, and the old ones are still there", () => {
  const params = CREATE_VIDEO_TOOL.function.parameters as {
    properties: { style: { enum: string[] } };
  };

  assert.deepEqual(params.properties.style.enum, ["auto", ...styleIds()]);

  for (const word of ["realistic", "cinematic", "advertising", "educational"]) {
    assert.ok(params.properties.style.enum.includes(word), word);
  }
});

test("parseCreateVideoArgs: a look is read from the catalog, any spelling, old words kept", () => {
  const base = { idea: "i", engine_prompt: "p" };
  const style = (word: unknown) => {
    const result = parseCreateVideoArgs({ ...base, style: word });

    assert.equal(result.ok, true);

    return result.ok ? result.value.style : "";
  };

  assert.equal(style("anime"), "anime");
  assert.equal(style("Anime"), "anime");
  assert.equal(style("انیمه"), "anime");
  assert.equal(style("Pixel Art"), "pixel-art");
  assert.equal(style("cinematic"), "cinematic");
  assert.equal(style("animation"), "classic-2d");
  assert.equal(style("weird"), "auto");
  assert.equal(style(undefined), "auto");
});

function toolContext() {
  const calls: Array<{ args: CreateVideoArgs; options: VideoCreateOptions }> = [];
  const answer: VideoCreateResult = {
    ok: true, jobId: "j", status: "processing", existing: false, aspectRatio: "16:9", durationSeconds: 5, quality: "standard", creditsCharged: 1,
  };
  const video: VideoPort = {
    async create(args, options) {
      calls.push({ args, options });
      return answer;
    },
  };
  const ctx: ToolContext = { now: new Date(), timeZone: null, location: null, lang: "en", tavilyKey: undefined, video };

  return { ctx, calls };
}

test("runCreateVideo: the look of the chosen style is written into the engine prompt", async () => {
  const anime = STYLES.find((style) => style.id === "anime")?.recipe as string;
  const { ctx, calls } = toolContext();

  await runCreateVideo({ idea: "a robot", engine_prompt: "A lonely robot walks in the rain", style: "anime" }, ctx);

  assert.equal(calls[0]?.args.style, "anime");
  assert.equal(calls[0]?.args.enginePrompt, `A lonely robot walks in the rain Visual style: ${anime}.`);
});

test("runCreateVideo: with auto the prompt is untouched, and the same request keeps the same key", async () => {
  const one = toolContext();
  const two = toolContext();
  const args = { idea: "a robot", engine_prompt: "A lonely robot", style: "anime" };

  await runCreateVideo({ ...args, style: "auto" }, one.ctx);
  await runCreateVideo(args, two.ctx);
  await runCreateVideo(args, two.ctx);

  assert.equal(one.calls[0]?.args.enginePrompt, "A lonely robot");
  assert.equal(two.calls[0]?.options.requestKey, two.calls[1]?.options.requestKey);
  assert.notEqual(one.calls[0]?.options.requestKey, two.calls[0]?.options.requestKey);
});

test("the port sends the video function one of its six words, whatever look the chat chose", async () => {
  for (const style of STYLES) {
    let sent: Record<string, unknown> = {};
    const impl = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>;

      return new Response(JSON.stringify({ ok: false, error: { code: "invalid" } }), { status: 400 });
    }) as unknown as typeof fetch;
    const port = createVideoPort({
      baseUrl: "https://p.supabase.co", authorization: "Bearer t", conversationId: "c", apiKey: "k", fetchImpl: impl,
    });

    await port.create(
      { idea: "i", enginePrompt: "p", style: style.id, aspectRatio: "16:9", durationSeconds: 5, quality: "standard", model: "auto" },
      { requestKey: "k" },
    );

    assert.ok(ENGINE_STYLES.includes(sent.style as never), `${style.id} was sent as ${String(sent.style)}`);
  }
});

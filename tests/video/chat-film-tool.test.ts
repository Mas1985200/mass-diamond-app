// tests/video/chat-film-tool.test.ts
// The make_film tool: it starts nothing on the server, it only checks the plan
// and shows a film card for the on-phone studio.

import test from "node:test";
import assert from "node:assert/strict";

import {
  FILM_PHOTO_SECONDS_DEFAULT,
  FILM_PHOTO_SECONDS_MAX,
  FILM_PHOTO_SECONDS_MIN,
  FILM_TITLE_MAX_CHARS,
  MAKE_FILM_TOOL,
  parseFilmArgs,
  runMakeFilm,
} from "../../supabase/functions/ai-chat/tools/film.ts";
import type { ToolContext } from "../../supabase/functions/ai-chat/types.ts";

const ctx = (lang: "fa" | "en" = "fa"): ToolContext => ({
  now: new Date(), timeZone: null, location: null, lang, tavilyKey: undefined,
});

test("the tool needs nothing: every argument is optional", () => {
  const fn = MAKE_FILM_TOOL.function;

  assert.equal(fn.name, "make_film");
  assert.deepEqual((fn.parameters as { required: string[] }).required, []);
  assert.deepEqual(
    Object.keys((fn.parameters as { properties: object }).properties).sort(),
    ["aspect_ratio", "photo_seconds", "style", "title"],
  );
});

test("an empty request gives safe defaults", () => {
  assert.deepEqual(parseFilmArgs({}), {
    title: "",
    aspectRatio: null,
    photoSeconds: FILM_PHOTO_SECONDS_DEFAULT,
    style: "",
  });
});

test("the title is tidied and cut by whole characters", () => {
  assert.equal(parseFilmArgs({ title: "  سفر \n به  شمال " }).title, "سفر به شمال");
  assert.equal(Array.from(parseFilmArgs({ title: "😀".repeat(500) }).title).length, FILM_TITLE_MAX_CHARS);
  assert.equal(parseFilmArgs({ title: 42 }).title, "");
});

test("the shape is read from any usual spelling, and an unknown one is left out (the card then uses 16:9)", () => {
  for (const [input, expected] of [
    ["16:9", "16:9"], ["16/9", "16:9"], ["wide", "16:9"], ["9:16", "9:16"], ["Vertical", "9:16"],
    ["portrait", "9:16"], ["1:1", "1:1"], ["square", "1:1"], ["4:3", null], ["", null],
  ] as const) {
    assert.equal(parseFilmArgs({ aspect_ratio: input }).aspectRatio, expected, String(input));
  }
  assert.equal(parseFilmArgs({ aspect_ratio: 5 }).aspectRatio, null);
});

test("seconds are rounded and kept inside the limits", () => {
  assert.equal(parseFilmArgs({ photo_seconds: 6.4 }).photoSeconds, 6);
  assert.equal(parseFilmArgs({ photo_seconds: "7" }).photoSeconds, 7);
  assert.equal(parseFilmArgs({ photo_seconds: 0 }).photoSeconds, FILM_PHOTO_SECONDS_MIN);
  assert.equal(parseFilmArgs({ photo_seconds: 9999 }).photoSeconds, FILM_PHOTO_SECONDS_MAX);
  assert.equal(parseFilmArgs({ photo_seconds: "soon" }).photoSeconds, FILM_PHOTO_SECONDS_DEFAULT);
  assert.equal(parseFilmArgs({ photo_seconds: null }).photoSeconds, FILM_PHOTO_SECONDS_DEFAULT);
});

test("a look is kept as its catalog id in any spelling, and auto or unknown means none", () => {
  assert.equal(parseFilmArgs({ style: "Anime" }).style, "anime");
  assert.equal(parseFilmArgs({ style: "انیمه" }).style, "anime");
  assert.equal(parseFilmArgs({ style: "auto" }).style, "");
  assert.equal(parseFilmArgs({ style: "no such look" }).style, "");
  assert.equal(parseFilmArgs({ style: undefined }).style, "");
});

test("runMakeFilm shows one film card with the plan and tells the model what to say", () => {
  const outcome = runMakeFilm(
    { title: "My trip", aspect_ratio: "9:16", photo_seconds: 6, style: "soft-3d" },
    ctx("en"),
  );

  assert.deepEqual(outcome.cards, [
    { t: "film", lang: "en", title: "My trip", aspectRatio: "9:16", photoSeconds: 6, style: "soft-3d" },
  ]);

  const data = outcome.data as { status: string; photo_seconds: number; hint: string };

  assert.equal(data.status, "ready");
  assert.equal(data.photo_seconds, 6);
  assert.match(data.hint, /Never say the film is finished/);
  assert.match(data.hint, /expands inside the current chat/);
  assert.match(data.hint, /does not animate a person's body or face/);
  assert.match(data.hint, /Never say the film is finished/);
});

test("runMakeFilm with nothing still gives a working card", () => {
  const outcome = runMakeFilm({}, ctx("fa"));

  assert.deepEqual(outcome.cards, [
    { t: "film", lang: "fa", title: "", aspectRatio: "16:9", photoSeconds: FILM_PHOTO_SECONDS_DEFAULT, style: "" },
  ]);
});

test("the card of the server is read by the app without changes", async () => {
  const { parseFilmCard } = await import("../../src/features/video/filmCard.ts");
  const card = runMakeFilm({ title: "T", aspect_ratio: "1:1", photo_seconds: 9, style: "anime" }, ctx("en")).cards?.[0];

  assert.deepEqual(parseFilmCard(card as unknown as Record<string, unknown>), card);
});

// tests/video/film-card.test.ts
// The pure rules of the film card: reading what the server sent, cleaning it,
// and the texts.

import test from "node:test";
import assert from "node:assert/strict";

import {
  FILM_CARD_LIMITS,
  FILM_CARD_TEXT,
  parseFilmCard,
} from "../../src/features/video/filmCard.ts";

test("a valid card is read as it is", () => {
  assert.deepEqual(
    parseFilmCard({ t: "film", lang: "en", title: "My trip", aspectRatio: "9:16", photoSeconds: 6, style: "anime" }),
    { t: "film", lang: "en", title: "My trip", aspectRatio: "9:16", photoSeconds: 6, style: "anime" },
  );
});

test("a card with nothing in it still opens, with safe defaults", () => {
  assert.deepEqual(parseFilmCard({ t: "film" }), {
    t: "film",
    lang: "fa",
    title: "",
    aspectRatio: "16:9",
    photoSeconds: FILM_CARD_LIMITS.defaultPhotoSeconds,
    style: "",
  });
});

test("odd values become safe ones", () => {
  const card = parseFilmCard({ lang: "xx", title: 42, aspectRatio: "4:3", photoSeconds: "5", style: "Not A Look!" });

  assert.equal(card.lang, "fa");
  assert.equal(card.title, "");
  assert.equal(card.aspectRatio, "16:9");
  assert.equal(card.photoSeconds, FILM_CARD_LIMITS.defaultPhotoSeconds);
  assert.equal(card.style, "");
});

test("seconds are rounded and kept inside the limits", () => {
  assert.equal(parseFilmCard({ photoSeconds: 4.6 }).photoSeconds, 5);
  assert.equal(parseFilmCard({ photoSeconds: 0 }).photoSeconds, FILM_CARD_LIMITS.minPhotoSeconds);
  assert.equal(parseFilmCard({ photoSeconds: -9 }).photoSeconds, FILM_CARD_LIMITS.minPhotoSeconds);
  assert.equal(parseFilmCard({ photoSeconds: 9999 }).photoSeconds, FILM_CARD_LIMITS.maxPhotoSeconds);
  assert.equal(parseFilmCard({ photoSeconds: Number.NaN }).photoSeconds, FILM_CARD_LIMITS.defaultPhotoSeconds);
  assert.equal(parseFilmCard({ photoSeconds: Infinity }).photoSeconds, FILM_CARD_LIMITS.defaultPhotoSeconds);
});

test("the title is tidied and cut by whole characters, in any language", () => {
  assert.equal(parseFilmCard({ title: "  a \n  b\t c  " }).title, "a b c");

  const long = parseFilmCard({ title: "😀".repeat(500) }).title;

  assert.equal(Array.from(long).length, FILM_CARD_LIMITS.maxTitleChars);
  assert.equal(parseFilmCard({ title: "سفر به شمال" }).title, "سفر به شمال");
});

test("a look id is kept only when it is a plain id", () => {
  assert.equal(parseFilmCard({ style: " Soft-3D " }).style, "soft-3d");
  assert.equal(parseFilmCard({ style: "persian-miniature" }).style, "persian-miniature");
  assert.equal(parseFilmCard({ style: "x".repeat(41) }).style, "");
  assert.equal(parseFilmCard({ style: "a--b" }).style, "");
  assert.equal(parseFilmCard({ style: "<script>" }).style, "");
  assert.equal(parseFilmCard({ style: null }).style, "");
});

test("texts exist in both languages and the title is only quoted when there is one", () => {
  for (const lang of ["fa", "en"] as const) {
    const text = FILM_CARD_TEXT[lang];

    assert.ok(text.heading && text.open && text.onPhone);
    assert.ok(text.line("").length > 0);
    assert.ok(text.line("T").includes("T"));
    assert.equal(text.line("").includes("«"), false);
    assert.equal(text.line("").includes('""'), false);
  }
});

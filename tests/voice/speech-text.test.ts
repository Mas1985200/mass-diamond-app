import test from "node:test";
import assert from "node:assert/strict";

import { cleanTextForSpeech, splitSpeechText } from "../../src/features/voice/speechText.ts";

test("speech text removes markdown and non-spoken links", () => {
  assert.equal(cleanTextForSpeech("**سلام** [دنیا](https://example.com)"), "سلام دنیا");
});

test("empty speech text produces no chunks", () => {
  assert.deepEqual(splitSpeechText("   "), []);
});

test("long speech is split into bounded chunks without breaking words", () => {
  const source = "سلام دنیا. امروز می‌خواهیم درباره پروژه صحبت کنیم و نتیجه بگیریم.";
  const chunks = splitSpeechText(source, 22);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 22));
  assert.ok(chunks.every((chunk) => !chunk.startsWith(" ") && !chunk.endsWith(" ")));
  assert.equal(chunks.join(" "), source);
});

test("decimal numbers are not split at their decimal point", () => {
  const source = "نسخه 3.5 آماده است. مبلغ 1,500,000 تومان است.";
  assert.equal(splitSpeechText(source, 18).join(" "), source);
});

test("a single long word is preserved rather than silently truncated", () => {
  const word = "supercalifragilistic";
  assert.deepEqual(splitSpeechText(word, 8), [word]);
});

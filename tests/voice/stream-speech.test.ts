import test from "node:test";
import assert from "node:assert/strict";

import { takeReadySpeechChunks } from "../../src/features/voice/speechText.ts";

test("stream speech waits for a sentence boundary", () => {
  const result = takeReadySpeechChunks("اول جمله تمام شد. جمله دوم هنوز", false);
  assert.deepEqual(result.chunks, ["اول جمله تمام شد."]);
  assert.equal(result.remainder, "جمله دوم هنوز");
});

test("stream speech releases long unpunctuated text at a word boundary", () => {
  const input = "این یک متن آزمایشی نسبتاً طولانی است که عمداً نقطه ندارد و باید قبل از تمام شدن پاسخ به صورت بخش‌های کوتاه برای پخش صوتی آماده شود.";
  const result = takeReadySpeechChunks(input, false, 70);
  assert.ok(result.chunks.length > 0);
  assert.ok(result.chunks.every((chunk) => chunk.length <= 70));
  assert.ok(result.remainder.length > 0);
});

test("final stream flushes the remaining words", () => {
  const result = takeReadySpeechChunks("پاسخ کوتاه", true);
  assert.deepEqual(result.chunks, ["پاسخ کوتاه"]);
  assert.equal(result.remainder, "");
});

test("does not emit empty chunks for whitespace", () => {
  const result = takeReadySpeechChunks("   ", true);
  assert.deepEqual(result.chunks, []);
  assert.equal(result.remainder, "");
});

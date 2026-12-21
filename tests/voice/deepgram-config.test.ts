import test from "node:test";
import assert from "node:assert/strict";
import { createDeepgramListenUrl } from "../../src/features/voice/deepgramConfig.ts";

test("Persian streaming uses Nova-3 fa with 16 kHz mono PCM", () => {
  const url = new URL(createDeepgramListenUrl("fa-IR"));
  assert.equal(url.searchParams.get("model"), "nova-3");
  assert.equal(url.searchParams.get("language"), "fa");
  assert.equal(url.searchParams.get("encoding"), "linear16");
  assert.equal(url.searchParams.get("sample_rate"), "16000");
  assert.equal(url.searchParams.get("channels"), "1");
  assert.equal(url.searchParams.get("interim_results"), "true");
  assert.equal(url.searchParams.get("endpointing"), "450");
  assert.equal(url.searchParams.get("utterance_end_ms"), "900");
  assert.equal(url.searchParams.has("token"), false);
});

test("language selection keeps the requested language for non-Persian voice input", () => {
  assert.equal(new URL(createDeepgramListenUrl("en-US")).searchParams.get("language"), "en");
  assert.equal(new URL(createDeepgramListenUrl("ar")).searchParams.get("language"), "ar");
});

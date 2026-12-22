import test from "node:test";
import assert from "node:assert/strict";
import { createDeepgramListenUrl, getDeepgramLanguageHints } from "../../src/features/voice/deepgramConfig.ts";

test("Persian voice chat uses Flux multilingual v1.5 with Persian and English hints", () => {
  const url = new URL(createDeepgramListenUrl("fa-IR"));
  assert.equal(url.origin, "wss://api.deepgram.com");
  assert.equal(url.pathname, "/v2/listen");
  assert.equal(url.searchParams.get("model"), "flux-general-multi-v1.5");
  assert.deepEqual(url.searchParams.getAll("language_hint"), ["fa", "en"]);
  assert.equal(url.searchParams.get("encoding"), "linear16");
  assert.equal(url.searchParams.get("sample_rate"), "16000");
  assert.equal(url.searchParams.get("channels"), "1");
  assert.equal(url.searchParams.get("eot_threshold"), "0.7");
  assert.equal(url.searchParams.has("eager_eot_threshold"), false);
  assert.equal(url.searchParams.get("eot_timeout_ms"), "3000");
  assert.equal(url.searchParams.has("token"), false);
});

test("English voice input uses only the English language hint", () => {
  const url = new URL(createDeepgramListenUrl("en-US"));
  assert.deepEqual(url.searchParams.getAll("language_hint"), ["en"]);
});

test("Flux language hints map Chinese locale to the supported simplified code", () => {
  assert.deepEqual(getDeepgramLanguageHints("zh"), ["zh-CN", "en"]);
  assert.deepEqual(getDeepgramLanguageHints("de-DE"), ["de", "en"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { createDeepgramListenUrl } from "../../src/features/voice/deepgramConfig.ts";

test("Persian voice chat uses Flux multilingual v1.5 with Persian and English hints", () => {
  const url = new URL(createDeepgramListenUrl("fa-IR"));
  assert.equal(url.pathname, "/v2/listen");
  assert.equal(url.searchParams.get("model"), "flux-general-multi-v1.5");
  assert.deepEqual(url.searchParams.getAll("language_hint"), ["fa", "en"]);
  assert.equal(url.searchParams.get("encoding"), "linear16");
  assert.equal(url.searchParams.get("sample_rate"), "16000");
  assert.equal(url.searchParams.get("channels"), "1");
  assert.equal(url.searchParams.get("eot_threshold"), "0.8");
  assert.equal(url.searchParams.get("eot_timeout_ms"), "2500");
  assert.equal(url.searchParams.has("token"), false);
});

test("language selection keeps a single hint for English and supports regional WebSocket base URLs", () => {
  const english = new URL(createDeepgramListenUrl("en-US"));
  assert.deepEqual(english.searchParams.getAll("language_hint"), ["en"]);
  const regional = new URL(createDeepgramListenUrl("fa", "wss://api.deepgram.com/"));
  assert.equal(regional.host, "api.deepgram.com");
  assert.equal(regional.pathname, "/v2/listen");
});

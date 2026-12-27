import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImageBody,
  classifyImageFailure,
  parseImageRequest,
} from "../supabase/functions/image-engine/core.ts";

test("image requests require a non-empty bounded prompt and a supported ratio", () => {
  assert.deepEqual(parseImageRequest({ prompt: "  emerald city  ", aspectRatio: "16:9" }), {
    prompt: "emerald city",
    aspectRatio: "16:9",
  });
  assert.equal(parseImageRequest({ prompt: "   ", aspectRatio: "1:1" }), null);
  assert.equal(parseImageRequest({ prompt: "cat", aspectRatio: "21:9" }), null);
});

test("image requests reject invalid seeds and cap prompt length", () => {
  assert.equal(parseImageRequest({ prompt: "cat", aspectRatio: "1:1", seed: -2.5 }), null);
  const parsed = parseImageRequest({ prompt: "x".repeat(1500), aspectRatio: "1:1" });
  assert.equal(parsed?.prompt.length, 1000);
});

test("image body uses the correct dimensions and safe seed", () => {
  assert.deepEqual(buildImageBody("@cf/bytedance/stable-diffusion-xl-lightning", {
    prompt: "portrait",
    aspectRatio: "9:16",
    seed: 42,
  }), { prompt: "portrait", width: 576, height: 1024, num_steps: 8, seed: 42 });
  assert.deepEqual(buildImageBody("@cf/black-forest-labs/flux-1-schnell", {
    prompt: "square",
    aspectRatio: "1:1",
  }), { prompt: "square", steps: 4 });
});

test("provider failures are mapped to honest, safe error categories", () => {
  assert.equal(classifyImageFailure(429, "too many requests").code, "RATE_LIMITED");
  assert.equal(classifyImageFailure(400, "daily free allocation exceeded").code, "QUOTA_EXHAUSTED");
  assert.equal(classifyImageFailure(400, "safety policy").code, "CONTENT_REJECTED");
  assert.equal(classifyImageFailure(503, "upstream").retryable, true);
});

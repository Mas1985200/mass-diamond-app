import test from "node:test";
import assert from "node:assert/strict";

import { readDeviceProfile, recommendedStudioQuality } from "../../src/features/video/studio/deviceProfile.ts";

test("low-memory or low-core phones start with the draft preset", () => {
  assert.equal(recommendedStudioQuality({ navigator: { deviceMemory: 2, hardwareConcurrency: 8, gpu: {} } }), "draft");
  assert.equal(recommendedStudioQuality({ navigator: { deviceMemory: 4, hardwareConcurrency: 4, gpu: {} } }), "draft");
});

test("a capable GPU device can start with high quality", () => {
  const profile = readDeviceProfile({ navigator: { deviceMemory: 8, hardwareConcurrency: 8, gpu: {} } });
  assert.equal(profile.recommendedQuality, "high");
  assert.equal(profile.webGpuAvailable, true);
});

test("unknown memory never gets guessed as full access to RAM", () => {
  const profile = readDeviceProfile({ navigator: { hardwareConcurrency: 8 } });
  assert.equal(profile.memoryGiB, null);
  assert.equal(profile.webGpuAvailable, false);
  assert.equal(profile.recommendedQuality, "standard");
});

test("a desktop with many CPU threads but no exposed WebGPU stays on standard", () => {
  assert.equal(recommendedStudioQuality({ navigator: { hardwareConcurrency: 16 } }), "standard");
});

import test from "node:test";
import assert from "node:assert/strict";

import { homePromptLaunch, shouldAutoSendInitialPrompt } from "../src/components/homeLaunch.ts";

test("non-empty home prompt launches chat with autoSend", () => {
  assert.deepEqual(homePromptLaunch("  سلام دنیا  "), { prompt: "سلام دنیا", autoSend: true });
});

test("empty home prompt opens clean chat without a canned draft", () => {
  assert.deepEqual(homePromptLaunch("   "), {});
  assert.deepEqual(homePromptLaunch(""), {});
});

test("autoSend requires both the flag and non-empty text", () => {
  assert.equal(shouldAutoSendInitialPrompt("سلام", true), true);
  assert.equal(shouldAutoSendInitialPrompt("سلام", false), false);
  assert.equal(shouldAutoSendInitialPrompt("   ", true), false);
  assert.equal(shouldAutoSendInitialPrompt(undefined, true), false);
});

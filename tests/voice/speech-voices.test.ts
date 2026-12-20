import test from "node:test";
import assert from "node:assert/strict";

import {
  getSpeechVoiceAvailability,
  selectSpeechVoice,
} from "../../src/features/voice/speechVoices.ts";

const deviceVoices = [
  { lang: "en-US", default: true },
  { lang: "fa-IR", default: false },
];

test("selects an exact Persian voice even when English is the device default", () => {
  assert.deepEqual(selectSpeechVoice(deviceVoices, "fa-IR"), deviceVoices[1]);
});

test("normalizes underscore and case in requested voice languages", () => {
  assert.deepEqual(selectSpeechVoice(deviceVoices, "FA_ir"), deviceVoices[1]);
});

test("never substitutes an English voice when Persian is unavailable", () => {
  assert.equal(selectSpeechVoice([deviceVoices[0]], "fa-IR"), null);
});

test("keeps voice loading distinct from an unsupported language", () => {
  assert.equal(getSpeechVoiceAvailability([], "fa-IR"), "loading-voices");
  assert.equal(getSpeechVoiceAvailability([deviceVoices[0]], "fa-IR"), "unsupported-language");
  assert.equal(getSpeechVoiceAvailability(deviceVoices, "fa-IR"), "ready");
});

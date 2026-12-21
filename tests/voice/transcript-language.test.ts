import test from "node:test";
import assert from "node:assert/strict";

import { normalizeDetectedLanguage } from "../../src/features/voice/transcriptLanguage.ts";

test("uses provider-detected Persian when the interface language is English", () => {
  assert.equal(normalizeDetectedLanguage("fa", "en", "سلام من خوبم"), "fa");
});

test("normalizes Whisper language names and locale tags", () => {
  assert.equal(normalizeDetectedLanguage("Persian", "en", "سلام"), "fa");
  assert.equal(normalizeDetectedLanguage("fa-IR", "en", "سلام"), "fa");
  assert.equal(normalizeDetectedLanguage("Arabic", "fa", "مرحبا"), "ar");
});

test("uses distinctive Persian letters only as a fallback when provider language is absent", () => {
  assert.equal(normalizeDetectedLanguage("", "en", "چطور هستی؟"), "fa");
  assert.equal(normalizeDetectedLanguage("", "en", "سلام من خوبم"), "en");
});

test("preserves the selected fallback language for non-Persian transcripts", () => {
  assert.equal(normalizeDetectedLanguage("", "fa", "How are you?"), "fa");
});

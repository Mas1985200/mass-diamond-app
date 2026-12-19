import test from "node:test";
import assert from "node:assert/strict";
import { visibleStreamText } from "../../src/features/chat/streamText.ts";

test("ordinary streamed text is shown immediately", () => {
  assert.equal(visibleStreamText("سلام، حالت چطوره؟"), "سلام، حالت چطوره؟");
});

test("an incomplete internal marker is held back until complete", () => {
  assert.equal(visibleStreamText("سلام:::md-card~photos"), "سلام");
});

test("a complete internal marker is preserved for the chat renderer", () => {
  assert.equal(visibleStreamText("سلام:::md-card~photos:::بعدش"), "سلام:::md-card~photos:::بعدش");
});

test("only the incomplete trailing marker is held back", () => {
  assert.equal(
    visibleStreamText(":::md-clock~utc:::ساعت:::md-card~photos"),
    ":::md-clock~utc:::ساعت",
  );
});

import test from "node:test";
import assert from "node:assert/strict";

import { withMessageFeedback } from "../../src/features/chat/messageFeedback.ts";

test("message feedback can be set without changing message content", () => {
  const message = { id: "m1", role: "assistant" as const, content: "سلام" };
  assert.deepEqual(withMessageFeedback(message, "like"), { ...message, feedback: "like" });
});

test("selecting the same feedback again clears it", () => {
  const message = { id: "m1", role: "assistant" as const, content: "سلام", feedback: "like" as const };
  assert.deepEqual(withMessageFeedback(message, "like"), {
    id: "m1",
    role: "assistant",
    content: "سلام",
  });
});

test("feedback can switch from like to dislike", () => {
  const message = { id: "m1", role: "assistant" as const, content: "سلام", feedback: "like" as const };
  assert.deepEqual(withMessageFeedback(message, "dislike"), { ...message, feedback: "dislike" });
});

test("feedback parser rejects unknown persisted values", async () => {
  const { readMessageFeedback } = await import("../../src/features/chat/messageFeedback.ts");
  assert.equal(readMessageFeedback("like"), "like");
  assert.equal(readMessageFeedback("dislike"), "dislike");
  assert.equal(readMessageFeedback("neutral"), null);
});

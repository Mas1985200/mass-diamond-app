// tests/video/chat-video-rules.test.ts
// The video prompt rule keeps its promises: facts that the tool really
// enforces are in it, and nothing in it depends on one example.

import test from "node:test";
import assert from "node:assert/strict";

import { VIDEO_TOOL_RULE } from "../../supabase/functions/ai-chat/video/rules.ts";
import { MAX_VIDEO_SECONDS } from "../../supabase/functions/ai-chat/video/args.ts";

test("the rule names the tool and states the real maximum length", () => {
  assert.match(VIDEO_TOOL_RULE, /^- create_video:/);
  assert.ok(VIDEO_TOOL_RULE.includes(`at most ${MAX_VIDEO_SECONDS} seconds`));
});

test("the rule covers the engine prompt, changes and honesty", () => {
  assert.match(VIDEO_TOOL_RULE, /in English, 40 to 120 words/);
  assert.match(VIDEO_TOOL_RULE, /change, redo or vary/);
  assert.match(VIDEO_TOOL_RULE, /never say it is finished/);
  assert.match(VIDEO_TOOL_RULE, /real person's face/);
});

test("the rule makes the chat a director with a fixed order", () => {
  assert.match(VIDEO_TOOL_RULE, /film director/);
  assert.match(VIDEO_TOOL_RULE, /ask what the video is about and offer three short ideas/);
  assert.match(VIDEO_TOOL_RULE, /ONE question per message, never two in the same message/);
  assert.match(VIDEO_TOOL_RULE, /each question in its own message/);
  assert.match(VIDEO_TOOL_RULE, /Never ask about shape, size, quality or any technical setting/);
  assert.match(VIDEO_TOOL_RULE, /\[\[choices: first \| second \| third\]\]/);
  assert.match(VIDEO_TOOL_RULE, /anything else to add/);
  assert.match(VIDEO_TOOL_RULE, /Call create_video only after they confirm/);
  assert.match(VIDEO_TOOL_RULE, /\[\[choices: Make it \| I want to add something\]\]/);
  assert.match(VIDEO_TOOL_RULE, /only the word to make it/);
  assert.match(VIDEO_TOOL_RULE, /Never say you are making a video in a message where you did not call create_video/);
});

test("the rule is one line and tied to no single example", () => {
  assert.equal(VIDEO_TOOL_RULE.includes("\n"), false);
  // Whole words only: "educational" must not count as the example "cat".
  assert.equal(/\b(fox|cat|dog|sunset|car)\b/i.test(VIDEO_TOOL_RULE), false);
});

test("the director asks the live questions in order and never asks what is not built yet", () => {
  const genre = VIDEO_TOOL_RULE.indexOf("what kind of story or genre it should be");
  const look = VIDEO_TOOL_RULE.indexOf("how it should look");

  assert.ok(genre > 0 && look > genre, "genre first, then the look");
  assert.match(VIDEO_TOOL_RULE, /Do not ask about or promise yet: how long it should be; which music and sound it should have; whether text should appear on the screen/);
  assert.equal(VIDEO_TOOL_RULE.includes("find out how long it should be"), false);
  assert.equal(VIDEO_TOOL_RULE.includes("find out which music"), false);
});

test("the director reads every look of the catalog and offers only connected photo abilities", () => {
  assert.match(VIDEO_TOOL_RULE, /anime \(Anime\)/);
  assert.match(VIDEO_TOOL_RULE, /persian-miniature \(Persian miniature\)/);
  assert.match(VIDEO_TOOL_RULE, /never promise one that is not listed/);
  assert.match(VIDEO_TOOL_RULE, /bring the photo to life/);
  assert.equal(VIDEO_TOOL_RULE.includes("Make the face talk"), false);
});

test("the rule sends films from the person's own photos to make_film without promising a look", () => {
  assert.match(VIDEO_TOOL_RULE, /make_film: use it instead of create_video when the film is made from the person's OWN photos/);
  assert.match(VIDEO_TOOL_RULE, /skip the look question/);
  assert.match(VIDEO_TOOL_RULE, /you must never promise one/);
  assert.match(VIDEO_TOOL_RULE, /made on their own phone, it is free/);
  assert.match(VIDEO_TOOL_RULE, /A video made only from words, with no photos of their own, still uses create_video/);
  assert.equal(VIDEO_TOOL_RULE.includes("\n"), false);
});

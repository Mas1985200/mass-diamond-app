import test from "node:test";
import assert from "node:assert/strict";

import {
  hasVideoContext,
  needsCapabilityRouter,
  isPlaceQuestion,
  offersTool,
  routeCapability,
} from "../../supabase/functions/ai-chat/routing/capability.ts";
import type { AIMessage } from "../../supabase/functions/ai-chat/types.ts";

const user = (content: string): AIMessage => ({ role: "user", content });

test("ordinary Persian chat skips the extra capability model request", async () => {
  const messages = [user("سلام، خوبی؟ یه موضوعی می‌خواستم باهات بررسی کنم.")];
  let routerCalled = false;

  const capability = await routeCapability(
    messages,
    new AbortController().signal,
    async () => {
      routerCalled = true;
      return "CHAT";
    },
  );

  assert.equal(capability, null);
  assert.equal(routerCalled, false);
});

test("clear place questions keep the deterministic map route", async () => {
  assert.equal(isPlaceQuestion("قزوین کجاست؟"), true);
  let routerCalled = false;

  const capability = await routeCapability(
    [user("قزوین کجاست؟")],
    new AbortController().signal,
    async () => {
      routerCalled = true;
      return "CHAT";
    },
  );

  assert.equal(capability, "place");
  assert.equal(routerCalled, false);
});

test("video conversations retain the model-based paid-tool safety router", async () => {
  const messages = [
    user("برای معرفی فروشگاهم یه ویدیوی تبلیغاتی بساز."),
  ];
  assert.equal(hasVideoContext(messages), true);
  assert.equal(needsCapabilityRouter(messages), true);

  const capability = await routeCapability(
    messages,
    new AbortController().signal,
    async () => "VIDEO",
  );

  assert.equal(capability, "video");
});

test("questions about video are not automatically treated as video creation", async () => {
  const capability = await routeCapability(
    [user("How does video compression work?")],
    new AbortController().signal,
    async () => "KNOW",
  );

  assert.equal(capability, "know");
});

test("the safe fallback never exposes paid video-generation tools", () => {
  assert.equal(offersTool(null, "create_video"), false);
  assert.equal(offersTool(null, "make_film"), false);
  assert.equal(offersTool(null, "web_search"), true);
  assert.equal(offersTool(null, "find_place"), true);
});

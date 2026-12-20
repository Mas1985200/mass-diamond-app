import test from "node:test";
import assert from "node:assert/strict";

import { preservesProtectedTokens } from "../../supabase/functions/_shared/transcriptQuality.ts";

test("transcript repair preserves spoken numbers and mixed-language names", () => {
  const raw = "با iPhone 15 Pro رفتم Dubai و 1,500,000 تومان پرداخت کردم";
  assert.equal(preservesProtectedTokens(raw, "با iPhone 15 Pro رفتم Dubai و 1,500,000 تومان پرداخت کردم."), true);
});

test("transcript repair is rejected when it changes or removes a protected token", () => {
  const raw = "با iPhone 15 Pro رفتم Dubai و 1,500,000 تومان پرداخت کردم";
  assert.equal(preservesProtectedTokens(raw, "با iphone 16 رفتم دبی و 1500000 تومان پرداخت کردم"), false);
});

test("Arabic-Indic and Persian numerals are protected", () => {
  assert.equal(preservesProtectedTokens("عدد ١٢٣ و ۱۲۳", "عدد ۱۲۳ و ۱۲۳"), false);
});

test("Persian-only corrections are allowed when no protected tokens change", () => {
  assert.equal(preservesProtectedTokens("می خوام برم", "می‌خوام برم."), true);
});

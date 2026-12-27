import test from "node:test";
import assert from "node:assert/strict";
import {
  createWorkspaceRecordInput,
  workspaceRecordToPrompt,
  isWorkspaceDomain,
} from "../src/features/workspace/recordSchema.ts";

test("workspace domains accept only the supported product modules", () => {
  assert.equal(isWorkspaceDomain("education"), true);
  assert.equal(isWorkspaceDomain("marketplace"), true);
  assert.equal(isWorkspaceDomain("unapproved-domain"), false);
});

test("record input trims text, drops unknown fields, and starts as a draft", () => {
  const record = createWorkspaceRecordInput("marketplace", "  چراغ مطالعه  ", {
    category: "  خانه و آشپزخانه ",
    price: " 25 ",
    untrustedColumn: "must not be stored",
  });

  assert.deepEqual(record, {
    domain: "marketplace",
    title: "چراغ مطالعه",
    status: "draft",
    payload: { category: "خانه و آشپزخانه", price: "25" },
  });
});

test("record input rejects empty titles and empty payloads", () => {
  assert.equal(createWorkspaceRecordInput("business", "   ", { industry: "food" }), null);
  assert.equal(createWorkspaceRecordInput("business", "طرح کسب‌وکار", { industry: "  " }), null);
});

test("AI handoff includes the selected record but never invents missing fields", () => {
  const prompt = workspaceRecordToPrompt("real_estate", {
    title: "آپارتمان محمدیه",
    payload: { location: "محمدیه", price: "نامشخص" },
  });

  assert.match(prompt, /آپارتمان محمدیه/);
  assert.match(prompt, /محمدیه/);
  assert.match(prompt, /نامشخص/);
  assert.doesNotMatch(prompt, /قیمت تأییدشده/);
});

test("record input rejects malformed payload objects instead of throwing", () => {
  assert.equal(createWorkspaceRecordInput("business", "Plan", null as unknown as Record<string, unknown>), null);
  assert.equal(createWorkspaceRecordInput("business", "Plan", [] as unknown as Record<string, unknown>), null);
});

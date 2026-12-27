export const WORKSPACE_DOMAINS = [
  "education",
  "trade",
  "marketplace",
  "business",
  "real_estate",
  "advertising",
] as const;

export type WorkspaceDomain = (typeof WORKSPACE_DOMAINS)[number];

export type WorkspaceRecordInput = {
  domain: WorkspaceDomain;
  title: string;
  status: "draft";
  payload: Record<string, string>;
};

export const WORKSPACE_FIELD_KEYS: Record<WorkspaceDomain, readonly string[]> = {
  education: ["subject", "level", "goal", "deadline"],
  trade: ["product", "target_market", "supplier", "price", "minimum_order", "source_url", "notes"],
  marketplace: ["category", "price", "currency", "quantity", "location", "description"],
  business: ["industry", "objective", "customer", "budget", "notes"],
  real_estate: ["property_type", "location", "price", "area", "source_url", "notes"],
  advertising: ["product", "audience", "platform", "budget", "objective", "ad_copy"],
};

const DOMAIN_LABELS: Record<WorkspaceDomain, string> = {
  education: "برنامه آموزشی",
  trade: "پرونده تجارت و تأمین‌کننده",
  marketplace: "آگهی بازارگاه",
  business: "پرونده کسب‌وکار",
  real_estate: "پرونده ملک",
  advertising: "پیش‌نویس کمپین تبلیغاتی",
};

export function isWorkspaceDomain(value: unknown): value is WorkspaceDomain {
  return typeof value === "string" &&
    (WORKSPACE_DOMAINS as readonly string[]).includes(value);
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLength);
}

export function createWorkspaceRecordInput(
  domain: WorkspaceDomain,
  titleValue: unknown,
  values: Record<string, unknown>,
): WorkspaceRecordInput | null {
  if (!isWorkspaceDomain(domain) || typeof values !== "object" || values === null || Array.isArray(values)) return null;

  const title = cleanText(titleValue, 120);
  if (!title) return null;

  const allowed = new Set(WORKSPACE_FIELD_KEYS[domain]);
  const payload: Record<string, string> = {};

  for (const [key, rawValue] of Object.entries(values)) {
    if (!allowed.has(key)) continue;
    const value = cleanText(rawValue, 1500);
    if (value) payload[key] = value;
  }

  if (Object.keys(payload).length === 0) return null;

  return { domain, title, status: "draft", payload };
}

export function workspaceRecordToPrompt(
  domain: WorkspaceDomain,
  record: { title: string; payload: Record<string, unknown> },
): string {
  const details = Object.entries(record.payload)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim().length > 0)
    .map(([key, value]) => `- ${key}: ${value.trim().slice(0, 1500)}`)
    .join("\n");

  return [
    `لطفاً به عنوان دستیار تخصصی بخش «${DOMAIN_LABELS[domain]}» کمک کن.`,
    `عنوان پرونده: ${cleanText(record.title, 120)}`,
    "اطلاعات ثبت‌شده زیر داده‌های کاربر هستند؛ موارد نامشخص را حدس نزن و برای تصمیم‌های حساس منبع و میزان اطمینان را مشخص کن:",
    details || "جزئیات بیشتری ثبت نشده است.",
    "بر اساس همین اطلاعات، تحلیل و گام بعدی عملی را پیشنهاد بده.",
  ].join("\n");
}

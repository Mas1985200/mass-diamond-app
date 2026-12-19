import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("mass-diamond-language", "fa");
  });
  await page.goto("/");
});

test("renders the Persian authentication screen with RTL direction", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "مس دایموند" })).toBeVisible();
  await expect(page.getByLabel("آدرس ایمیل")).toBeVisible();
  await expect(page.getByLabel("رمز عبور", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("main")).toHaveAttribute("dir", "rtl");
});

test("switches from sign-in to sign-up and validates mismatched passwords locally", async ({ page }) => {
  await page.getByRole("tab", { name: "ساخت حساب" }).click();

  await expect(page.getByLabel("تکرار رمز عبور")).toBeVisible();
  await page.getByLabel("آدرس ایمیل").fill("playwright@example.com");
  await page.getByLabel("رمز عبور", { exact: true }).fill("safe-test-password");
  await page.getByLabel("تکرار رمز عبور").fill("different-test-password");
  await page.getByRole("button", { name: "ساخت حساب", exact: true }).click();

  await expect(page.getByRole("alert")).toContainText("رمزهای عبور با یکدیگر مطابقت ندارند.");
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("renders the auth header and form cleanly at 375x667 without horizontal or vertical clipping", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });

  const authSection = page.locator("main section").filter({ has: page.getByLabel("آدرس ایمیل") });
  const mobileHeader = authSection.locator(":scope > div").first();
  const logo = mobileHeader.locator("svg").first();
  const persianToggle = mobileHeader.getByRole("button", { name: "فارسی", exact: true });
  const englishToggle = mobileHeader.getByRole("button", { name: "EN", exact: true });
  const email = page.getByLabel("آدرس ایمیل");
  const password = page.getByLabel("رمز عبور", { exact: true });
  const submit = page.getByRole("button", { name: "ورود", exact: true });

  await expect(logo).toBeVisible();
  await expect(persianToggle).toBeVisible();
  await expect(englishToggle).toBeVisible();
  await expect(email).toBeVisible();
  await expect(password).toBeVisible();
  await expect(submit).toBeVisible();

  const metrics = await page.evaluate(() => {
    const main = document.querySelector("main");
    const authSection = document.querySelector("main section:has(#auth-email)");
    const mobileHeader = authSection?.querySelector(":scope > div");
    const authCard = authSection?.querySelector(":scope > div:nth-child(2)");
    const form = authSection?.querySelector("form");
    const submitButton = form?.querySelector('button[type="submit"]');
    const rect = (element: Element | null | undefined) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      document: { clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight },
      bodyScrollWidth: document.body.scrollWidth,
      main: main ? { clientHeight: main.clientHeight, scrollHeight: main.scrollHeight, overflowY: getComputedStyle(main).overflowY } : null,
      logo: rect(mobileHeader?.querySelector("svg")),
      header: rect(mobileHeader),
      languageToggle: rect(mobileHeader?.querySelector("button[aria-pressed]")?.parentElement),
      authCard: rect(authCard),
      email: rect(authSection?.querySelector("#auth-email")),
      password: rect(authSection?.querySelector("#auth-password")),
      submit: rect(submitButton),
    };
  });

  console.log("MOBILE_AUTH_375X667_METRICS", JSON.stringify(metrics));
  await page.screenshot({ path: "test-results/mobile-auth-375x667.png", fullPage: true });

  expect(metrics.viewport).toEqual({ width: 375, height: 667 });
  expect(metrics.document.scrollWidth).toBeLessThanOrEqual(375);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(375);

  for (const [name, box] of Object.entries({
    logo: metrics.logo,
    header: metrics.header,
    languageToggle: metrics.languageToggle,
    authCard: metrics.authCard,
    email: metrics.email,
    password: metrics.password,
    submit: metrics.submit,
  })) {
    expect(box, `${name} should have a measurable bounding box`).not.toBeNull();
    expect(box!.x, `${name} should not be clipped on the left`).toBeGreaterThanOrEqual(0);
    expect(box!.right, `${name} should not overflow the right edge`).toBeLessThanOrEqual(375);
  }

  expect(metrics.main).not.toBeNull();
  expect(metrics.main!.scrollHeight, "main content should not be vertically clipped by its own container").toBeLessThanOrEqual(metrics.main!.clientHeight + 1);
  expect(metrics.document.scrollHeight, "the document should extend far enough to contain the submit button").toBeGreaterThanOrEqual(metrics.submit!.bottom);
});

test("language switch updates the document direction and visible labels", async ({ page }) => {
  await page.getByRole("button", { name: "EN", exact: true }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByLabel("Email address")).toBeVisible();
});

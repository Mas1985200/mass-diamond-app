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

test("does not overflow horizontally on a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));

  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test("language switch updates the document direction and visible labels", async ({ page }) => {
  await page.getByRole("button", { name: "EN", exact: true }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByLabel("Email address")).toBeVisible();
});

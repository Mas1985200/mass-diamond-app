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

test("switches to sign-up and validates mismatched passwords locally on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole("tab", { name: "ساخت حساب" }).click();

  const email = page.getByLabel("آدرس ایمیل");
  const password = page.getByLabel("رمز عبور", { exact: true });
  const confirmation = page.getByLabel("تکرار رمز عبور");
  const submit = page.getByRole("button", { name: "ساخت حساب", exact: true });

  await expect(confirmation).toBeVisible();
  await email.fill("playwright@example.com");
  await password.fill("safe-test-password");
  await confirmation.fill("different-test-password");
  await submit.scrollIntoViewIfNeeded();
  await submit.click();

  await expect(page.getByRole("alert")).toContainText("رمزهای عبور با یکدیگر مطابقت ندارند.");
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("shows a specific message when the email is already registered", async ({ page }) => {
  await page.getByRole("tab", { name: "ساخت حساب" }).click();
  await page.route("**/auth/v1/signup**", async (route) => {
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ code: "user_already_exists", msg: "User already registered" }),
    });
  });

  await page.getByLabel("آدرس ایمیل").fill("existing@example.com");
  await page.getByLabel("رمز عبور", { exact: true }).fill("safe-test-password");
  await page.getByLabel("تکرار رمز عبور").fill("safe-test-password");
  await page.getByRole("button", { name: "ساخت حساب", exact: true }).click();

  await expect(page.getByRole("alert")).toContainText("این ایمیل قبلاً ثبت شده است.");
});

test("375x667 mobile login has no horizontal overflow and the full form is reachable by scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });

  const authSection = page.locator("main section").filter({ has: page.getByLabel("آدرس ایمیل") });
  const mobileHeader = authSection.locator(":scope > div").first();
  const logo = mobileHeader.locator("img").first();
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
      document: {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      },
      bodyScrollWidth: document.body.scrollWidth,
      logo: rect(mobileHeader?.querySelector("img")),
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

  expect(metrics.document.scrollHeight).toBeGreaterThan(667);
  // The compacted header now places the submit button inside the initial viewport.
  expect(metrics.submit!.bottom).toBeLessThanOrEqual(667);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(submit).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("authentication layout has no horizontal overflow across phone, tablet, and desktop widths", async ({ page }) => {
  const viewports = [
    { width: 320, height: 640 },
    { width: 360, height: 800 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 414, height: 896 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1023, height: 768 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const metrics = await page.evaluate(() => {
      const authSection = document.querySelector("main section:has(#auth-email)");
      const card = authSection?.querySelector(":scope > div:nth-child(2)");
      const box = card?.getBoundingClientRect();
      return {
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        cardLeft: box?.left ?? null,
        cardRight: box?.right ?? null,
      };
    });

    expect(metrics.documentWidth, `document overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.width);
    expect(metrics.bodyWidth, `body overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.width);
    expect(metrics.cardLeft, `auth card missing at ${viewport.width}x${viewport.height}`).not.toBeNull();
    expect(metrics.cardLeft!, `auth card clipped on left at ${viewport.width}px`).toBeGreaterThanOrEqual(0);
    expect(metrics.cardRight!, `auth card clipped on right at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width);
  }
});

test("password visibility, forgot-password navigation, and return-to-login work without submitting data", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });

  const password = page.getByLabel("رمز عبور", { exact: true });
  await password.fill("test-only-password");
  await page.getByRole("button", { name: "نمایش رمز عبور" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "مخفی کردن رمز عبور" }).click();
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "رمز عبور را فراموش کرده‌اید؟" }).click();
  await expect(page.getByText("رمز عبور را فراموش کرده‌اید؟", { exact: true })).toBeVisible();
  await expect(page.getByLabel("آدرس ایمیل")).toBeVisible();
  await expect(page.getByLabel("رمز عبور", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "بازگشت به صفحه ورود" }).click();
  await expect(page.getByRole("heading", { name: "مس دایموند" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ادامه با حساب گوگل" })).toBeVisible();
});

test("language switch updates the document direction and visible labels", async ({ page }) => {
  await page.getByRole("button", { name: "EN", exact: true }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByLabel("Email address")).toBeVisible();
});

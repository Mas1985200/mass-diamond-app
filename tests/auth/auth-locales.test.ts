import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fa = readFileSync(new URL("../../src/i18n/locales/fa.ts", import.meta.url), "utf8");
const en = readFileSync(new URL("../../src/i18n/locales/en.ts", import.meta.url), "utf8");

const requiredAuthKeys = [
  "brand", "heroTitle", "heroDescription", "featureChat", "featureSearch",
  "featureCreate", "featureBusiness", "globalAccess", "authOptions",
  "loginSubtitle", "signupSubtitle", "forgotSubtitle", "recoveryTitle",
  "recoverySubtitle", "email", "emailPlaceholder", "password", "newPassword",
  "passwordPlaceholder", "confirmPassword", "confirmPasswordPlaceholder",
  "login", "signup", "continueWithGoogle", "orDivider", "forgotPassword",
  "backToLogin", "sendResetLink", "updatePassword", "resetSent", "signupSuccess",
  "loading", "showPassword", "hidePassword", "securityNote",
  "invalidCredentials", "emailNotConfirmed", "emailAlreadyRegistered",
  "passwordTooShort", "passwordMismatch", "invalidEmail", "rateLimit",
  "networkError", "providerDisabled", "genericError",
] as const;

test("Persian and English auth dictionaries contain every required label", () => {
  for (const [language, source] of [["fa", fa], ["en", en]] as const) {
    for (const key of requiredAuthKeys) {
      const pattern = new RegExp("\\b" + key + ":\\s*[\"'][^\"']+[\"']");
      assert.match(source, pattern, language + "." + key + " must exist and be non-empty");
    }
  }
});

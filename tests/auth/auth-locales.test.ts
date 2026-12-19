import test from "node:test";
import assert from "node:assert/strict";

import { fa } from "../../src/i18n/locales/fa";
import { en } from "../../src/i18n/locales/en";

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
  for (const [language, dictionary] of [["fa", fa], ["en", en]] as const) {
    for (const key of requiredAuthKeys) {
      assert.equal(typeof dictionary.auth[key], "string", language + "." + key);
      assert.ok(dictionary.auth[key].length > 0, language + "." + key + " must not be empty");
    }
  }
});

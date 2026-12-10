// src/i18n/types.ts
// The definitions of languages and the shape of the translation files.

export type LanguageCode =
  | "fa"
  | "en"
  | "ar"
  | "tr"
  | "fr"
  | "de"
  | "es"
  | "nl"
  | "ru"
  | "ko"
  | "ja"
  | "hi"
  | "zh";

export type TextDirection = "rtl" | "ltr";

export interface TranslationSchema {
  auth: {
    brand: string;
    loginSubtitle: string;
    signupSubtitle: string;
    email: string;
    password: string;
    confirmPassword: string;
  };
  entryIntro: {
    greeting: string;
    brand: string;
    tagline: string;
    introLine: string;
    capabilities: {
      ask: string;
      web: string;
      image: string;
      video: string;
      learn: string;
      product: string;
      property: string;
      ad: string;
    };
  };
}

export type LanguageCode =
  | "fa" | "en" | "ar" | "tr" | "fr" | "de" | "es"
  | "nl" | "ru" | "ko" | "ja" | "hi" | "zh";

export type TextDirection = "rtl" | "ltr";

export interface TranslationSchema {
  auth: {
    brand: string;
    loginSubtitle: string;
    signupSubtitle: string;
    login: string;
    signup: string;
    loginHeading: string;
    signupHeading: string;
    authOptions: string;
    continueWithGoogle: string;
    orDivider: string;
    email: string;
    emailPlaceholder: string;
    password: string;
    passwordPlaceholder: string;
    confirmPassword: string;
    confirmPasswordPlaceholder: string;
    showPassword: string;
    hidePassword: string;
    loading: string;
    createAccount: string;
    signupSuccess: string;
    secureNote: string;
    welcomeTitle: string;
    welcomeDescription: string;
    tagline: string;
    invalidCredentials: string;
    emailNotConfirmed: string;
    emailAlreadyRegistered: string;
    passwordTooShort: string;
    passwordMismatch: string;
    invalidEmail: string;
    rateLimit: string;
    networkError: string;
    providerDisabled: string;
    genericError: string;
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

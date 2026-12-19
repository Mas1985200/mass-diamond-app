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
    heroTitle: string;
    heroDescription: string;
    featureChat: string;
    featureSearch: string;
    featureCreate: string;
    featureBusiness: string;
    globalAccess: string;
    authOptions: string;
    loginSubtitle: string;
    signupSubtitle: string;
    forgotSubtitle: string;
    recoveryTitle: string;
    recoverySubtitle: string;
    email: string;
    emailPlaceholder: string;
    password: string;
    newPassword: string;
    passwordPlaceholder: string;
    confirmPassword: string;
    confirmPasswordPlaceholder: string;
    login: string;
    signup: string;
    continueWithGoogle: string;
    orDivider: string;
    forgotPassword: string;
    backToLogin: string;
    sendResetLink: string;
    updatePassword: string;
    resetSent: string;
    signupSuccess: string;
    loading: string;
    showPassword: string;
    hidePassword: string;
    securityNote: string;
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

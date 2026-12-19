import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { useI18n } from "../../i18n/I18nProvider";
import DiamondMark from "../../components/DiamondMark";

export interface AuthProps {
  readonly supabase: SupabaseClient;
  readonly recoveryMode?: boolean;
  readonly onPasswordUpdated?: () => void;
}

type AuthMode = "login" | "signup" | "forgot";

type AuthErrorKey =
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "emailAlreadyRegistered"
  | "passwordTooShort"
  | "passwordMismatch"
  | "invalidEmail"
  | "rateLimit"
  | "networkError"
  | "providerDisabled"
  | "genericError";

function getAuthErrorKey(error: unknown): AuthErrorKey {
  const message = error instanceof Error ? error.message.toLowerCase() : "";

  if (message.includes("invalid login credentials") || message.includes("invalid credentials")) return "invalidCredentials";
  if (message.includes("email not confirmed")) return "emailNotConfirmed";
  if (message.includes("user already registered") || message.includes("already been registered")) return "emailAlreadyRegistered";
  if (message.includes("password should be at least") || message.includes("password is too short")) return "passwordTooShort";
  if (message.includes("unable to validate email address") || message.includes("invalid email")) return "invalidEmail";
  if (message.includes("email rate limit exceeded") || message.includes("rate limit")) return "rateLimit";
  if (message.includes("provider is not enabled") || message.includes("unsupported provider")) return "providerDisabled";
  if (message.includes("network") || message.includes("fetch failed") || message.includes("failed to fetch")) return "networkError";

  return "genericError";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function EyeIcon({ visible }: { readonly visible: boolean }) {
  return visible ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" strokeLinecap="round" />
      <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.7 4.5 9.5 6-.3.6-1.2 1.8-2.5 2.9M6.2 6.2C3.9 7.7 2.8 9.8 2.5 11c.8 1.5 4.3 6 9.5 6 1 0 1.9-.2 2.7-.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

const inputClassName = "w-full rounded-xl border border-white/10 bg-[#080e0b]/90 px-4 py-3.5 text-[15px] text-white placeholder:text-white/30 outline-none transition focus:border-[#39ff88]/70 focus:ring-4 focus:ring-[#39ff88]/10 disabled:cursor-not-allowed disabled:opacity-60 [-webkit-text-fill-color:#fff]";

export default function Auth({ supabase, recoveryMode = false, onPasswordUpdated }: AuthProps) {
  const { t, direction, language, setLanguage } = useI18n();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const isRecovery = recoveryMode;
  const isSignUp = !isRecovery && mode === "signup";
  const isForgotPassword = !isRecovery && mode === "forgot";
  const needsPassword = !isForgotPassword;
  const needsConfirmation = isSignUp || isRecovery;

  const changeMode = (nextMode: AuthMode) => {
    if (loading || isRecovery) return;
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(null);
    setMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    setError(null);
    setMessage(null);

    const normalizedEmail = email.trim();
    if (!isRecovery && !normalizedEmail) {
      setError("invalidEmail");
      return;
    }

    if (needsPassword && password.length < 6) {
      setError("passwordTooShort");
      return;
    }

    if (needsConfirmation && password !== confirmPassword) {
      setError("passwordMismatch");
      return;
    }

    setLoading(true);
    try {
      if (isRecovery) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        setPassword("");
        setConfirmPassword("");
        onPasswordUpdated?.();
        return;
      }

      if (isForgotPassword) {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: window.location.origin,
        });
        if (resetError) throw resetError;
        setMessage(t("auth.resetSent"));
        return;
      }

      if (isSignUp) {
        const { error: signUpError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });
        if (signUpError) throw signUpError;
        setPassword("");
        setConfirmPassword("");
        setMessage(t("auth.signupSuccess"));
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (signInError) throw signInError;
    } catch (authError) {
      setError(getAuthErrorKey(authError));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (loading || isRecovery) return;
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (oauthError) throw oauthError;
    } catch (authError) {
      setError(getAuthErrorKey(authError));
      setLoading(false);
    }
  };

  const title = isRecovery
    ? t("auth.recoveryTitle")
    : isForgotPassword
      ? t("auth.forgotPassword")
      : t("auth.brand");

  const subtitle = isRecovery
    ? t("auth.recoverySubtitle")
    : isForgotPassword
      ? t("auth.forgotSubtitle")
      : isSignUp
        ? t("auth.signupSubtitle")
        : t("auth.loginSubtitle");

  const submitLabel = loading
    ? t("auth.loading")
    : isRecovery
      ? t("auth.updatePassword")
      : isForgotPassword
        ? t("auth.sendResetLink")
        : isSignUp
          ? t("auth.signup")
          : t("auth.login");

  return (
    <main dir={direction} className="relative min-h-[100svh] overflow-hidden bg-[#050907] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-[#39ff88]/[0.08] blur-[110px]" />
        <div className="absolute -bottom-48 -right-32 h-[32rem] w-[32rem] rounded-full bg-emerald-500/[0.07] blur-[130px]" />
        <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "42px 42px" }} />
      </div>

      <div className="relative mx-auto grid min-h-[100svh] w-full max-w-6xl grid-cols-1 items-center gap-8 px-4 py-7 sm:px-6 lg:grid-cols-[1fr_0.92fr] lg:gap-16 lg:px-10 lg:py-12">
        <section className="hidden lg:block">
          <div className="mb-9 inline-flex items-center gap-4">
            <DiamondMark size={76} title={t("auth.brand")} />
            <div>
              <p className="text-2xl font-bold tracking-tight text-white">{t("auth.brand")}</p>
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.28em] text-[#39ff88]/70">ONE APP · EVERY NEED</p>
            </div>
          </div>
          <h1 className="max-w-xl text-5xl font-semibold leading-[1.16] tracking-tight text-white xl:text-6xl">
            {t("auth.heroTitle")}
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-white/55">{t("auth.heroDescription")}</p>
          <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
            {["chat", "search", "create", "business"].map((item) => (
              <div key={item} className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#39ff88]/20 bg-[#39ff88]/[0.08] text-[#39ff88]">
                  {item === "chat" ? "✦" : item === "search" ? "⌕" : item === "create" ? "◈" : "↗"}
                </span>
                <span className="text-sm font-medium text-white/80">{t(`auth.feature${item[0].toUpperCase()}${item.slice(1)}`)}</span>
              </div>
            ))}
          </div>
          <p className="mt-12 text-xs tracking-wide text-white/30">{t("auth.globalAccess")}</p>
        </section>

        <section className="mx-auto w-full max-w-[470px]">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-3">
              <DiamondMark size={50} title={t("auth.brand")} />
              <span className="text-lg font-bold tracking-tight">{t("auth.brand")}</span>
            </div>
            <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-1 text-xs">
              <button type="button" onClick={() => setLanguage("fa")} aria-pressed={language === "fa"} className={`rounded-full px-3 py-1.5 ${language === "fa" ? "bg-[#39ff88] font-semibold text-black" : "text-white/60"}`}>فارسی</button>
              <button type="button" onClick={() => setLanguage("en")} aria-pressed={language === "en"} className={`rounded-full px-3 py-1.5 ${language === "en" ? "bg-[#39ff88] font-semibold text-black" : "text-white/60"}`}>EN</button>
            </div>
          </div>

          <div className="rounded-[28px] border border-[#39ff88]/15 bg-[#0b110e]/90 p-5 shadow-[0_24px_90px_rgba(0,0,0,.48),0_0_48px_rgba(57,255,136,.07)] backdrop-blur-2xl sm:p-8">
            <div className="mb-7 hidden justify-end lg:flex">
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-1 text-xs">
                <button type="button" onClick={() => setLanguage("fa")} aria-pressed={language === "fa"} className={`rounded-full px-3 py-1.5 transition ${language === "fa" ? "bg-[#39ff88] font-semibold text-black" : "text-white/60 hover:text-white"}`}>فارسی</button>
                <button type="button" onClick={() => setLanguage("en")} aria-pressed={language === "en"} className={`rounded-full px-3 py-1.5 transition ${language === "en" ? "bg-[#39ff88] font-semibold text-black" : "text-white/60 hover:text-white"}`}>EN</button>
              </div>
            </div>

            <div className="mb-7 text-center">
              <div className="mb-4 flex justify-center lg:hidden">
                <div className="rounded-2xl border border-[#39ff88]/15 bg-[#39ff88]/[0.06] p-3">
                  <span className="text-2xl text-[#39ff88]">✦</span>
                </div>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-white">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-white/50">{subtitle}</p>
            </div>

            {!isRecovery && !isForgotPassword && (
              <div role="tablist" aria-label={t("auth.authOptions")} className="mb-6 grid grid-cols-2 rounded-xl border border-white/[0.08] bg-black/25 p-1">
                <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => changeMode("login")} disabled={loading} className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${mode === "login" ? "bg-[#39ff88] text-[#061009] shadow-[0_5px_20px_rgba(57,255,136,.16)]" : "text-white/50 hover:text-white"}`}>{t("auth.login")}</button>
                <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => changeMode("signup")} disabled={loading} className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${mode === "signup" ? "bg-[#39ff88] text-[#061009] shadow-[0_5px_20px_rgba(57,255,136,.16)]" : "text-white/50 hover:text-white"}`}>{t("auth.signup")}</button>
              </div>
            )}

            {!isRecovery && !isForgotPassword && mode === "login" && (
              <>
                <button type="button" onClick={handleGoogleSignIn} disabled={loading} className="flex w-full items-center justify-center gap-3 rounded-xl border border-white/10 bg-white/[0.045] px-4 py-3.5 text-sm font-semibold text-white transition hover:border-white/20 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60">
                  <GoogleIcon />
                  <span>{t("auth.continueWithGoogle")}</span>
                </button>
                <div className="my-5 flex items-center gap-3">
                  <span className="h-px flex-1 bg-white/10" />
                  <span className="text-[11px] uppercase tracking-[0.18em] text-white/30">{t("auth.orDivider")}</span>
                  <span className="h-px flex-1 bg-white/10" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {!isRecovery && (
                <div className="space-y-2">
                  <label htmlFor="auth-email" className="block text-sm font-medium text-white/75">{t("auth.email")}</label>
                  <input id="auth-email" name="email" type="email" inputMode="email" autoComplete="email" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={loading} placeholder={t("auth.emailPlaceholder")} className={inputClassName} />
                </div>
              )}

              {needsPassword && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="auth-password" className="block text-sm font-medium text-white/75">{isRecovery ? t("auth.newPassword") : t("auth.password")}</label>
                    {!isRecovery && !isSignUp && !isForgotPassword && (
                      <button type="button" onClick={() => changeMode("forgot")} className="text-xs font-medium text-[#39ff88]/80 transition hover:text-[#39ff88]">{t("auth.forgotPassword")}</button>
                    )}
                  </div>
                  <div className="relative">
                    <input id="auth-password" name="password" type={showPassword ? "text" : "password"} autoComplete={isSignUp || isRecovery ? "new-password" : "current-password"} dir="ltr" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required disabled={loading} placeholder={t("auth.passwordPlaceholder")} className={`${inputClassName} ${direction === "rtl" ? "pl-12" : "pr-12"}`} />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")} aria-pressed={showPassword} className={`absolute top-1/2 -translate-y-1/2 rounded-lg p-2 text-white/40 transition hover:text-[#39ff88] ${direction === "rtl" ? "left-2" : "right-2"}`}>
                      <EyeIcon visible={showPassword} />
                    </button>
                  </div>
                </div>
              )}

              {needsConfirmation && (
                <div className="space-y-2">
                  <label htmlFor="auth-confirm-password" className="block text-sm font-medium text-white/75">{t("auth.confirmPassword")}</label>
                  <div className="relative">
                    <input id="auth-confirm-password" name="confirmPassword" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" dir="ltr" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={6} required disabled={loading} placeholder={t("auth.confirmPasswordPlaceholder")} className={`${inputClassName} ${direction === "rtl" ? "pl-12" : "pr-12"}`} />
                    <button type="button" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? t("auth.hidePassword") : t("auth.showPassword")} aria-pressed={showConfirmPassword} className={`absolute top-1/2 -translate-y-1/2 rounded-lg p-2 text-white/40 transition hover:text-[#39ff88] ${direction === "rtl" ? "left-2" : "right-2"}`}>
                      <EyeIcon visible={showConfirmPassword} />
                    </button>
                  </div>
                </div>
              )}

              {error && <div role="alert" aria-live="assertive" className="rounded-xl border border-red-400/20 bg-red-400/[0.08] px-4 py-3 text-sm leading-6 text-red-200">{t(`auth.${error}`)}</div>}
              {message && <div role="status" aria-live="polite" className="rounded-xl border border-[#39ff88]/20 bg-[#39ff88]/[0.07] px-4 py-3 text-sm leading-6 text-[#a5ffc6]">{message}</div>}

              <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#39ff88] px-4 py-3.5 text-sm font-bold text-[#061009] shadow-[0_8px_24px_rgba(57,255,136,.14)] transition hover:brightness-105 active:scale-[.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#39ff88] disabled:cursor-not-allowed disabled:opacity-60">
                {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-black/25 border-t-black" aria-hidden="true" />}
                {submitLabel}
              </button>
            </form>

            {(isForgotPassword || isRecovery) && (
              <button type="button" onClick={() => { if (!isRecovery) changeMode("login"); }} disabled={loading || isRecovery} className="mt-5 w-full text-center text-sm font-medium text-white/55 transition hover:text-[#39ff88] disabled:cursor-default">
                {t("auth.backToLogin")}
              </button>
            )}

            <p className="mt-6 text-center text-xs leading-5 text-white/30">{t("auth.securityNote")}</p>
          </div>

          <p className="mt-5 text-center text-[11px] tracking-wide text-white/25">MASS DIAMOND · ONE APP. EVERY NEED. ANYWHERE.</p>
        </section>
      </div>
    </main>
  );
}

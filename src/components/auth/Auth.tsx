import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { useI18n } from "../../i18n/I18nProvider";
import DiamondMark from "../../components/DiamondMark";

export interface AuthProps {
  readonly supabase: SupabaseClient;
}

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
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message).toLowerCase()
      : "";

  if (message.includes("invalid login credentials") || message.includes("invalid credentials")) return "invalidCredentials";
  if (message.includes("email not confirmed")) return "emailNotConfirmed";
  if (message.includes("user already registered")) return "emailAlreadyRegistered";
  if (message.includes("password should be at least") || message.includes("password is too short")) return "passwordTooShort";
  if (message.includes("unable to validate email address") || message.includes("invalid email")) return "invalidEmail";
  if (message.includes("email rate limit exceeded") || message.includes("rate limit")) return "rateLimit";
  if (message.includes("provider is not enabled") || message.includes("unsupported provider")) return "providerDisabled";
  if (message.includes("fetch") || message.includes("network") || message.includes("failed to")) return "networkError";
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

const fieldClass =
  "w-full rounded-xl border border-white/10 bg-[#080d0a] px-4 py-3.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-[#39FF88]/70 focus:ring-4 focus:ring-[#39FF88]/10 disabled:cursor-not-allowed disabled:opacity-60";

const labelClass = "mb-2 block text-sm font-medium text-white/75";

export default function Auth({ supabase }: AuthProps) {
  const { t, direction } = useI18n();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    setError(null);
    setMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("invalidEmail");
      return;
    }
    if (isSignUp && password.length < 6) {
      setError("passwordTooShort");
      return;
    }
    if (isSignUp && password !== confirmPassword) {
      setError("passwordMismatch");
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { error: signUpError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });
        if (signUpError) throw signUpError;
        setPassword("");
        setConfirmPassword("");
        setMessage(t("auth.signupSuccess"));
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInError) throw signInError;
      }
    } catch (authError) {
      setError(getAuthErrorKey(authError));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (loading) return;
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

  const changeMode = (nextIsSignUp: boolean) => {
    if (loading || nextIsSignUp === isSignUp) return;
    setIsSignUp(nextIsSignUp);
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(null);
    setMessage(null);
  };

  return (
    <main
      dir={direction}
      className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#050907] px-4 py-8 text-white sm:px-6"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 -top-32 h-80 w-80 rounded-full bg-[#39FF88]/10 blur-[100px]" />
        <div className="absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-emerald-500/10 blur-[110px]" />
        <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)", backgroundSize: "42px 42px" }} />
      </div>

      <section className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#0a100d]/90 shadow-[0_30px_120px_rgba(0,0,0,.55)] backdrop-blur-2xl lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative hidden min-h-[650px] flex-col justify-between overflow-hidden border-e border-white/10 bg-gradient-to-br from-[#102219] via-[#0a130e] to-[#070b09] p-10 lg:flex">
          <div aria-hidden="true" className="absolute -right-24 top-24 h-72 w-72 rounded-full border border-[#39FF88]/10" />
          <div aria-hidden="true" className="absolute -right-12 top-36 h-48 w-48 rounded-full border border-[#39FF88]/15" />
          <div className="relative">
            <div className="mb-8 flex items-center gap-3">
              <DiamondMark size={54} />
              <span className="text-lg font-semibold tracking-wide">MASS DIAMOND</span>
            </div>
            <p className="max-w-sm text-3xl font-semibold leading-[1.35] tracking-tight">
              {t("auth.welcomeTitle")}
            </p>
            <p className="mt-5 max-w-sm text-sm leading-7 text-white/55">
              {t("auth.welcomeDescription")}
            </p>
          </div>
          <div className="relative rounded-2xl border border-[#39FF88]/15 bg-[#39FF88]/[0.06] p-5">
            <div className="mb-3 h-1 w-12 rounded-full bg-[#39FF88]" />
            <p className="text-sm leading-7 text-white/75">{t("auth.tagline")}</p>
          </div>
        </aside>

        <div className="mx-auto w-full max-w-xl p-6 sm:p-10 lg:px-14 lg:py-12">
          <div className="mb-8 text-center lg:hidden">
            <div className="mb-3 flex justify-center"><DiamondMark size={76} /></div>
            <p className="text-xl font-semibold tracking-wide">MASS DIAMOND</p>
          </div>

          <div className="mb-8">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#39FF88]">MASS DIAMOND</p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {isSignUp ? t("auth.signupHeading") : t("auth.loginHeading")}
            </h1>
            <p className="mt-3 text-sm leading-6 text-white/55">
              {isSignUp ? t("auth.signupSubtitle") : t("auth.loginSubtitle")}
            </p>
          </div>

          <div role="tablist" aria-label={t("auth.authOptions")} className="mb-7 grid grid-cols-2 rounded-xl border border-white/10 bg-black/25 p-1">
            <button type="button" role="tab" aria-selected={!isSignUp} onClick={() => changeMode(false)} disabled={loading}
              className={"rounded-lg px-4 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF88] disabled:opacity-50 " + (!isSignUp ? "bg-[#39FF88] text-[#041009] shadow-[0_0_22px_rgba(57,255,136,.15)]" : "text-white/55 hover:text-white")}>
              {t("auth.login")}
            </button>
            <button type="button" role="tab" aria-selected={isSignUp} onClick={() => changeMode(true)} disabled={loading}
              className={"rounded-lg px-4 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF88] disabled:opacity-50 " + (isSignUp ? "bg-[#39FF88] text-[#041009] shadow-[0_0_22px_rgba(57,255,136,.15)]" : "text-white/55 hover:text-white")}>
              {t("auth.signup")}
            </button>
          </div>

          <button type="button" onClick={handleGoogleSignIn} disabled={loading}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3.5 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF88] disabled:cursor-not-allowed disabled:opacity-50">
            <GoogleIcon />
            <span>{t("auth.continueWithGoogle")}</span>
          </button>

          <div className="my-7 flex items-center gap-3">
            <span className="h-px flex-1 bg-white/10" />
            <span className="text-xs text-white/40">{t("auth.orDivider")}</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="auth-email" className={labelClass}>{t("auth.email")}</label>
              <input id="auth-email" name="email" type="email" inputMode="email" autoComplete="email" dir="ltr"
                value={email} onChange={(event) => setEmail(event.target.value)} required disabled={loading}
                placeholder={t("auth.emailPlaceholder")} className={fieldClass} />
            </div>

            <div>
              <label htmlFor="auth-password" className={labelClass}>{t("auth.password")}</label>
              <div className="relative">
                <input id="auth-password" name="password" type={showPassword ? "text" : "password"}
                  autoComplete={isSignUp ? "new-password" : "current-password"} dir="ltr"
                  value={password} onChange={(event) => setPassword(event.target.value)} required disabled={loading}
                  minLength={isSignUp ? 6 : undefined} placeholder={t("auth.passwordPlaceholder")}
                  className={fieldClass + (direction === "rtl" ? " pl-20" : " pr-20")} />
                <button type="button" onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                  className={"absolute inset-y-0 px-3 text-xs font-medium text-[#39FF88] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#39FF88] " + (direction === "rtl" ? "left-1" : "right-1")}>
                  {showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                </button>
              </div>
            </div>

            {isSignUp && (
              <div>
                <label htmlFor="auth-confirm-password" className={labelClass}>{t("auth.confirmPassword")}</label>
                <div className="relative">
                  <input id="auth-confirm-password" name="confirmPassword" type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password" dir="ltr" value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)} required minLength={6} disabled={loading}
                    placeholder={t("auth.confirmPasswordPlaceholder")}
                    className={fieldClass + (direction === "rtl" ? " pl-20" : " pr-20")} />
                  <button type="button" onClick={() => setShowConfirmPassword((value) => !value)}
                    aria-label={showConfirmPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    className={"absolute inset-y-0 px-3 text-xs font-medium text-[#39FF88] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#39FF88] " + (direction === "rtl" ? "left-1" : "right-1")}>
                    {showConfirmPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div role="alert" aria-live="polite" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm leading-6 text-red-200">
                {t("auth." + error)}
              </div>
            )}
            {message && (
              <div role="status" aria-live="polite" className="rounded-xl border border-[#39FF88]/25 bg-[#39FF88]/[0.08] px-4 py-3 text-sm leading-6 text-[#8dffb8]">
                {message}
              </div>
            )}

            <button type="submit" disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#39FF88] px-4 py-4 text-sm font-bold text-[#041009] shadow-[0_8px_28px_rgba(57,255,136,.13)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#39FF88]/25 disabled:cursor-not-allowed disabled:opacity-60">
              {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-[#041009]/30 border-t-[#041009]" />}
              {loading ? t("auth.loading") : isSignUp ? t("auth.createAccount") : t("auth.login")}
            </button>
          </form>

          <p className="mt-7 text-center text-xs leading-6 text-white/35">{t("auth.secureNote")}</p>
        </div>
      </section>
    </main>
  );
}

"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { supabase } from "@/lib/supabaseClient";
import PasswordInput from "@/components/PasswordInput";
import Spinner from "@/components/Spinner";
import { loginSchema, type LoginFormValues } from "@/lib/validation/authSchemas";
import { AUTH_NETWORK_ERROR, mapAuthError } from "@/lib/authErrors";
import { useLanguage } from "@/lib/i18n/LanguageContext";

// Only allow redirecting back to a same-origin, relative path. This stops
// the redirectTo query param (which is attacker-controllable) from being
// used to bounce a user off to an external site after login.
function sanitizeRedirectTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

function LoginPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = sanitizeRedirectTo(searchParams.get("redirectTo"));

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const handleLogin = async (values: LoginFormValues) => {
    setLoading(true);
    setFormError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword(values);
      if (error) {
        setFormError(mapAuthError(error));
        return;
      }
      setRedirecting(true);
      // Refresh server components/middleware session state before navigating
      // so a successful login cannot bounce silently back to /login.
      router.refresh();
      router.push(redirectTo);
    } catch {
      setFormError(AUTH_NETWORK_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setFormError(null);
    try {
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("redirectTo", redirectTo);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl.toString() },
      });
      if (error) setFormError(mapAuthError(error));
    } catch {
      setFormError(AUTH_NETWORK_ERROR);
    }
  };

  // same oauth pattern as google, just a different provider name
  const handleGithubLogin = async () => {
    setFormError(null);
    try {
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("redirectTo", redirectTo);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: callbackUrl.toString() },
      });
      if (error) setFormError(mapAuthError(error));
    } catch {
      setFormError(AUTH_NETWORK_ERROR);
    }
  };

  if (redirecting) {
    return (
      <div className="flex items-center justify-center px-4 py-16 min-h-[80vh]">
        <div className="w-full max-w-sm bg-surface border border-line rounded-panel shadow-panel p-8 flex flex-col items-center gap-3 text-center">
          <Spinner className="h-6 w-6 text-brand" />
          <p role="status" className="text-sm text-ink-2">
            {t("auth.redirecting")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center px-4 py-16 min-h-[80vh]">
      <div className="w-full max-w-sm bg-surface border border-line rounded-panel shadow-panel p-8">
        <h1 className="text-2xl font-bold mb-1">{t("auth.loginTitle")}</h1>
        <p className="text-sm text-ink-2 mb-6">{t("auth.loginSubtitle")}</p>
        <form onSubmit={handleSubmit(handleLogin)} className="flex flex-col gap-4">
          {formError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-coral-text dark:border-red-900 dark:bg-red-950/40">
              {formError}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-ink-2 mb-1.5">
              {t("auth.email")}
            </label>
            <input
              type="email"
              placeholder="you@example.com" dir="ltr"
              autoComplete="email"
              aria-invalid={errors.email ? "true" : "false"}
              className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/50 focus:border-brand transition"
              {...register("email")}
            />
            {errors.email && (
              <p role="alert" className="text-coral-text text-xs mt-1.5">
                {errors.email.message}
              </p>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-ink-2">
                {t("auth.password")}
              </label>
              <Link
                href="/forgot-password"
                className="inline-flex min-h-11 items-center text-xs font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("auth.forgotPassword")}
              </Link>
            </div>
            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <PasswordInput
                  value={field.value}
                  onChange={field.onChange}
                  placeholder={t("auth.passwordPlaceholder")}
                  showLabel={t("auth.showPassword")}
                  hideLabel={t("auth.hidePassword")}
                  autoComplete="current-password"
                />
              )}
            />
            {errors.password && (
              <p role="alert" className="text-coral-text text-xs mt-1.5">
                {errors.password.message}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 bg-true-black hover:bg-brand-solid text-on-ink hover:text-white disabled:opacity-60 disabled:cursor-not-allowed rounded-full px-3 min-h-11 py-2.5 text-sm font-extrabold transition"
          >
            {loading ? <><Spinner /> {t("auth.loggingIn")}</> : t("auth.loginButton")}
          </button>
        </form>
        <div className="flex items-center gap-3 my-5">
          <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
          <span className="text-xs text-ink-2">{t("auth.or")}</span>
          <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
        </div>
        <button
          type="button"
          onClick={handleGoogleLogin}
          className="w-full flex items-center justify-center gap-2 border border-gray-300 dark:border-gray-700 rounded-lg px-3 min-h-11 py-2.5 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            focusable="false"
          >
            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.9c1.7-1.57 2.7-3.87 2.7-6.61z" />
            <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.9v2.33A9 9 0 0 0 9 18z" />
            <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.17.28-1.7V4.97H.9A9 9 0 0 0 0 9c0 1.45.35 2.83.9 3.03l3.05-2.33z" />
            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .9 4.97l3.05 2.33C4.66 5.17 6.65 3.58 9 3.58z" />
          </svg>
          {t("auth.continueGoogle")}
        </button>
        <button
          type="button"
          onClick={handleGithubLogin}
          className="w-full flex items-center justify-center gap-2 border border-gray-300 dark:border-gray-700 rounded-lg px-3 min-h-11 py-2.5 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition mt-3"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            focusable="false"
            fill="currentColor"
          >
            <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.09 3.29 9.4 7.86 10.93.57.1.78-.25.78-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.26-1.28-5.26-5.7 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.64 1.59.24 2.77.12 3.06.74.8 1.18 1.83 1.18 3.09 0 4.43-2.7 5.4-5.28 5.69.42.36.78 1.08.78 2.18 0 1.57-.02 2.84-.02 3.23 0 .3.21.66.79.55A11.5 11.5 0 0 0 23.5 12c0-6.27-5.23-11.5-11.5-11.5Z" />
          </svg>
          {t("auth.continueGithub")}
        </button>
        <p className="text-sm text-ink-2 mt-6 text-center">
          {t("auth.noAccount")}{" "}
          <Link href="/signup" className="text-brand hover:underline">
            {t("auth.createAccount")}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPageWithSuspense() {
  // useSearchParams() needs a Suspense boundary in the app router, since
  // it opts the tree below it out of static rendering.
  return (
    <Suspense fallback={null}>
      <LoginPage />
    </Suspense>
  );
}

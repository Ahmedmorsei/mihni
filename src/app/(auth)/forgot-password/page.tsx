"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    // same redirect target as the dashboard reset flow, supabase sends the user
    // straight to update-password once they click the email link
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/update-password`,
    });
    setLoading(false);
    if (error) setError(error.message);
    else setSent(true);
  };

  return (
    <div className="flex items-center justify-center px-4 py-16 min-h-[80vh]">
      <div className="w-full max-w-sm bg-surface dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-xl shadow-gray-200/50 dark:shadow-black/30 p-8">
        <h1 className="text-2xl font-bold mb-1">نسيت كلمة المرور؟</h1>
        <p className="text-sm text-ink-2 mb-6">
          أدخل بريدك الإلكتروني وسنرسل إليك رابط إعادة التعيين.
        </p>
        {sent ? (
          <p
            role="status"
            className="text-brand text-sm bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-lg px-3 py-3"
          >
            أُرسل رابط إعادة التعيين. تحقق من بريدك الوارد.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1.5">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                placeholder="you@example.com" dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/50 focus:border-brand transition"
                required
              />
            </div>
            {error && (
              <p
                role="alert"
                className="text-coral-text text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex items-center justify-center gap-2 bg-brand-solid hover:bg-brand-solid/90 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-lg px-3 min-h-11 py-2.5 text-sm font-medium transition shadow-sm"
            >
              {loading ? (
                <>
                <Spinner /> جارٍ الإرسال...
                </>
              ) : (
                "إرسال رابط إعادة التعيين"
              )}
            </button>
          </form>
        )}
        <p className="text-sm text-ink-2 mt-6 text-center">
          تذكرت كلمة المرور؟{" "}
          <Link href="/login" className="text-brand hover:underline">
            العودة إلى تسجيل الدخول
          </Link>
        </p>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { validateReviewInput } from "@/lib/market";
import { mapReviewError, submitReview } from "@/lib/reviewSubmit";

// One review per reviewer/reviewee pair: submitting again updates the
// existing review. Hidden on your own profile.
export default function ReviewForm({ revieweeId }: { revieweeId: string }) {
  const router = useRouter();
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setMe(data.user?.id ?? null);
    });
    return () => { active = false; };
  }, []);

  if (me === undefined || me === revieweeId) return null;
  if (me === null) {
    return (
      <Link href="/login" className="inline-block rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold hover:border-brand hover:text-brand dark:border-gray-700">
        سجّل الدخول لكتابة تقييم
      </Link>
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!me) return;
    const validation = validateReviewInput(rating, body);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    setSaved(false);
    try {
      const { error: submitError } = await submitReview(supabase, {
        reviewerId: me,
        revieweeId,
        rating: validation.value.rating,
        body: validation.value.body,
      });
      if (submitError) {
        setError(mapReviewError(submitError));
        return;
      }
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من اتصالك ثم حاول مرة أخرى.");
      return;
    } finally {
      setSubmitting(false);
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-5 rounded-xl bg-gray-50 p-4 dark:bg-night">
      <p className="text-sm font-semibold">قيّم هذا المهني</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="التقييم">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            aria-label={`${value} من 5`}
            onClick={() => setRating(value)}
            className={`text-2xl ${value <= rating ? "text-amber-400" : "text-gray-300 dark:text-gray-600"}`}
          >
            ★
          </button>
        ))}
      </div>
      <label className="mt-3 grid gap-1.5 text-sm font-medium">
        تعليقك (اختياري)
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={2}
          placeholder="كيف كانت تجربتك في العمل معه؟"
          className="w-full rounded-xl border border-gray-300 bg-surface p-3 leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:bg-night-raised"
        />
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-coral-text">{error}</p>}
      {saved && <p role="status" className="mt-2 text-sm font-medium text-emerald-600">تم حفظ تقييمك.</p>}
      <button type="submit" disabled={submitting} className="mt-3 rounded-lg bg-brand-solid px-4 py-2 text-sm font-semibold text-white hover:bg-brand-solid/90 disabled:opacity-60">
        {submitting ? "جارٍ الحفظ…" : "احفظ التقييم"}
      </button>
    </form>
  );
}

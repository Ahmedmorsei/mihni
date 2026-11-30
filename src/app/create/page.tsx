"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { MAX_POST_LENGTH, validatePostBody } from "@/lib/posts";

export default function CreatePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login?redirectTo=%2Fcreate");
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      setUsername(data?.username ?? null);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const validation = validatePostBody(body);
    if (!validation.ok) {
      setError(validation.error === "empty" ? "اكتب شيئاً أولاً." : `المنشور أطول من ${MAX_POST_LENGTH} حرف.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login?redirectTo=%2Fcreate");
      return;
    }
    const { error: insertError } = await supabase
      .from("posts")
      .insert({ author_id: user.id, body: validation.value });
    if (insertError) {
      setSubmitting(false);
      setError("النشر غير متاح حالياً. حاول مرة أخرى لاحقاً.");
      return;
    }
    router.push(`/pro/${encodeURIComponent(username ?? "")}`);
  }

  if (loading) return <div className="flex min-h-80 items-center justify-center"><Spinner className="h-6 w-6 text-primary" /></div>;

  return (
    <div dir="rtl" className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-sm font-semibold text-primary">إنشاء</p>
      <h1 className="mt-2 text-3xl font-bold">شارك منشوراً مهنياً</h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <span className="rounded-xl border-2 border-primary bg-primary/5 p-4 font-semibold">منشور مهني<span className="mt-1 block text-sm font-normal text-gray-500">شارك خبرة أو عملاً أنجزته</span></span>
        <Link href="/create/job" className="rounded-xl border border-gray-200 p-4 font-semibold transition hover:border-primary dark:border-gray-800">فرصة عمل<span className="mt-1 block text-sm font-normal text-gray-500">انشر فرصة وابحث عن محترف</span></Link>
        <Link href="/create/service" className="rounded-xl border border-gray-200 p-4 font-semibold transition hover:border-primary dark:border-gray-800">خدمة<span className="mt-1 block text-sm font-normal text-gray-500">اعرض خدمة تقدمها</span></Link>
        <Link href="/create/request" className="rounded-xl border border-gray-200 p-4 font-semibold transition hover:border-primary dark:border-gray-800">طلب عمل<span className="mt-1 block text-sm font-normal text-gray-500">اطلب خدمة تحتاجها</span></Link>
      </div>
      {username ? (
        <form onSubmit={submit} className="mt-8">
          <label htmlFor="post-body" className="text-sm font-semibold">نص المنشور</label>
          <textarea
            id="post-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            maxLength={MAX_POST_LENGTH + 50}
            placeholder="شارك خبرة، مشروعاً أنجزته، أو شيئاً تعلمته في مجالك…"
            className="mt-2 w-full rounded-xl border border-gray-300 bg-white p-4 leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700 dark:bg-night-raised"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span aria-live="polite" className="text-sm text-gray-500">{body.trim().length} / {MAX_POST_LENGTH}</span>
            <button type="submit" disabled={submitting} className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60">
              {submitting ? "جارٍ النشر…" : "انشر"}
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-coral">{error}</p>}
        </form>
      ) : (
        <div className="mt-8 rounded-xl border border-gray-200 p-6 dark:border-gray-800">
          <p className="leading-7 text-gray-600 dark:text-gray-300">لتنشر على مِهني، أكمل ملفك المهني واختر اسم مستخدم أولاً حتى يظهر منشورك على ملفك العام.</p>
          <Link href="/profile" className="mt-4 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/90">أكمل ملفي المهني</Link>
        </div>
      )}
    </div>
  );
}

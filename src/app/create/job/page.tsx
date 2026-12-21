"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { jobTypeLabels, jobTypes, validateJobInput, workModeLabels, workModes } from "@/lib/jobs";

const inputClasses = "w-full rounded-[12px] border border-line bg-canvas px-4 py-3 text-ink outline-none transition focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

export default function CreateJobPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [published, setPublished] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [jobType, setJobType] = useState("");
  const [workMode, setWorkMode] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login?redirectTo=%2Fcreate%2Fjob");
        return;
      }
      const { data } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
      if (!active) return;
      setPublished(Boolean(data?.username));
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const validation = validateJobInput({ title, description, jobType, workMode, location });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login?redirectTo=%2Fcreate%2Fjob");
      return;
    }
    const { data, error: insertError } = await supabase
      .from("jobs")
      .insert({ poster_id: user.id, ...validation.value })
      .select("id")
      .single();
    if (insertError || !data) {
      setSubmitting(false);
      setError("نشر الفرص غير متاح حالياً. حاول مرة أخرى لاحقاً.");
      return;
    }
    router.push(`/opportunities/${data.id}`);
  }

  if (loading) return <div className="flex min-h-80 items-center justify-center"><Spinner className="h-6 w-6 text-brand" /></div>;

  return (
    <div dir="rtl" className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8">
      <p className="text-sm font-semibold text-brand">إنشاء فرصة</p>
      <h1 className="mt-2 text-[28px] font-extrabold leading-[1.35] text-ink">انشر فرصة عمل</h1>
      {published ? (
        <form onSubmit={submit} className="mt-8 grid gap-5">
          <label className="grid gap-1.5 text-sm font-semibold">
            عنوان الفرصة
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: مصمم واجهات لمشروع تطبيق" className={inputClasses} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            وصف الفرصة
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} placeholder="اشرح طبيعة العمل والمهارات المطلوبة والمدة المتوقعة…" className={inputClasses} />
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold">
              نوع الفرصة
              <select value={jobType} onChange={(e) => setJobType(e.target.value)} className={inputClasses}>
                <option value="">اختر النوع</option>
                {jobTypes.map((type) => <option key={type} value={type}>{jobTypeLabels[type]}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              نمط العمل
              <select value={workMode} onChange={(e) => setWorkMode(e.target.value)} className={inputClasses}>
                <option value="">اختر النمط</option>
                {workModes.map((mode) => <option key={mode} value={mode}>{workModeLabels[mode]}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">
            الموقع {workMode === "remote" ? "(اختياري)" : ""}
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="القاهرة" className={inputClasses} />
          </label>
          {error && <p role="alert" className="text-sm font-medium text-coral-text">{error}</p>}
          <button type="submit" disabled={submitting} className="justify-self-start rounded-[10px] bg-brand-solid px-5 min-h-11 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90 disabled:opacity-60">
            {submitting ? "جارٍ النشر…" : "انشر الفرصة"}
          </button>
        </form>
      ) : (
        <div className="mt-8 rounded-[14px] border border-line p-6">
          <p className="leading-7 text-ink-2">لنشر فرصة على مِهني، أكمل ملفك المهني واختر اسم مستخدم أولاً حتى ترتبط الفرصة بملفك العام.</p>
          <Link href="/profile" className="mt-4 inline-block rounded-[10px] bg-brand-solid px-5 min-h-11 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90">أكمل ملفي المهني</Link>
        </div>
      )}
    </div>
  );
}

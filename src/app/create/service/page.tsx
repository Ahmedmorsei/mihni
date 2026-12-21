"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { categoryLabels, listingCategories, validateListingInput } from "@/lib/market";

const inputClasses = "w-full rounded-[12px] border border-line bg-canvas px-4 py-3 text-ink outline-none transition focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

export default function CreateServicePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [published, setPublished] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [extra, setExtra] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login?redirectTo=%2Fcreate%2Fservice");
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
    const validation = validateListingInput({ title, description, category, extra });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login?redirectTo=%2Fcreate%2Fservice");
      return;
    }
    const { data, error: insertError } = await supabase
      .from("services")
      .insert({ provider_id: user.id, title: validation.value.title, description: validation.value.description, category: validation.value.category, price_note: validation.value.extra })
      .select("id")
      .single();
    if (insertError || !data) {
      setSubmitting(false);
      setError("النشر غير متاح حالياً. حاول مرة أخرى لاحقاً.");
      return;
    }
    router.push(`/services/${data.id}`);
  }

  if (loading) return <div className="flex min-h-80 items-center justify-center"><Spinner className="h-6 w-6 text-brand" /></div>;

  return (
    <div dir="rtl" className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8">
      <p className="text-sm font-semibold text-brand">إنشاء خدمة</p>
      <h1 className="mt-2 text-[28px] font-extrabold leading-[1.35] text-ink">اعرض خدمتك</h1>
      {published ? (
        <form onSubmit={submit} className="mt-8 grid gap-5">
          <label className="grid gap-1.5 text-sm font-semibold">
            العنوان
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: تصميم شعارات وهوية بصرية" className={inputClasses} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            الوصف
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} placeholder="اشرح التفاصيل بوضوح…" className={inputClasses} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            التصنيف
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClasses}>
              <option value="">اختر التصنيف</option>
              {listingCategories.map((c) => <option key={c} value={c}>{categoryLabels[c]}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            ملاحظة السعر (اختياري)
            <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="مثال: ابتداءً من 500 جنيه" className={inputClasses} />
          </label>
          {error && <p role="alert" className="text-sm font-medium text-coral-text">{error}</p>}
          <button type="submit" disabled={submitting} className="justify-self-start rounded-[10px] bg-brand-solid px-5 min-h-11 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90 disabled:opacity-60">
            {submitting ? "جارٍ النشر…" : "انشر الخدمة"}
          </button>
        </form>
      ) : (
        <div className="mt-8 rounded-[14px] border border-line p-6">
          <p className="leading-7 text-ink-2">للنشر على مِهني، أكمل ملفك المهني واختر اسم مستخدم أولاً حتى يرتبط النشر بملفك العام.</p>
          <Link href="/profile" className="mt-4 inline-block rounded-[10px] bg-brand-solid px-5 min-h-11 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90">أكمل ملفي المهني</Link>
        </div>
      )}
    </div>
  );
}

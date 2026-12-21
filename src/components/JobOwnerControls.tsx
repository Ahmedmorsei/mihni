"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

// Poster-only controls; RLS enforces the same ownership rule server-side.
export default function JobOwnerControls({ jobId, posterId, status }: { jobId: string; posterId: string; status: "open" | "closed" }) {
  const router = useRouter();
  const [isPoster, setIsPoster] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setIsPoster(data.user?.id === posterId);
    });
    return () => { active = false; };
  }, [posterId]);

  if (!isPoster) return null;

  async function toggleStatus() {
    setBusy(true);
    const { error } = await supabase.from("jobs").update({ status: status === "open" ? "closed" : "open" }).eq("id", jobId);
    setBusy(false);
    if (!error) router.refresh();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from("jobs").delete().eq("id", jobId);
    setBusy(false);
    if (!error) router.push("/opportunities");
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-gray-200 pt-5 dark:border-gray-800">
      <button type="button" onClick={toggleStatus} disabled={busy} className="min-h-11 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">
        {status === "open" ? "إغلاق الفرصة" : "إعادة فتح الفرصة"}
      </button>
      {confirmingDelete ? (
        <>
          <button type="button" onClick={remove} disabled={busy} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-coral-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">تأكيد الحذف</button>
          <button type="button" onClick={() => setConfirmingDelete(false)} className="text-sm text-ink-2 hover:underline">إلغاء</button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirmingDelete(true)} className="inline-flex min-h-11 items-center px-2 text-sm text-ink-2 hover:text-coral-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">حذف الفرصة</button>
      )}
    </div>
  );
}

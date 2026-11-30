"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import {
  REPORT_REASONS,
  reportReasonLabels,
  validateReportInput,
  type ReportTargetType,
} from "@/lib/safety";

// Report a profile, post, job, service, or request. Reports are
// stored for manual review; nothing is auto-hidden in v1.
export default function ReportButton({
  targetType,
  targetId,
}: {
  targetType: ReportTargetType;
  targetId: string;
}) {
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setMe(data.user?.id ?? null);
    });
    return () => { active = false; };
  }, []);

  if (me === undefined || me === null) return null;
  if (done) return <p className="text-sm text-gray-500">تم إرسال البلاغ. شكراً لك.</p>;

  async function submit() {
    if (!me) return;
    const problem = validateReportInput({ targetType, reason, details });
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insertError } = await supabase.from("reports").insert({
      reporter_id: me,
      target_type: targetType,
      target_id: targetId,
      reason,
      details: details.trim() || null,
    });
    setBusy(false);
    if (insertError) {
      setError("تعذر إرسال البلاغ حالياً.");
      return;
    }
    setDone(true);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-gray-500 hover:text-coral">
        إبلاغ
      </button>
    );
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <label className="block text-sm font-semibold">
        سبب البلاغ
        <select value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-night">
          {REPORT_REASONS.map((value) => (
            <option key={value} value={value}>{reportReasonLabels[value]}</option>
          ))}
        </select>
      </label>
      <label className="mt-3 block text-sm font-semibold">
        تفاصيل (اختياري)
        <textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={3} maxLength={500} className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-night" />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-coral">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className="rounded-lg bg-coral px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "جارٍ الإرسال…" : "إرسال البلاغ"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold dark:border-gray-700">
          إلغاء
        </button>
      </div>
    </div>
  );
}

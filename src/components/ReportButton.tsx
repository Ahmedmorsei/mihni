"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import {
  REPORT_REASONS,
  reportReasonLabels,
  validateReportInput,
  type ReportReason,
  type ReportTargetType,
} from "@/lib/safety";

export type ReportButtonLabels = {
  report: string;
  reason: string;
  details: string;
  send: string;
  sending: string;
  cancel: string;
  done: string;
  error: string;
  reasons: Record<ReportReason, string>;
};

const defaultLabels: ReportButtonLabels = {
  report: "إبلاغ",
  reason: "سبب البلاغ",
  details: "تفاصيل (اختياري)",
  send: "إرسال البلاغ",
  sending: "جارٍ الإرسال…",
  cancel: "إلغاء",
  done: "تم إرسال البلاغ. شكراً لك.",
  error: "تعذر إرسال البلاغ حالياً.",
  reasons: reportReasonLabels,
};

// Report any published target in REPORT_TARGET_TYPES. Reports are
// stored for manual review; nothing is auto-hidden in v1. Pass
// ownerId wherever the owner is known: the button hides itself for
// the owner (the database rejects self-reports anyway, so showing it
// would only offer an action that must fail).
export default function ReportButton({
  targetType,
  targetId,
  ownerId,
  labels = defaultLabels,
}: {
  targetType: ReportTargetType;
  targetId: string;
  ownerId?: string | null;
  labels?: ReportButtonLabels;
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
    return () => {
      active = false;
    };
  }, []);

  if (me === undefined || me === null) return null;
  if (ownerId && me === ownerId) return null;
  if (done) return <p className="text-sm text-ink-2">{labels.done}</p>;

  async function submit() {
    if (!me || (ownerId && me === ownerId)) return;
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
      setError(labels.error);
      return;
    }
    setDone(true);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm font-semibold text-ink-2 hover:text-coral-text"
      >
        {labels.report}
      </button>
    );
  }

  return (
    <div className="w-full max-w-md rounded-[14px] border border-line p-4 ">
      <label className="block text-sm font-semibold">
        {labels.reason}
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-1.5 w-full rounded-[10px] border border-line px-3 py-2.5 text-sm "
        >
          {REPORT_REASONS.map((value) => (
            <option key={value} value={value}>
              {labels.reasons[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-3 block text-sm font-semibold">
        {labels.details}
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          rows={3}
          maxLength={500}
          className="mt-1.5 w-full rounded-[10px] border border-line px-3 py-2.5 text-sm "
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-coral-text">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="rounded-[10px] bg-danger-solid px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? labels.sending : labels.send}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-[10px] border border-line px-4 py-2 text-sm font-semibold "
        >
          {labels.cancel}
        </button>
      </div>
    </div>
  );
}

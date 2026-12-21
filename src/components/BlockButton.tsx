"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

// Block/unblock toggle for a published profile. Hidden for signed-out
// visitors and on your own profile. Blocking stops messages and
// reviews in both directions (enforced by RLS).
export type BlockButtonLabels = {
  block: string;
  unblock: string;
  busy: string;
  blockedNote: string;
  error: string;
};

const defaultLabels: BlockButtonLabels = {
  block: "حظر",
  unblock: "إلغاء الحظر",
  busy: "جارٍ التنفيذ…",
  blockedNote: "هذا المهني محظور: لا رسائل ولا تقييمات بينكما.",
  error: "تعذر تنفيذ الإجراء حالياً.",
};

export default function BlockButton({
  otherUserId,
  labels = defaultLabels,
  onChange,
}: {
  otherUserId: string;
  labels?: BlockButtonLabels;
  onChange?: (blocked: boolean) => void;
}) {
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [blocked, setBlocked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      const id = data.user?.id ?? null;
      setMe(id);
      if (!id || id === otherUserId) return;
      const { data: row } = await supabase
        .from("blocks")
        .select("blocked_id")
        .eq("blocker_id", id)
        .eq("blocked_id", otherUserId)
        .maybeSingle();
      if (active) setBlocked(Boolean(row));
    });
    return () => { active = false; };
  }, [otherUserId]);

  if (me === undefined || me === null || me === otherUserId || blocked === null) return null;

  async function toggle() {
    if (!me) return;
    setBusy(true);
    setError(null);
    const { error: writeError } = blocked
      ? await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", otherUserId)
      : await supabase.from("blocks").insert({ blocker_id: me, blocked_id: otherUserId });
    setBusy(false);
    if (writeError) {
      setError(labels.error);
      return;
    }
    setBlocked(!blocked);
    onChange?.(!blocked);
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={toggle} disabled={busy} className="min-h-11 rounded-full border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:border-coral-text hover:text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">
        {busy ? labels.busy : blocked ? labels.unblock : labels.block}
      </button>
      {blocked && <span className="text-xs text-ink-2">{labels.blockedNote}</span>}
      {error && <span role="alert" className="text-sm text-coral-text">{error}</span>}
    </span>
  );
}

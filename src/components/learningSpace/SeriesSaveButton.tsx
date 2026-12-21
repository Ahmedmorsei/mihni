"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { isMissingTableError } from "@/lib/learningSpace";

/**
 * Save/unsave one series. The saved state is owned by the parent, which
 * loads every save in ONE batch query (series_saves for the user) and
 * passes `saved` down -- this button never fetches per card, it only
 * writes the toggle. `saved === null` means the batch state is unknown
 * (still loading or failed): the button stays disabled rather than
 * guessing, so it can never claim a series is unsaved when it is not.
 * `unavailable` means the learning-space migration has not landed on
 * this environment yet; the button says so instead of failing silently.
 * Guests get a sign-in link, never a dead button.
 */
export default function SeriesSaveButton({
  seriesId,
  userId,
  saved,
  unavailable = false,
  onChange,
  onUnavailable,
  loginRedirect = "/learn",
  showUnavailableNote = true,
}: {
  seriesId: string;
  /** undefined = session resolving, null = guest. */
  userId: string | null | undefined;
  saved: boolean | null;
  unavailable?: boolean;
  onChange?: (saved: boolean) => void;
  onUnavailable?: () => void;
  loginRedirect?: string;
  /** Lists show the unavailable notice once; cards suppress their copy. */
  showUnavailableNote?: boolean;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [locallyUnavailable, setLocallyUnavailable] = useState(false);
  const isUnavailable = unavailable || locallyUnavailable;

  const baseClass =
    "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-60";
  const icon = (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill={saved ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z" />
    </svg>
  );

  if (userId === null) {
    return (
      <Link
        href={`/login?redirectTo=${encodeURIComponent(loginRedirect)}`}
        className={`${baseClass} bg-surface text-ink ring-1 ring-line transition hover:text-brand`}
      >
        {icon}
        {t("learningSpace.saveSeries")}
      </Link>
    );
  }

  const toggle = async () => {
    if (!userId || saved === null || busy || isUnavailable) return;
    setBusy(true);
    setFailed(false);
    const { error } = saved
      ? await supabase
          .from("series_saves")
          .delete()
          .eq("user_id", userId)
          .eq("series_id", seriesId)
      : await supabase
          .from("series_saves")
          .insert({ user_id: userId, series_id: seriesId });
    setBusy(false);
    if (!error) {
      onChange?.(!saved);
      return;
    }
    if (isMissingTableError(error)) {
      setLocallyUnavailable(true);
      onUnavailable?.();
      return;
    }
    // Already saved (another tab/device won the race): the desired end
    // state holds, so reflect it instead of reporting a failure.
    if (!saved && error.code === "23505") {
      onChange?.(true);
      return;
    }
    console.error("series save toggle failed", error.code);
    setFailed(true);
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        aria-pressed={saved ?? undefined}
        aria-busy={busy || saved === null}
        disabled={busy || saved === null || isUnavailable || !userId}
        title={isUnavailable ? t("learningSpace.unavailable") : undefined}
        onClick={() => void toggle()}
        className={`${baseClass} ${
          saved
            ? "bg-ink text-on-ink"
            : "bg-surface text-ink ring-1 ring-line transition hover:text-brand"
        }`}
      >
        {icon}
        {saved ? t("learningSpace.savedSeries") : t("learningSpace.saveSeries")}
      </button>
      {isUnavailable && showUnavailableNote && (
        <span role="status" className="text-xs font-bold text-ink-2">
          {t("learningSpace.unavailable")}
        </span>
      )}
      {failed && (
        <span role="alert" className="text-xs font-bold text-coral-text">
          {t("learn.saveError")}
        </span>
      )}
    </span>
  );
}

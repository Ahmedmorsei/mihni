"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import SeriesForm from "@/components/learning/SeriesForm";
import { dangerButtonClasses, secondaryButtonClasses } from "@/components/learning/formStyles";
import {
  learningWriteErrorKey,
  seriesWritePayload,
  SERIES_SELECT,
  type SeriesInput,
  type SeriesRow,
} from "@/lib/learning";

type AuthState = "loading" | "guest" | "incomplete" | "ready";

/**
 * The signed-in author's own series (drafts included -- RLS returns them
 * only to their author) plus the create form. Publishing requires a
 * published profile (username), matching the insert policy; guests and
 * incomplete profiles get an honest next step instead of a dead form.
 * Middleware also guards /learn/manage, this is defence in depth.
 */
export default function ManageSeriesPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [userId, setUserId] = useState<string | null>(null);
  const [series, setSeries] = useState<SeriesRow[]>([]);
  const [lessonCounts, setLessonCounts] = useState<Map<string, number>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (uid: string) => {
    const { data, error: loadError } = await supabase
      .from("content_series")
      .select(SERIES_SELECT)
      .eq("author_id", uid)
      .order("created_at", { ascending: false });
    if (loadError || !data) {
      console.error("my series load failed", loadError?.code);
      setError(t("learn.loadError"));
      return;
    }
    const rows = data as SeriesRow[];
    setSeries(rows);
    // Count real lesson rows; lessons_count is database-maintained and
    // is never trusted or written by the client.
    const counts = new Map<string, number>();
    if (rows.length > 0) {
      const { data: lessons, error: lessonsError } = await supabase
        .from("lessons")
        .select("series_id")
        .eq("author_id", uid)
        .in("series_id", rows.map((r) => r.id));
      if (lessonsError) {
        console.error("my lessons load failed", lessonsError.code);
        setError(t("learn.loadError"));
        return;
      }
      for (const lesson of lessons ?? []) {
        counts.set(lesson.series_id, (counts.get(lesson.series_id) ?? 0) + 1);
      }
    }
    setLessonCounts(counts);
  }, [t]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        setAuthState("guest");
        return;
      }
      setUserId(user.id);
      const { data: profile } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      if (!profile?.username) {
        setAuthState("incomplete");
        return;
      }
      setAuthState("ready");
      await load(user.id);
    })();
    return () => {
      active = false;
    };
  }, [load]);

  async function createSeries(input: SeriesInput) {
    if (!userId) return;
    setBusy(true);
    setError(null);
    const { data, error: insertError } = await supabase
      .from("content_series")
      .insert({ author_id: userId, ...seriesWritePayload(input) })
      .select("id")
      .single();
    setBusy(false);
    if (insertError || !data) {
      console.error("series create failed", insertError?.code);
      setError(t(learningWriteErrorKey(insertError?.code)));
      return;
    }
    router.push(`/learn/manage/${data.id}`);
  }

  async function deleteSeries(row: SeriesRow) {
    if (!window.confirm(t("learn.deleteSeriesConfirm"))) return;
    setBusy(true);
    setError(null);
    const { error: deleteError } = await supabase
      .from("content_series")
      .delete()
      .eq("id", row.id)
      .eq("author_id", userId);
    setBusy(false);
    if (deleteError) {
      console.error("series delete failed", deleteError.code);
      setError(t(learningWriteErrorKey(deleteError.code)));
      return;
    }
    setSeries((rows) => rows.filter((r) => r.id !== row.id));
  }

  const statusLabel = (row: SeriesRow) =>
    row.status === "published"
      ? t("learn.statusPublished")
      : row.status === "removed"
        ? t("learn.statusRemoved")
        : t("learn.statusDraft");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-[28px] font-extrabold leading-[1.35] text-ink">{t("learn.manageTitle")}</h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">
        {t("learn.manageSubtitle")}
      </p>

      {authState === "loading" && (
        <p className="mt-8 text-sm" role="status">{t("learn.loading")}</p>
      )}
      {authState === "guest" && (
        <EmptyState
          title={t("learn.guestManage")}
          ctaHref="/login?redirectTo=%2Flearn%2Fmanage"
          ctaLabel={t("learn.signIn")}
        />
      )}
      {authState === "incomplete" && (
        <EmptyState
          title={t("learn.incompleteManage")}
          ctaHref="/profile"
          ctaLabel={t("learn.completeProfile")}
        />
      )}

      {authState === "ready" && (
        <>
          {error && (
            <p role="alert" className="mt-6 rounded-[18px] bg-coral-soft px-4 py-3 text-sm font-bold text-coral-text">
              {error}
            </p>
          )}
          <section aria-label={t("learn.createSeries")} className="mt-8 rounded-panel bg-surface p-5 text-ink shadow-card ring-1 ring-line sm:p-6">
            <h2 className="mb-4 text-xl font-extrabold">{t("learn.createSeries")}</h2>
            <SeriesForm busy={busy} onSubmit={createSeries} />
          </section>

          <h2 className="mt-10 text-xl font-extrabold">{t("learn.mySeries")}</h2>
          {series.length === 0 ? (
            <EmptyState title={t("learn.noMySeries")} />
          ) : (
            <ul className="mt-4 grid gap-4">
              {series.map((row) => (
                <li key={row.id} className="rounded-[18px] bg-surface p-5 shadow-card ring-1 ring-line">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-lg font-extrabold leading-8">{row.title}</h3>
                    <span className="rounded-full bg-lavender-soft px-3 py-1 text-xs font-extrabold text-lavender-text">
                      {statusLabel(row)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-ink-2">
                    {row.category} · {lessonCounts.get(row.id) ?? 0} {t("learn.lessonsCount")}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={`/learn/manage/${row.id}`} className={secondaryButtonClasses}>
                      {t("learn.editSeries")}
                    </Link>
                    {row.status === "published" && (
                      <Link href={`/learn/${row.id}`} className={secondaryButtonClasses}>
                        {t("learn.viewPublic")}
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void deleteSeries(row)}
                      className={dangerButtonClasses}
                    >
                      {t("learn.deleteSeries")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}

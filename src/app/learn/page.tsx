"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import { SERIES_SELECT, type SeriesRow } from "@/lib/learning";

type SeriesCard = SeriesRow & { lessonCount: number };

/**
 * Published learning series from real rows only. RLS decides visibility;
 * this page additionally filters status='published' so drafts never render
 * even for their owner here. Lesson counts are counted from real lesson
 * rows, and an empty/error state is shown honestly instead of fake cards.
 */
export default function LearnPage() {
  const { t } = useLanguage();
  const [series, setSeries] = useState<SeriesCard[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: seriesError } = await supabase
        .from("content_series")
        .select(SERIES_SELECT)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      if (seriesError || !data) {
        console.error("learn series load failed", seriesError?.code);
        setError(true);
        return;
      }
      const rows = data as SeriesRow[];
      const counts = new Map<string, number>();
      if (rows.length > 0) {
        const { data: lessons, error: lessonsError } = await supabase
          .from("lessons")
          .select("series_id")
          .eq("status", "published")
          .in(
            "series_id",
            rows.map((r) => r.id),
          );
        if (cancelled) return;
        if (lessonsError) {
          console.error("learn lessons load failed", lessonsError.code);
          setError(true);
          return;
        }
        for (const lesson of lessons ?? []) {
          counts.set(lesson.series_id, (counts.get(lesson.series_id) ?? 0) + 1);
        }
      }
      setSeries(
        rows.map((r) => ({ ...r, lessonCount: counts.get(r.id) ?? 0 })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <div>
        <span className="mihni-chip mihni-chip-lavender">
          {t("learn.growBadge")}
        </span>
        <h1 className="mt-3 text-[28px] font-extrabold leading-[1.35] text-ink">
          {t("learn.title")}
        </h1>
        <p className="mt-2 text-sm leading-7 text-ink-2">
          {t("learn.subtitle")}
        </p>
        <Link
          href="/learn/manage"
          className="mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {t("learn.manageCta")}
        </Link>

        {error ? (
          <>
            <EmptyState tone="error" title={t("learn.loadError")} />
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => {
                  setError(false);
                  setSeries(null);
                  setAttempt((value) => value + 1);
                }}
                className="inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("learn.retry")}
              </button>
            </div>
          </>
        ) : series === null ? (
          <p className="mt-8 text-sm text-ink-2" role="status">
            {t("learn.loading")}
          </p>
        ) : series.length === 0 ? (
          <EmptyState
            title={t("learn.emptyTitle")}
            description={t("learn.emptyText")}
          />
        ) : (
          <ul className="mt-7 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3">
            {series.map((item, index) => (
              <li key={item.id}>
                <Link
                  href={`/learn/${item.id}`}
                  style={{ animationDelay: `${Math.min(index, 7) * 60}ms` }}
                  className="mihni-card mihni-rise flex h-full flex-col rounded-[18px] bg-surface p-5 text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {item.cover_url?.startsWith("https://") && (
                    // eslint-disable-next-line @next/next/no-img-element -- author-supplied https cover; next/image has no remote patterns configured
                    <img
                      src={item.cover_url}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="mb-4 aspect-video w-full rounded-[14px] object-cover"
                    />
                  )}
                  <span
                    dir="auto"
                    className="block text-[17px] font-extrabold leading-7 text-ink"
                  >
                    {item.title}
                  </span>
                  {item.description && (
                    <span
                      dir="auto"
                      className="mt-1 line-clamp-3 block text-[13px] leading-7 text-ink-2"
                    >
                      {item.description}
                    </span>
                  )}
                  <span className="mihni-chip mihni-chip-lavender mt-4 self-start">
                    {item.lessonCount} {t("learn.lessonsCount")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

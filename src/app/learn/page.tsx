"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import { SERIES_SELECT, type SeriesRow } from "@/lib/learning";

type SeriesCard = SeriesRow & { lessonCount: number };

// Pastel rotation from the owner reference; colour is decoration only and
// never encodes status or quality.
const CARD_TONES = [
  "bg-ref-cream",
  "bg-ref-lavender",
  "bg-ref-mint",
  "bg-ref-sky",
] as const;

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
          .in("series_id", rows.map((r) => r.id));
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
      setSeries(rows.map((r) => ({ ...r, lessonCount: counts.get(r.id) ?? 0 })));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-6 sm:px-6 sm:py-10">
      <div className="rounded-[2.5rem] bg-white p-5 shadow-sm dark:bg-night-raised sm:p-8">
      <span className="inline-flex rounded-full bg-ref-mint px-4 py-1.5 text-xs font-extrabold text-black">{t("learn.growBadge")}</span>
      <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">{t("learn.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
        {t("learn.subtitle")}
      </p>
      <Link
        href="/learn/manage"
        className="mt-5 inline-flex min-h-[44px] items-center rounded-full bg-black px-6 py-2.5 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
      >
        {t("learn.manageCta")}
      </Link>

      {error ? (
        <EmptyState title={t("learn.loadError")} />
      ) : series === null ? (
        <p className="mt-8 text-sm text-gray-600 dark:text-gray-300" role="status">
          {t("learn.loading")}
        </p>
      ) : series.length === 0 ? (
        <EmptyState title={t("learn.emptyTitle")} description={t("learn.emptyText")} />
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {series.map((item, index) => (
            <li key={item.id}>
              <Link
                href={`/learn/${item.id}`}
                className={`block min-h-[44px] mihni-rise h-full rounded-[2rem] p-6 text-black shadow-sm transition hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${CARD_TONES[index % CARD_TONES.length]}`}
              >
                {item.cover_url?.startsWith("https://") && (
                  // eslint-disable-next-line @next/next/no-img-element -- author-supplied https cover; next/image has no remote patterns configured
                  <img src={item.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="mb-3 aspect-video w-full rounded-2xl object-cover" />
                )}
                <span className="text-lg font-bold leading-8">{item.title}</span>
                {item.description && (
                  <span className="mt-1 line-clamp-3 block text-sm leading-6 text-gray-700">
                    {item.description}
                  </span>
                )}
                <span className="mt-3 block text-sm font-semibold">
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

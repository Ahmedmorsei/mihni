"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import LessonEmbed from "@/components/LessonEmbed";
import { sortLessons, type LessonRow, type SeriesRow } from "@/lib/learning";

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "not_found" }
  | { kind: "ready"; series: SeriesRow; lessons: LessonRow[] };

/**
 * One published series with its published lessons in order. Visibility is
 * enforced by RLS; the explicit status filters keep drafts out of this
 * public surface even when the owner is signed in. No view/completion
 * counters are displayed -- none exist.
 */
export default function SeriesPage({ params }: { params: { seriesId: string } }) {
  const { t } = useLanguage();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: seriesData, error: seriesError } = await supabase
        .from("content_series")
        .select("id, author_id, title, description, cover_url, category, status, lessons_count, created_at, updated_at")
        .eq("id", params.seriesId)
        .eq("status", "published")
        .maybeSingle();
      if (cancelled) return;
      if (seriesError) {
        console.error("learn series load failed", seriesError.code);
        setState({ kind: "error" });
        return;
      }
      if (!seriesData) {
        setState({ kind: "not_found" });
        return;
      }
      const { data: lessonData, error: lessonError } = await supabase
        .from("lessons")
        .select(
          "id, series_id, author_id, post_id, title, summary, body, media_url, sort_order, status, created_at, updated_at"
        )
        .eq("series_id", params.seriesId)
        .eq("status", "published")
        .order("sort_order", { ascending: true });
      if (cancelled) return;
      if (lessonError || !lessonData) {
        console.error("learn lessons load failed", lessonError?.code);
        setState({ kind: "error" });
        return;
      }
      setState({
        kind: "ready",
        series: seriesData as SeriesRow,
        lessons: sortLessons(lessonData as LessonRow[]),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [params.seriesId]);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <Link
        href="/learn"
        className="inline-flex min-h-[44px] items-center rounded-full bg-black px-4 py-2 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
      >
        {t("learn.backToSeries")}
      </Link>

      {state.kind === "loading" && (
        <p className="mt-8 text-sm text-gray-600 dark:text-gray-300" role="status">
          {t("learn.loading")}
        </p>
      )}
      {state.kind === "error" && <EmptyState title={t("learn.loadError")} />}
      {state.kind === "not_found" && (
        <EmptyState title={t("learn.seriesNotFound")} />
      )}
      {state.kind === "ready" && (
        <>
          <h1 className="mt-6 text-3xl font-bold leading-tight">
            {state.series.title}
          </h1>
          {state.series.description && (
            <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
              {state.series.description}
            </p>
          )}
          {state.lessons.length === 0 ? (
            <EmptyState title={t("learn.noLessons")} />
          ) : (
            <ol className="mt-8 space-y-8">
              {state.lessons.map((lesson) => (
                <li key={lesson.id}>
                  <h2 className="mb-1 text-xl font-bold leading-8">
                    {t("learn.lesson")} {lesson.sort_order}: {lesson.title}
                  </h2>
                  {lesson.summary && (
                    <p className="mb-3 text-sm leading-7 text-gray-600 dark:text-gray-300">
                      {lesson.summary}
                    </p>
                  )}
                  {lesson.body && <p className="mb-3 whitespace-pre-line text-sm leading-7 text-gray-700 dark:text-gray-200">{lesson.body}</p>}
                  {lesson.media_url && <LessonEmbed lesson={lesson} />}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </main>
  );
}

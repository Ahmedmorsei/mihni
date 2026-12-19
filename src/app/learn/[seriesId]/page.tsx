"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import LessonEmbed from "@/components/LessonEmbed";
import LessonProgressControls from "@/components/learning/LessonProgressControls";
import QuizPollSection from "@/components/QuizPoll";
import {
  LESSON_SELECT,
  PROGRESS_SELECT,
  SERIES_SELECT,
  completionPercent,
  nextLesson,
  progressPatch,
  sortLessons,
  type LessonProgressRow,
  type LessonRow,
  type ProgressAction,
  type SeriesRow,
} from "@/lib/learning";

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "not_found" }
  | {
      kind: "ready";
      series: SeriesRow;
      lessons: LessonRow[];
      userId: string | null;
      progress: Map<string, LessonProgressRow>;
    };

/**
 * One published series with its published lessons in order. Visibility is
 * enforced by RLS; the explicit status filters keep drafts out of this
 * public surface even when the owner is signed in.
 *
 * Signed-in learners also see their OWN private progress (start / save
 * percent + resume position / complete / reset). Progress rows are only
 * ever queried with user_id = the learner, and RLS enforces the same;
 * the author and other learners never see them. Completion is a
 * self-reported viewing state, not a skill or certificate.
 */
export default function SeriesPage({ params }: { params: { seriesId: string } }) {
  const { t } = useLanguage();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busyLessonId, setBusyLessonId] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: seriesData, error: seriesError } = await supabase
        .from("content_series")
        .select(SERIES_SELECT)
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
        .select(LESSON_SELECT)
        .eq("series_id", params.seriesId)
        .eq("status", "published")
        .order("sort_order", { ascending: true });
      if (cancelled) return;
      if (lessonError || !lessonData) {
        console.error("learn lessons load failed", lessonError?.code);
        setState({ kind: "error" });
        return;
      }
      const lessons = sortLessons(lessonData as LessonRow[]);
      const { data: { user } } = await supabase.auth.getUser();
      const progress = new Map<string, LessonProgressRow>();
      if (user && lessons.length > 0) {
        const { data: progressData, error: progressLoadError } = await supabase
          .from("lesson_progress")
          .select(PROGRESS_SELECT)
          .eq("user_id", user.id)
          .in("lesson_id", lessons.map((l) => l.id));
        if (cancelled) return;
        if (progressLoadError) {
          console.error("lesson progress load failed", progressLoadError.code);
          setProgressError(t("learn.progressError"));
        } else {
          for (const row of (progressData ?? []) as LessonProgressRow[]) {
            progress.set(row.lesson_id, row);
          }
        }
      }
      setState({
        kind: "ready",
        series: seriesData as SeriesRow,
        lessons,
        userId: user?.id ?? null,
        progress,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [params.seriesId, t]);

  const writeProgress = useCallback(
    async (
      lesson: LessonRow,
      action: ProgressAction,
      input: { percent: number; positionSeconds: number }
    ) => {
      if (state.kind !== "ready" || !state.userId) return;
      const patch = progressPatch(action, input);
      const existing = state.progress.get(lesson.id) ?? null;
      if (action === "start" && existing) return;
      setBusyLessonId(lesson.id);
      setProgressError(null);
      // started_at/completed_at are stamped by the database trigger and
      // are never sent from the client.
      const { data, error } = existing
        ? await supabase
            .from("lesson_progress")
            .update(patch)
            .eq("lesson_id", lesson.id)
            .eq("user_id", state.userId)
            .select(PROGRESS_SELECT)
            .single()
        : await supabase
            .from("lesson_progress")
            .insert({ lesson_id: lesson.id, user_id: state.userId, ...patch })
            .select(PROGRESS_SELECT)
            .single();
      setBusyLessonId(null);
      if (error || !data) {
        console.error("lesson progress write failed", error?.code);
        setProgressError(t("learn.progressError"));
        return;
      }
      setState((prev) => {
        if (prev.kind !== "ready") return prev;
        const progress = new Map(prev.progress);
        progress.set(lesson.id, data as LessonProgressRow);
        return { ...prev, progress };
      });
    },
    [state, t]
  );

  const percent =
    state.kind === "ready"
      ? completionPercent(state.lessons, Array.from(state.progress.values()))
      : null;
  const upcoming =
    state.kind === "ready"
      ? nextLesson(state.lessons, Array.from(state.progress.values()))
      : null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="flex flex-wrap gap-2">
        <Link
          href="/learn"
          className="inline-flex min-h-[44px] items-center rounded-full bg-black px-4 py-2 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
        >
          {t("learn.backToSeries")}
        </Link>
        <Link
          href="/learn/manage"
          className="inline-flex min-h-[44px] items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-black ring-1 ring-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:bg-night-raised dark:text-white dark:ring-gray-700"
        >
          {t("learn.manageCta")}
        </Link>
      </div>

      {state.kind === "loading" && (
        <p className="mt-8 text-sm text-gray-600 dark:text-gray-300" role="status">
          {t("learn.loading")}
        </p>
      )}
      {state.kind === "error" && <EmptyState title={t("learn.loadError")} />}
      {state.kind === "not_found" && <EmptyState title={t("learn.seriesNotFound")} />}
      {state.kind === "ready" && (
        <>
          {state.series.cover_url?.startsWith("https://") && (
            // eslint-disable-next-line @next/next/no-img-element -- author-supplied https cover; next/image has no remote patterns configured
            <img src={state.series.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="mt-6 aspect-video w-full rounded-3xl object-cover" />
          )}
          <h1 className="mt-6 text-3xl font-bold leading-tight">{state.series.title}</h1>
          {state.series.description && (
            <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
              {state.series.description}
            </p>
          )}
          {state.userId && percent !== null && (
            <section
              aria-label={t("learn.seriesProgress")}
              className="mt-6 rounded-3xl bg-ref-mint p-5 text-black dark:bg-night-raised dark:text-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">{t("learn.seriesProgress")}</h2>
                <span className="text-sm font-extrabold">{percent}%</span>
              </div>
              <div
                className="mt-3 h-3 overflow-hidden rounded-full bg-white/80"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("learn.seriesProgress")}
              >
                <div className="h-full bg-black" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-3 text-xs font-semibold leading-5 text-gray-700 dark:text-gray-200">
                {t("learn.progressPrivate")}
              </p>
              {upcoming && (
                <a
                  href={`#lesson-${upcoming.id}`}
                  className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-black px-5 py-2.5 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                >
                  {t("learn.nextLesson")}: {upcoming.title}
                </a>
              )}
            </section>
          )}
          {!state.userId && state.lessons.length > 0 && (
            <p className="mt-6 text-sm font-semibold text-gray-600 dark:text-gray-300">
              {t("learn.signInProgress")}{" "}
              <Link
                href={`/login?redirectTo=${encodeURIComponent(`/learn/${state.series.id}`)}`}
                className="font-extrabold underline underline-offset-4"
              >
                {t("learn.signIn")}
              </Link>
            </p>
          )}
          {progressError && (
            <p role="alert" className="mt-4 rounded-2xl bg-pastel-pink px-4 py-3 text-sm font-bold text-black">
              {progressError}
            </p>
          )}
          {state.lessons.length === 0 ? (
            <EmptyState title={t("learn.noLessons")} />
          ) : (
            <ol className="mt-8 space-y-8">
              {state.lessons.map((lesson, index) => {
                const progress = state.progress.get(lesson.id) ?? null;
                return (
                  <li key={lesson.id} id={`lesson-${lesson.id}`} className="scroll-mt-24">
                    <h2 className="mb-1 text-xl font-bold leading-8">
                      {t("learn.lesson")} {index + 1}: {lesson.title}
                    </h2>
                    {lesson.summary && (
                      <p className="mb-3 text-sm leading-7 text-gray-600 dark:text-gray-300">
                        {lesson.summary}
                      </p>
                    )}
                    {lesson.body && (
                      <p className="mb-3 whitespace-pre-line text-sm leading-7 text-gray-700 dark:text-gray-200">
                        {lesson.body}
                      </p>
                    )}
                    {lesson.media_url && (
                      <LessonEmbed
                        lesson={lesson}
                        startSeconds={
                          progress && progress.status !== "completed"
                            ? progress.last_position_seconds
                            : null
                        }
                        onPlay={() => {
                          if (state.userId && !progress) {
                            void writeProgress(lesson, "start", {
                              percent: 0,
                              positionSeconds: 0,
                            });
                          }
                        }}
                      />
                    )}
                    {state.userId && (
                      <LessonProgressControls
                        progress={progress}
                        busy={busyLessonId === lesson.id}
                        onAction={(action, input) => writeProgress(lesson, action, input)}
                      />
                    )}
                    <QuizPollSection lessonId={lesson.id} />
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </main>
  );
}

"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import LessonEmbed from "@/components/LessonEmbed";
import LessonProgressControls from "@/components/learning/LessonProgressControls";
import QuizPollSection from "@/components/QuizPoll";
import ReportButton from "@/components/ReportButton";
import SeriesSaveButton from "@/components/learningSpace/SeriesSaveButton";
import LessonNoteEditor from "@/components/learningSpace/LessonNoteEditor";
import {
  LESSON_NOTE_SELECT,
  SERIES_SAVE_SELECT,
  isMissingTableError,
  type LessonNoteRow,
} from "@/lib/learningSpace";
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
      /** null = unknown (load failed); the save button stays disabled. */
      saved: boolean | null;
      savesUnavailable: boolean;
      notes: Map<string, LessonNoteRow>;
      notesUnavailable: boolean;
      notesError: boolean;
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
export default function SeriesPage({ params: paramsPromise }: { params: Promise<{ seriesId: string }> }) {
  const params = use(paramsPromise);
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
      // Own save state for this series + every private lesson note,
      // each in one query. A missing learning-space migration degrades
      // to an honest unavailable state; the lessons still render.
      let saved: boolean | null = null;
      let savesUnavailable = false;
      const notes = new Map<string, LessonNoteRow>();
      let notesUnavailable = false;
      let notesError = false;
      if (user) {
        const [saveResult, notesResult] = await Promise.all([
          supabase
            .from("series_saves")
            .select(SERIES_SAVE_SELECT)
            .eq("user_id", user.id)
            .eq("series_id", params.seriesId)
            .maybeSingle(),
          lessons.length > 0
            ? supabase
                .from("lesson_notes")
                .select(LESSON_NOTE_SELECT)
                .eq("user_id", user.id)
                .in(
                  "lesson_id",
                  lessons.map((l) => l.id),
                )
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (cancelled) return;
        if (saveResult.error) {
          console.error("series save load failed", saveResult.error.code);
          if (isMissingTableError(saveResult.error)) savesUnavailable = true;
        } else {
          saved = !!saveResult.data;
        }
        if (notesResult.error) {
          console.error("lesson notes load failed", notesResult.error.code);
          if (isMissingTableError(notesResult.error)) notesUnavailable = true;
          else notesError = true;
        } else {
          for (const row of (notesResult.data ?? []) as LessonNoteRow[]) {
            notes.set(row.lesson_id, row);
          }
        }
      }
      setState({
        kind: "ready",
        series: seriesData as SeriesRow,
        lessons,
        userId: user?.id ?? null,
        progress,
        saved,
        savesUnavailable,
        notes,
        notesUnavailable,
        notesError,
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
          className="inline-flex min-h-[44px] items-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {t("learn.backToSeries")}
        </Link>
        <Link
          href="/learn/manage"
          className="inline-flex min-h-[44px] items-center rounded-full bg-surface px-4 py-2 text-sm font-semibold text-ink ring-1 ring-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-ink"
        >
          {t("learn.manageCta")}
        </Link>
      </div>

      {state.kind === "loading" && (
        <p className="mt-8 text-sm text-ink-2" role="status">
          {t("learn.loading")}
        </p>
      )}
      {state.kind === "error" && <EmptyState title={t("learn.loadError")} />}
      {state.kind === "not_found" && <EmptyState title={t("learn.seriesNotFound")} />}
      {state.kind === "ready" && (
        <>
          {state.series.cover_url?.startsWith("https://") && (
            // eslint-disable-next-line @next/next/no-img-element -- author-supplied https cover; next/image has no remote patterns configured
            <img src={state.series.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="mt-6 aspect-video w-full rounded-[18px] object-cover" />
          )}
          <h1 className="mt-6 text-[28px] font-extrabold leading-[1.35] text-ink leading-tight">{state.series.title}</h1>
          {state.series.description && (
            <p className="mt-2 text-sm leading-7 text-ink-2">
              {state.series.description}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-start gap-4">
            <SeriesSaveButton
              seriesId={state.series.id}
              userId={state.userId}
              saved={state.saved}
              unavailable={state.savesUnavailable}
              loginRedirect={`/learn/${state.series.id}`}
              onChange={(saved) =>
                setState((prev) =>
                  prev.kind === "ready" ? { ...prev, saved } : prev,
                )
              }
              onUnavailable={() =>
                setState((prev) =>
                  prev.kind === "ready"
                    ? { ...prev, savesUnavailable: true }
                    : prev,
                )
              }
            />
            <ReportButton
              targetType="series"
              targetId={state.series.id}
              ownerId={state.series.author_id}
            />
          </div>
          {state.userId && percent !== null && (
            <section
              aria-label={t("learn.seriesProgress")}
              className="mt-6 rounded-[18px] bg-brand-soft p-5 text-ink"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">{t("learn.seriesProgress")}</h2>
                <span className="text-sm font-extrabold">{percent}%</span>
              </div>
              <div
                className="mihni-progress mt-3 bg-surface"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("learn.seriesProgress")}
              >
                <span style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-3 text-xs font-semibold leading-5 text-ink-2">
                {t("learn.progressPrivate")}
              </p>
              {upcoming && (
                <a
                  href={`#lesson-${upcoming.id}`}
                  className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {t("learn.nextLesson")}: {upcoming.title}
                </a>
              )}
            </section>
          )}
          {!state.userId && state.lessons.length > 0 && (
            <p className="mt-6 text-sm font-semibold text-ink-2">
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
            <p role="alert" className="mt-4 rounded-[18px] bg-coral-soft px-4 py-3 text-sm font-bold text-coral-text">
              {progressError}
            </p>
          )}
          {state.lessons.length === 0 ? (
            <EmptyState title={t("learn.noLessons")} />
          ) : (
            <ol className="mt-7 space-y-5">
              {state.lessons.map((lesson, index) => {
                const progress = state.progress.get(lesson.id) ?? null;
                return (
                  <li key={lesson.id} id={`lesson-${lesson.id}`} className="scroll-mt-28 rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                    <h2 className="mb-1 text-[17px] font-extrabold leading-7 text-ink">
                      {t("learn.lesson")} {index + 1}: {lesson.title}
                    </h2>
                    {lesson.summary && (
                      <p className="mb-3 text-sm leading-7 text-ink-2">
                        {lesson.summary}
                      </p>
                    )}
                    {lesson.body && (
                      <p className="mb-3 whitespace-pre-line text-sm leading-7 text-ink-2">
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
                    {state.userId && (
                      <LessonNoteEditor
                        key={`${lesson.id}-${state.notes.get(lesson.id)?.id ?? "new"}`}
                        lessonId={lesson.id}
                        userId={state.userId}
                        note={state.notes.get(lesson.id) ?? null}
                        unavailable={state.notesUnavailable}
                        loadError={state.notesError}
                        onChange={(note) =>
                          setState((prev) => {
                            if (prev.kind !== "ready") return prev;
                            const notes = new Map(prev.notes);
                            if (note) notes.set(lesson.id, note);
                            else notes.delete(lesson.id);
                            return { ...prev, notes };
                          })
                        }
                        onUnavailable={() =>
                          setState((prev) =>
                            prev.kind === "ready"
                              ? { ...prev, notesUnavailable: true }
                              : prev,
                          )
                        }
                      />
                    )}
                    <QuizPollSection lessonId={lesson.id} />
                    <div className="mt-4">
                      <ReportButton
                        targetType="lesson"
                        targetId={lesson.id}
                        ownerId={lesson.author_id}
                      />
                    </div>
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

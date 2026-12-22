"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import EmptyState from "@/components/EmptyState";
import SeriesForm from "@/components/learning/SeriesForm";
import LessonForm from "@/components/learning/LessonForm";
import QuizPollAuthoring from "@/components/learning/QuizPollAuthoring";
import {
  dangerButtonClasses,
  secondaryButtonClasses,
} from "@/components/learning/formStyles";
import {
  learningWriteErrorKey,
  lessonWritePayload,
  seriesWritePayload,
  LESSON_SELECT,
  SERIES_SELECT,
  movedLessonOrder,
  nextSortOrder,
  sortLessons,
  type LessonInput,
  type LessonRow,
  type SeriesInput,
  type SeriesRow,
} from "@/lib/learning";

type State =
  | { kind: "loading" }
  | { kind: "guest" }
  | { kind: "incomplete" }
  | { kind: "not_found" }
  | { kind: "ready"; userId: string; series: SeriesRow; lessons: LessonRow[] };

/**
 * Author workspace for one series: edit/publish/unpublish/delete the
 * series and create/edit/publish/delete/reorder its lessons. Every write
 * is scoped by author_id in the query and re-enforced by RLS; a removed
 * series is read-only here. Reordering renumbers 1..n in two phases
 * (offset first) so a unique (series_id, sort_order) constraint, if
 * present, cannot collide mid-swap.
 */
export default function ManageSeriesDetailPage({
  params: paramsPromise,
}: {
  params: Promise<{ seriesId: string }>;
}) {
  const params = use(paramsPromise);
  const { t } = useLanguage();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setState({ kind: "guest" });
      return;
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.username) {
      setState({ kind: "incomplete" });
      return;
    }
    const { data: seriesData, error: seriesError } = await supabase
      .from("content_series")
      .select(SERIES_SELECT)
      .eq("id", params.seriesId)
      .eq("author_id", user.id)
      .maybeSingle();
    if (seriesError) {
      console.error("manage series load failed", seriesError.code);
      setError(t("learn.loadError"));
      setState({ kind: "not_found" });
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
      .eq("author_id", user.id)
      .order("sort_order", { ascending: true });
    if (lessonError || !lessonData) {
      console.error("manage lessons load failed", lessonError?.code);
      setError(t("learn.loadError"));
      setState({ kind: "not_found" });
      return;
    }
    setState({
      kind: "ready",
      userId: user.id,
      series: seriesData as SeriesRow,
      lessons: sortLessons(lessonData as LessonRow[]),
    });
  }, [params.seriesId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(write: () => Promise<{ error: { code?: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error: writeError } = await write();
    setBusy(false);
    if (writeError) {
      console.error("learning write failed", writeError.code);
      setError(t(learningWriteErrorKey(writeError.code)));
      return false;
    }
    await load();
    return true;
  }

  if (state.kind !== "ready") {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <Link href="/learn/manage" className={secondaryButtonClasses}>
          {t("learn.backToManage")}
        </Link>
        {state.kind === "loading" && (
          <p className="mt-8 text-sm" role="status">{t("learn.loading")}</p>
        )}
        {state.kind === "guest" && (
          <EmptyState
            title={t("learn.guestManage")}
            ctaHref={`/login?redirectTo=${encodeURIComponent(`/learn/manage/${params.seriesId}`)}`}
            ctaLabel={t("learn.signIn")}
          />
        )}
        {state.kind === "incomplete" && (
          <EmptyState
            title={t("learn.incompleteManage")}
            ctaHref="/profile"
            ctaLabel={t("learn.completeProfile")}
          />
        )}
        {state.kind === "not_found" && (
          <EmptyState title={error ?? t("learn.seriesNotFoundManage")} />
        )}
      </main>
    );
  }

  const { userId, series, lessons } = state;
  const removed = series.status === "removed";

  const saveSeries = (input: SeriesInput) =>
    run(async () =>
      supabase
        .from("content_series")
        .update(seriesWritePayload(input))
        .eq("id", series.id)
        .eq("author_id", userId)
    ).then(() => undefined);

  const setSeriesStatus = (status: "draft" | "published") =>
    run(async () =>
      supabase
        .from("content_series")
        .update({ status })
        .eq("id", series.id)
        .eq("author_id", userId)
    );

  const deleteSeries = async () => {
    if (!window.confirm(t("learn.deleteSeriesConfirm"))) return;
    const ok = await run(async () =>
      supabase.from("content_series").delete().eq("id", series.id).eq("author_id", userId)
    );
    if (ok) router.push("/learn/manage");
  };

  const addLesson = (input: LessonInput) =>
    run(async () =>
      supabase.from("lessons").insert({
        series_id: series.id,
        author_id: userId,
        ...lessonWritePayload(input),
      })
    ).then(() => undefined);

  const saveLesson = (lesson: LessonRow) => (input: LessonInput) =>
    run(async () =>
      supabase
        .from("lessons")
        .update(lessonWritePayload(input))
        .eq("id", lesson.id)
        .eq("author_id", userId)
    ).then((ok) => {
      if (ok) setEditingLessonId(null);
    });

  const setLessonStatus = (lesson: LessonRow, status: "draft" | "published") =>
    run(async () =>
      supabase.from("lessons").update({ status }).eq("id", lesson.id).eq("author_id", userId)
    );

  const deleteLesson = async (lesson: LessonRow) => {
    if (!window.confirm(t("learn.deleteLessonConfirm"))) return;
    await run(async () =>
      supabase.from("lessons").delete().eq("id", lesson.id).eq("author_id", userId)
    );
  };

  const moveLesson = async (lesson: LessonRow, direction: "up" | "down") => {
    const order = movedLessonOrder(lessons, lesson.id, direction);
    if (!order) return;
    setBusy(true);
    setError(null);
    // Phase 1: park every lesson at a high offset, preserving relative
    // order, so phase 2 can renumber 1..n without transient collisions.
    for (const item of order) {
      const { error: parkError } = await supabase
        .from("lessons")
        .update({ sort_order: 10000 + item.sort_order })
        .eq("id", item.id)
        .eq("author_id", userId);
      if (parkError) {
        console.error("lesson reorder failed", parkError.code);
        setBusy(false);
        setError(t("learn.reorderError"));
        await load();
        return;
      }
    }
    for (const item of order) {
      const { error: orderError } = await supabase
        .from("lessons")
        .update({ sort_order: item.sort_order })
        .eq("id", item.id)
        .eq("author_id", userId);
      if (orderError) {
        console.error("lesson reorder failed", orderError.code);
        setBusy(false);
        setError(t("learn.reorderError"));
        await load();
        return;
      }
    }
    setBusy(false);
    await load();
  };

  const statusLabel = (status: string) =>
    status === "published"
      ? t("learn.statusPublished")
      : status === "removed"
        ? t("learn.statusRemoved")
        : t("learn.statusDraft");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="flex flex-wrap gap-2">
        <Link href="/learn/manage" className={secondaryButtonClasses}>
          {t("learn.backToManage")}
        </Link>
        {series.status === "published" && (
          <Link href={`/learn/${series.id}`} className={secondaryButtonClasses}>
            {t("learn.viewPublic")}
          </Link>
        )}
      </div>

      <h1 className="mt-6 text-[28px] font-extrabold leading-[1.35] text-ink leading-tight">{series.title}</h1>
      <p className="mt-2 text-sm font-semibold text-ink-2">
        {statusLabel(series.status)} · {series.category} · {lessons.length}{" "}
        {t("learn.lessonsCount")}
      </p>
      {error && (
        <p role="alert" className="mt-4 rounded-[18px] bg-coral-soft px-4 py-3 text-sm font-bold text-coral-text">
          {error}
        </p>
      )}

      {removed ? (
        <EmptyState title={t("learn.removedNotice")} />
      ) : (
        <>
          <section aria-label={t("learn.editSeries")} className="mt-8 rounded-panel bg-surface p-5 text-ink shadow-card ring-1 ring-line sm:p-6">
            <h2 className="mb-4 text-xl font-extrabold">{t("learn.editSeries")}</h2>
            <SeriesForm key={`${series.id}-${series.status}-${series.updated_at}`} initial={series} busy={busy} onSubmit={saveSeries} />
            <div className="mt-4 flex flex-wrap gap-2">
              {series.status === "published" ? (
                <button type="button" disabled={busy} onClick={() => void setSeriesStatus("draft")} className={secondaryButtonClasses}>
                  {t("learn.unpublish")}
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => void setSeriesStatus("published")} className={secondaryButtonClasses}>
                  {t("learn.publishSeries")}
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => void deleteSeries()} className={dangerButtonClasses}>
                {t("learn.deleteSeries")}
              </button>
            </div>
          </section>

          <section aria-label={t("learn.lessonsTitle")} className="mt-10">
            <h2 className="text-xl font-extrabold">{t("learn.lessonsTitle")}</h2>
            {lessons.length === 0 ? (
              <EmptyState title={t("learn.noLessons")} />
            ) : (
              <ol className="mt-4 grid gap-4">
                {lessons.map((lesson, index) => (
                  <li key={lesson.id} className="rounded-[18px] bg-surface p-5 shadow-card ring-1 ring-line">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-extrabold leading-7">
                        {t("learn.lesson")} {index + 1}: {lesson.title}
                      </h3>
                      <span className="rounded-full bg-lavender-soft px-3 py-1 text-xs font-extrabold text-lavender-text">
                        {statusLabel(lesson.status)}
                      </span>
                    </div>
                    {lesson.summary && (
                      <p className="mt-1 text-sm leading-6 text-ink-2">
                        {lesson.summary}
                      </p>
                    )}
                    {editingLessonId === lesson.id ? (
                      <div className="mt-4">
                        <LessonForm
                          key={`${lesson.id}-${lesson.status}-${lesson.updated_at}`}
                          initial={lesson}
                          sortOrder={lesson.sort_order}
                          busy={busy}
                          onSubmit={saveLesson(lesson)}
                          onCancel={() => setEditingLessonId(null)}
                        />
                      </div>
                    ) : (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" disabled={busy || index === 0} onClick={() => void moveLesson(lesson, "up")} className={secondaryButtonClasses} aria-label={`${t("learn.moveUp")}: ${lesson.title}`}>
                          ↑ {t("learn.moveUp")}
                        </button>
                        <button type="button" disabled={busy || index === lessons.length - 1} onClick={() => void moveLesson(lesson, "down")} className={secondaryButtonClasses} aria-label={`${t("learn.moveDown")}: ${lesson.title}`}>
                          ↓ {t("learn.moveDown")}
                        </button>
                        <button type="button" disabled={busy || lesson.status === "removed"} onClick={() => setEditingLessonId(lesson.id)} className={secondaryButtonClasses}>
                          {t("learn.editLesson")}
                        </button>
                        {lesson.status === "published" ? (
                          <button type="button" disabled={busy} onClick={() => void setLessonStatus(lesson, "draft")} className={secondaryButtonClasses}>
                            {t("learn.unpublish")}
                          </button>
                        ) : lesson.status === "draft" ? (
                          <button type="button" disabled={busy} onClick={() => void setLessonStatus(lesson, "published")} className={secondaryButtonClasses}>
                            {t("learn.publishLesson")}
                          </button>
                        ) : null}
                        <button type="button" disabled={busy} onClick={() => void deleteLesson(lesson)} className={dangerButtonClasses}>
                          {t("learn.deleteLesson")}
                        </button>
                      </div>
                    )}
                    <QuizPollAuthoring lessonId={lesson.id} />
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-label={t("learn.addLesson")} className="mt-10 rounded-panel bg-surface p-5 text-ink shadow-card ring-1 ring-line sm:p-6">
            <h2 className="mb-4 text-xl font-extrabold">{t("learn.addLesson")}</h2>
            <LessonForm
              sortOrder={nextSortOrder(lessons)}
              busy={busy}
              onSubmit={addLesson}
            />
          </section>
        </>
      )}
    </main>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AstryxResumeButton from "@/components/AstryxResumeButton";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useAuth } from "@/lib/auth/AuthContext";
import EmptyState from "@/components/EmptyState";
import SeriesSaveButton from "@/components/learningSpace/SeriesSaveButton";
import { useInterests } from "@/components/learningSpace/useInterests";
import {
  SERIES_SAVE_SELECT,
  isMissingTableError,
  partitionByInterests,
  type SeriesSaveRow,
} from "@/lib/learningSpace";
import {
  SERIES_SELECT,
  LESSON_SELECT,
  PROGRESS_SELECT,
  continueLearningEntries,
  displayLessonCount,
  filterSeries,
  seriesCategories,
  seriesTone,
  type ContinueLearningEntry,
  type LessonProgressRow,
  type LessonRow,
  type SeriesRow,
  type SeriesTone,
} from "@/lib/learning";

type SeriesCard = SeriesRow & { lessonCount: number };

/**
 * Prototype five-hue tones mapped to the semantic tokens in globals.css:
 * fjord=info, jade=brand, coral, lavender, sand (soft background + text).
 */
const TONE_CLASSES: Record<SeriesTone, { card: string; chip: string; bar: string }> = {
  info: { card: "bg-info-soft", chip: "bg-surface/80 text-info-text", bar: "bg-info-text" },
  brand: { card: "bg-brand-soft", chip: "bg-surface/80 text-brand", bar: "bg-brand-solid" },
  coral: { card: "bg-coral-soft", chip: "bg-surface/80 text-coral-text", bar: "bg-coral-solid" },
  lavender: {
    card: "bg-lavender-soft",
    chip: "bg-surface/80 text-lavender-text",
    bar: "bg-lavender-text",
  },
  sand: { card: "bg-sand-soft", chip: "bg-surface/80 text-sand-text", bar: "bg-sand-text" },
};

type ContinueState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; entries: ContinueLearningEntry[] };

function CardSkeletons({ count, label }: { count: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="mt-5 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="rounded-[18px] bg-surface p-5 shadow-card"
        >
          <div className="h-6 w-24 rounded-full bg-line motion-safe:animate-pulse" />
          <div className="mt-4 h-5 w-3/4 rounded-[8px] bg-line motion-safe:animate-pulse" />
          <div className="mt-2 h-4 w-full rounded-[8px] bg-line motion-safe:animate-pulse" />
          <div className="mt-2 h-4 w-1/2 rounded-[8px] bg-line motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

/**
 * /learn: a signed-in learner's real "continue learning" rail (their own
 * lesson_progress joined to published lessons/series, RLS-enforced) above
 * the published-series catalogue with client-side search + category chips
 * derived from the loaded rows only. No progress, no series, or no match
 * each render an honest empty state -- never fabricated cards or numbers.
 * Signed-in learners can save series: every save loads in ONE batch
 * query and each card's button only toggles. The catalogue is ordered
 * by the learner's private interests first (matched cards are labelled
 * as such); guests and learners without interests keep catalogue order.
 * If the learning-space migration is missing, saving/interests degrade
 * to an honest "not enabled yet" notice and the catalogue still works.
 */
export default function LearnPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [series, setSeries] = useState<SeriesCard[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [continueState, setContinueState] = useState<ContinueState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const interests = useInterests();
  // Own series saves, loaded once for the whole page (never per card).
  // null = unknown yet (loading/failed): buttons stay disabled rather
  // than guessing an unsaved state.
  const [savedIds, setSavedIds] = useState<Set<string> | null>(null);
  const [savesUnavailable, setSavesUnavailable] = useState(false);
  const [savesError, setSavesError] = useState(false);

  // Published catalogue + real published-lesson counts.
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
        setCatalogError(true);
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
          setCatalogError(true);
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
  }, [attempt]);

  // Own progress -> its published lessons -> their published series, with
  // every published lesson of those series for real percent/next-lesson.
  const userId = user?.id;
  useEffect(() => {
    if (user === undefined) return; // session still resolving: keep skeleton
    if (!userId) return; // guest: the rail is not rendered at all
    let cancelled = false;
    setContinueState({ kind: "loading" });
    (async () => {
      const fail = (code?: string) => {
        console.error("learn continue load failed", code);
        if (!cancelled) setContinueState({ kind: "error" });
      };
      const { data: progressData, error: progressError } = await supabase
        .from("lesson_progress")
        .select(PROGRESS_SELECT)
        .eq("user_id", userId);
      if (cancelled) return;
      if (progressError || !progressData) return fail(progressError?.code);
      const progress = progressData as LessonProgressRow[];
      if (progress.length === 0) {
        setContinueState({ kind: "ready", entries: [] });
        return;
      }
      const { data: startedLessons, error: startedError } = await supabase
        .from("lessons")
        .select(LESSON_SELECT)
        .eq("status", "published")
        .in(
          "id",
          progress.map((p) => p.lesson_id),
        );
      if (cancelled) return;
      if (startedError || !startedLessons) return fail(startedError?.code);
      const seriesIds = Array.from(
        new Set((startedLessons as LessonRow[]).map((l) => l.series_id)),
      );
      if (seriesIds.length === 0) {
        setContinueState({ kind: "ready", entries: [] });
        return;
      }
      const [seriesResult, lessonsResult] = await Promise.all([
        supabase
          .from("content_series")
          .select(SERIES_SELECT)
          .eq("status", "published")
          .in("id", seriesIds),
        supabase
          .from("lessons")
          .select(LESSON_SELECT)
          .eq("status", "published")
          .in("series_id", seriesIds),
      ]);
      if (cancelled) return;
      if (seriesResult.error || !seriesResult.data) return fail(seriesResult.error?.code);
      if (lessonsResult.error || !lessonsResult.data) return fail(lessonsResult.error?.code);
      setContinueState({
        kind: "ready",
        entries: continueLearningEntries(
          seriesResult.data as SeriesRow[],
          lessonsResult.data as LessonRow[],
          progress,
        ),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [user, userId, attempt]);

  // One batch query for every save button on the page (continue rail +
  // catalogue). Rows are tiny ids; the cap only guards a runaway list.
  useEffect(() => {
    if (user === undefined) return;
    if (!userId) {
      setSavedIds(null);
      setSavesUnavailable(false);
      setSavesError(false);
      return;
    }
    let cancelled = false;
    setSavedIds(null);
    setSavesUnavailable(false);
    setSavesError(false);
    supabase
      .from("series_saves")
      .select(SERIES_SAVE_SELECT)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          console.error("learn series saves load failed", error?.code);
          if (isMissingTableError(error)) setSavesUnavailable(true);
          else setSavesError(true);
          return;
        }
        setSavedIds(
          new Set((data as SeriesSaveRow[]).map((row) => row.series_id)),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [user, userId, attempt]);

  const onSaveChange = (seriesId: string, saved: boolean) =>
    setSavedIds((prev) => {
      const next = new Set(prev ?? []);
      if (saved) next.add(seriesId);
      else next.delete(seriesId);
      return next;
    });

  const categories = useMemo(
    () => (series ? seriesCategories(series) : []),
    [series],
  );
  const activeCategory =
    category && categories.includes(category) ? category : null;
  const filtered = useMemo(
    () =>
      series
        ? filterSeries(series, { query, category: activeCategory })
        : [],
    [series, query, activeCategory],
  );
  // Interest ordering: series matching a private interest topic (title,
  // description, or category) come first, stable within each group;
  // search/category filtering above still applies first.
  const { matched: interestMatched, rest: interestRest } = useMemo(
    () =>
      interests.status === "ready"
        ? partitionByInterests(
            filtered,
            interests.topics,
            (item) =>
              `${item.title} ${item.description ?? ""} ${item.category ?? ""}`,
          )
        : { matched: [] as SeriesCard[], rest: filtered },
    [filtered, interests.status, interests.topics],
  );
  const ordered = useMemo(
    () => [...interestMatched, ...interestRest],
    [interestMatched, interestRest],
  );
  const interestMatchedIds = useMemo(
    () => new Set(interestMatched.map((item) => item.id)),
    [interestMatched],
  );
  const percentBySeries = useMemo(() => {
    const map = new Map<string, number>();
    if (continueState.kind === "ready") {
      for (const entry of continueState.entries) {
        map.set(entry.series.id, entry.percent);
      }
    }
    return map;
  }, [continueState]);

  const retry = () => {
    setCatalogError(false);
    setSeries(null);
    setAttempt((value) => value + 1);
  };

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <span className="mihni-chip mihni-chip-lavender">{t("learn.growBadge")}</span>
      <h1 className="mt-3 text-[28px] font-extrabold leading-[1.35] text-ink">
        {t("learn.title")}
      </h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">{t("learn.subtitle")}</p>
      <Link
        href="/learn/manage"
        className="mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {t("learn.manageCta")}
      </Link>

      {user !== null && (
        <section aria-labelledby="learn-continue-title" className="mt-9">
          <h2
            id="learn-continue-title"
            className="text-[20px] font-extrabold leading-8 text-ink"
          >
            {t("learn.continueTitle")}
          </h2>
          <p className="mt-1 text-[13px] leading-6 text-ink-2">
            {t("learn.continueSubtitle")}
          </p>

          {user === undefined || continueState.kind === "loading" ? (
            <CardSkeletons count={2} label={t("learn.loading")} />
          ) : continueState.kind === "error" ? (
            <div
              role="alert"
              className="mt-5 rounded-[16px] bg-coral-soft p-5 text-coral-text"
            >
              <p className="text-sm font-extrabold">{t("learn.continueError")}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-4 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("learn.retry")}
              </button>
            </div>
          ) : continueState.entries.length === 0 ? (
            <div className="mt-5 rounded-[16px] border border-line bg-surface p-5 shadow-card">
              <p className="text-[15px] font-extrabold text-ink">
                {t("learn.continueEmptyTitle")}
              </p>
              <p className="mt-1 max-w-xl text-sm leading-7 text-ink-2">
                {t("learn.continueEmptyText")}
              </p>
            </div>
          ) : (
            <ul className="mt-5 grid gap-[18px] md:grid-cols-2">
              {continueState.entries.map((entry) => (
                <li
                  key={entry.series.id}
                  className="mihni-card flex h-full flex-col rounded-[16px] bg-brand-soft p-5 text-ink"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      dir="auto"
                      className="text-[17px] font-extrabold leading-7"
                    >
                      {entry.series.title}
                    </span>
                    <span dir="ltr" className="shrink-0 text-[17px] font-extrabold text-brand">
                      {entry.percent}%
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-semibold leading-6 text-ink-2">
                    {entry.next ? (
                      <>
                        {t("learn.nextLesson")}:{" "}
                        <span dir="auto" className="font-extrabold text-ink">
                          {entry.next.title}
                        </span>
                      </>
                    ) : (
                      t("learn.completed")
                    )}{" "}
                    ·{" "}
                    <span dir="ltr">
                      {entry.completedCount}/{entry.totalLessons}
                    </span>{" "}
                    {t("learn.completedLessons")}
                  </p>
                  <div
                    className="mihni-progress mt-4 bg-surface"
                    role="progressbar"
                    aria-valuenow={entry.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${t("learn.seriesProgress")} — ${entry.series.title}`}
                  >
                    <span style={{ width: `${entry.percent}%` }} />
                  </div>
                  <div className="mt-4 flex flex-wrap items-start gap-2">
                    <AstryxResumeButton
                      href={`/learn/${entry.series.id}`}
                      label={entry.next ? t("learn.resume") : t("learn.reviewSeries")}
                    />
                    <SeriesSaveButton
                      seriesId={entry.series.id}
                      userId={userId ?? null}
                      saved={savedIds ? savedIds.has(entry.series.id) : null}
                      unavailable={savesUnavailable}
                      onChange={(saved) => onSaveChange(entry.series.id, saved)}
                      onUnavailable={() => setSavesUnavailable(true)}
                      showUnavailableNote={false}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="learn-browse-title" className="mt-10">
        <h2
          id="learn-browse-title"
          className="text-[20px] font-extrabold leading-8 text-ink"
        >
          {t("learn.browseTitle")}
        </h2>

        {userId && interests.status === "unavailable" && (
          <p role="status" className="mt-3 text-sm font-semibold text-ink-2">
            {t("interests.unavailable")}
          </p>
        )}
        {userId && interests.status === "error" && (
          <p role="status" className="mt-3 text-sm font-semibold text-ink-2">
            {t("interests.error")}{" "}
            <button
              type="button"
              onClick={interests.reload}
              className="font-extrabold text-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("learn.retry")}
            </button>
          </p>
        )}
        {userId && interestMatched.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-2">
            {t("interests.basedOn")}:
            {interests.topics.map((topic) => (
              <span key={topic} dir="auto" className="mihni-chip bg-brand-soft text-brand">
                {topic}
              </span>
            ))}
          </p>
        )}
        {userId && savesUnavailable && (
          <p role="status" className="mt-3 text-sm font-semibold text-ink-2">
            {t("learningSpace.saveSeries")}: {t("learningSpace.unavailable")}
          </p>
        )}
        {userId && savesError && (
          <p role="alert" className="mt-3 text-sm font-semibold text-coral-text">
            {t("learn.saveError")}{" "}
            <button
              type="button"
              onClick={retry}
              className="font-extrabold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("learn.retry")}
            </button>
          </p>
        )}

        {series !== null && series.length > 0 && (
          <div className="mt-4">
            <label htmlFor="learn-search" className="sr-only">
              {t("learn.searchLabel")}
            </label>
            <input
              id="learn-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("learn.searchPlaceholder")}
              className="min-h-11 w-full max-w-xl rounded-[11px] bg-surface px-4 text-base text-ink ring-1 ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand"
            />
            {categories.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {[null, ...categories].map((item) => {
                  const selected = activeCategory === item;
                  return (
                    <button
                      key={item ?? "__all__"}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCategory(item)}
                      className={
                        selected
                          ? "inline-flex min-h-11 items-center rounded-full bg-ink px-4 text-sm font-extrabold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                          : "inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-bold text-ink-2 ring-1 ring-line transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      }
                    >
                      <span dir="auto">{item ?? t("learn.allCategories")}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {catalogError ? (
          <>
            <EmptyState tone="error" title={t("learn.loadError")} />
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={retry}
                className="inline-flex min-h-11 items-center rounded-[10px] bg-ink px-6 text-sm font-extrabold text-on-ink hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("learn.retry")}
              </button>
            </div>
          </>
        ) : series === null ? (
          <CardSkeletons count={6} label={t("learn.loading")} />
        ) : series.length === 0 ? (
          <EmptyState
            title={t("learn.emptyTitle")}
            description={t("learn.emptyText")}
          />
        ) : filtered.length === 0 ? (
          <>
            <EmptyState
              title={t("learn.noResultsTitle")}
              description={t("learn.noResultsText")}
            />
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory(null);
                }}
                className="inline-flex min-h-11 items-center rounded-[10px] bg-ink px-6 text-sm font-extrabold text-on-ink hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("learn.clearFilters")}
              </button>
            </div>
          </>
        ) : (
          <ul className="mt-6 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3">
            {ordered.map((item, index) => {
              const tone = TONE_CLASSES[seriesTone(index)];
              const percent = percentBySeries.get(item.id);
              return (
                <li
                  key={item.id}
                  style={{ animationDelay: `${Math.min(index, 7) * 60}ms` }}
                  className={`mihni-card mihni-rise flex h-full flex-col rounded-[18px] p-5 text-ink shadow-card ${tone.card}`}
                >
                  <Link
                    href={`/learn/${item.id}`}
                    className="flex flex-1 flex-col rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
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
                    <span className="flex flex-wrap items-center gap-2">
                      {item.category?.trim() && (
                        <span dir="auto" className={`mihni-chip ${tone.chip}`}>
                          {item.category.trim()}
                        </span>
                      )}
                      <span className="mihni-chip bg-surface/80 text-ink-2">
                        {displayLessonCount(item, item.lessonCount)}{" "}
                        {t("learn.lessonsCount")}
                      </span>
                      {interestMatchedIds.has(item.id) && (
                        <span className="mihni-chip bg-surface/80 text-brand">
                          {t("interests.basedOn")}
                        </span>
                      )}
                      {percent !== undefined && (
                        <span className="mihni-chip bg-ink text-on-ink">
                          {t("learn.yourProgress")}{" "}
                          <span dir="ltr">{percent}%</span>
                        </span>
                      )}
                    </span>
                    <span
                      dir="auto"
                      className="mt-3 block text-[17px] font-extrabold leading-7 text-ink"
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
                    {percent !== undefined && (
                      <span
                        aria-hidden="true"
                        className="mt-auto block pt-4"
                      >
                        <span className="block h-[6px] overflow-hidden rounded-full bg-surface/70">
                          <span
                            className={`block h-full rounded-full ${tone.bar}`}
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                      </span>
                    )}
                  </Link>
                  <div className="mt-4">
                    <SeriesSaveButton
                      seriesId={item.id}
                      userId={user === undefined ? undefined : userId ?? null}
                      saved={savedIds ? savedIds.has(item.id) : null}
                      unavailable={savesUnavailable}
                      onChange={(saved) => onSaveChange(item.id, saved)}
                      onUnavailable={() => setSavesUnavailable(true)}
                      showUnavailableNote={false}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

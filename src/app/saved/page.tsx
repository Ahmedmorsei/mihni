"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import type { PersonSummary } from "@/components/PersonCard";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import EmptyState from "@/components/EmptyState";
import SeriesSaveButton from "@/components/learningSpace/SeriesSaveButton";
import {
  SERIES_SAVE_SELECT,
  isMissingTableError,
  type SeriesSaveRow,
} from "@/lib/learningSpace";
import {
  LESSON_SELECT,
  PROGRESS_SELECT,
  SERIES_SELECT,
  completionPercent,
  type LessonProgressRow,
  type LessonRow,
  type SeriesRow,
} from "@/lib/learning";
import Spinner from "@/components/Spinner";

// Private saved posts + saved learning series. post_saves/series_saves
// RLS only ever returns the saver's own rows; posts whose author
// unpublished/blocked/deleted are counted and explained instead of
// silently vanishing, and a saved series that is no longer published
// stays listed as unavailable (with its unsave button) rather than
// disappearing. The two sections load independently: a missing
// learning-space migration degrades only the series section.

type SavedSeriesEntry = {
  seriesId: string;
  savedAt: string;
  /** null = no longer published/visible; shown honestly, not dropped. */
  series: SeriesRow | null;
  /** Real completion from own progress; null = no published lessons. */
  percent: number | null;
  started: boolean;
};

type SavedSeriesState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error" }
  | { kind: "ready"; entries: SavedSeriesEntry[] };

type SavedPost = {
  id: string;
  body: string;
  created_at: string;
  saved_at: string;
  author: PersonSummary;
  media: PostMediaItem[];
};

export default function SavedPage() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [posts, setPosts] = useState<SavedPost[]>([]);
  const [unavailable, setUnavailable] = useState(0);
  // Posts removed optimistically on unsave, kept so a failed write
  // (rollback callback) can restore them in saved order.
  const removedRef = useRef(new Map<string, SavedPost>());

  const handleSavedChange = useCallback((post: SavedPost, saved: boolean) => {
    if (!saved) {
      removedRef.current.set(post.id, post);
      setPosts((current) => current.filter((item) => item.id !== post.id));
      return;
    }
    const removed = removedRef.current.get(post.id);
    if (!removed) return;
    removedRef.current.delete(post.id);
    setPosts((current) =>
      current.some((item) => item.id === post.id)
        ? current
        : [...current, removed].sort((a, b) =>
            b.saved_at.localeCompare(a.saved_at),
          ),
    );
  }, []);
  const [userId, setUserId] = useState<string | null>(null);
  const [savedSeries, setSavedSeries] = useState<SavedSeriesState>({
    kind: "loading",
  });

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.replace("/login?redirectTo=%2Fsaved");
        return;
      }
      if (active) setUserId(userData.user.id);
      void loadSavedSeries(userData.user.id);
      try {
        const { data: saves, error: savesError } = await supabase
          .from("post_saves")
          .select("post_id,created_at")
          .eq("user_id", userData.user.id)
          .order("created_at", { ascending: false })
          .limit(50);
        if (savesError) throw savesError;
        const saveRows = saves ?? [];
        if (!saveRows.length) {
          if (active) setLoading(false);
          return;
        }
        const { data: postRows, error: postsError } = await supabase
          .from("posts")
          .select("id,author_id,body,created_at")
          .in(
            "id",
            saveRows.map((row) => row.post_id),
          );
        if (postsError) throw postsError;
        const postsById = new Map((postRows ?? []).map((row) => [row.id, row]));

        const authorIds = Array.from(
          new Set((postRows ?? []).map((row) => row.author_id)),
        );
        const authorsById = new Map<string, PersonSummary>();
        if (authorIds.length) {
          const { data: authors, error: authorsError } = await supabase
            .from("profiles")
            .select("id,full_name,username,avatar_url,headline")
            .in("id", authorIds)
            .not("username", "is", null);
          if (authorsError) throw authorsError;
          for (const author of authors ?? []) {
            if (!author.username) continue;
            authorsById.set(author.id, {
              id: author.id,
              fullName: author.full_name,
              username: author.username,
              avatarUrl: author.avatar_url,
              headline: author.headline,
            });
          }
        }

        const visible: SavedPost[] = [];
        for (const save of saveRows) {
          const post = postsById.get(save.post_id);
          const author = post ? authorsById.get(post.author_id) : undefined;
          if (!post || !author) continue;
          visible.push({
            id: post.id,
            body: post.body,
            created_at: post.created_at,
            saved_at: save.created_at,
            author,
            media: [],
          });
        }
        const { byPost } = await fetchPostMedia(
          supabase,
          visible.map((post) => post.id),
        );
        if (!active) return;
        setPosts(visible.map((post) => ({ ...post, media: byPost.get(post.id) ?? [] })));
        setUnavailable(saveRows.length - visible.length);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    // Saved series in batch: saves -> published series -> their
    // published lessons -> own progress, for a real continue percent.
    async function loadSavedSeries(uid: string) {
      const { data: saves, error: savesError } = await supabase
        .from("series_saves")
        .select(SERIES_SAVE_SELECT)
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(50);
      if (!active) return;
      if (savesError || !saves) {
        console.error("saved series load failed", savesError?.code);
        setSavedSeries({
          kind: isMissingTableError(savesError) ? "unavailable" : "error",
        });
        return;
      }
      const saveRows = saves as SeriesSaveRow[];
      if (!saveRows.length) {
        setSavedSeries({ kind: "ready", entries: [] });
        return;
      }
      const seriesIds = saveRows.map((row) => row.series_id);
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
      if (!active) return;
      if (seriesResult.error || lessonsResult.error) {
        console.error(
          "saved series detail load failed",
          seriesResult.error?.code ?? lessonsResult.error?.code,
        );
        setSavedSeries({ kind: "error" });
        return;
      }
      const lessons = (lessonsResult.data ?? []) as LessonRow[];
      let progress: LessonProgressRow[] = [];
      if (lessons.length) {
        const { data: progressData, error: progressError } = await supabase
          .from("lesson_progress")
          .select(PROGRESS_SELECT)
          .eq("user_id", uid)
          .in(
            "lesson_id",
            lessons.map((lesson) => lesson.id),
          );
        if (!active) return;
        if (progressError) {
          console.error("saved series progress load failed", progressError.code);
          setSavedSeries({ kind: "error" });
          return;
        }
        progress = (progressData ?? []) as LessonProgressRow[];
      }
      const seriesById = new Map(
        ((seriesResult.data ?? []) as SeriesRow[]).map((row) => [row.id, row]),
      );
      setSavedSeries({
        kind: "ready",
        entries: saveRows.map((save) => {
          const ownLessons = lessons.filter(
            (lesson) => lesson.series_id === save.series_id,
          );
          const ownIds = new Set(ownLessons.map((lesson) => lesson.id));
          const ownProgress = progress.filter((row) =>
            ownIds.has(row.lesson_id),
          );
          return {
            seriesId: save.series_id,
            savedAt: save.created_at,
            series: seriesById.get(save.series_id) ?? null,
            percent: completionPercent(ownLessons, ownProgress),
            started: ownProgress.length > 0,
          };
        }),
      });
    }

    void load();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main
      className="mihni-rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12"
    >
      <h1 className="text-[28px] font-extrabold leading-[1.35] text-ink">{t("savedPage.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">
        {t("savedPage.subtitle")}
      </p>


      <section aria-labelledby="saved-series-title" className="mt-8">
        <h2
          id="saved-series-title"
          className="text-[20px] font-extrabold leading-8 text-ink"
        >
          {t("learningSpace.savedTitle")}
        </h2>
        {savedSeries.kind === "loading" ? (
          <p role="status" className="mt-4 text-sm font-semibold text-ink-2">
            {t("learn.loading")}
          </p>
        ) : savedSeries.kind === "unavailable" ? (
          <p role="status" className="mt-4 text-sm font-semibold text-ink-2">
            {t("learningSpace.savedTitle")}: {t("learningSpace.unavailable")}
          </p>
        ) : savedSeries.kind === "error" ? (
          <p role="alert" className="mt-4 text-sm font-semibold text-coral-text">
            {t("savedPage.loadError")}
          </p>
        ) : savedSeries.entries.length === 0 ? (
          <p className="mt-4 text-sm font-semibold leading-7 text-ink-2">
            {t("learningSpace.savedTitle")}: {t("learn.continueEmptyText")}{" "}
            <Link
              href="/learn"
              className="font-extrabold text-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("learn.title")}
            </Link>
          </p>
        ) : (
          <ul className="mt-5 space-y-4">
            {savedSeries.entries.map((entry) => (
              <li
                key={entry.seriesId}
                className="rounded-[18px] bg-surface p-5 shadow-card ring-1 ring-line"
              >
                {entry.series ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.series.category?.trim() && (
                        <span dir="auto" className="mihni-chip bg-brand-soft text-brand">
                          {entry.series.category.trim()}
                        </span>
                      )}
                      {entry.started && entry.percent !== null && (
                        <span className="mihni-chip bg-ink text-on-ink">
                          {t("learn.yourProgress")}{" "}
                          <span dir="ltr">{entry.percent}%</span>
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/learn/${entry.series.id}`}
                      className="mt-2 block rounded-[8px] text-[17px] font-extrabold leading-7 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      <span dir="auto">{entry.series.title}</span>
                    </Link>
                    {entry.series.description && (
                      <p
                        dir="auto"
                        className="mt-1 line-clamp-2 text-sm leading-7 text-ink-2"
                      >
                        {entry.series.description}
                      </p>
                    )}
                    {entry.started && entry.percent !== null && (
                      <div
                        className="mihni-progress mt-4 bg-canvas"
                        role="progressbar"
                        aria-valuenow={entry.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${t("learn.seriesProgress")} — ${entry.series.title}`}
                      >
                        <span style={{ width: `${entry.percent}%` }} />
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[15px] font-extrabold text-ink">
                    {t("learn.seriesNotFound")}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {entry.series && (
                    <Link
                      href={`/learn/${entry.series.id}`}
                      className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-extrabold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {entry.started
                        ? entry.percent === 100
                          ? t("learn.reviewSeries")
                          : t("learn.resume")
                        : t("learningSpace.continue")}
                    </Link>
                  )}
                  <SeriesSaveButton
                    seriesId={entry.seriesId}
                    userId={userId}
                    saved
                    loginRedirect="/saved"
                    showUnavailableNote={false}
                    onChange={(saved) => {
                      if (!saved) {
                        setSavedSeries((prev) =>
                          prev.kind === "ready"
                            ? {
                                kind: "ready",
                                entries: prev.entries.filter(
                                  (item) => item.seriesId !== entry.seriesId,
                                ),
                              }
                            : prev,
                        );
                      }
                    }}
                    onUnavailable={() =>
                      setSavedSeries({ kind: "unavailable" })
                    }
                  />
                  <span className="ms-auto text-xs font-bold text-ink-3">
                    {t("savedPage.savedOn")} {formatDate(locale, entry.savedAt)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-brand" />
        </div>
      ) : loadError ? (
        <EmptyState tone="error" title={t("savedPage.loadError")} />
      ) : !posts.length && !unavailable ? (
        savedSeries.kind === "ready" && savedSeries.entries.length > 0 ? (
          <p className="mt-8 text-sm font-semibold text-ink-2">
            {t("savedPage.emptyTitle")}
          </p>
        ) : (
          <EmptyState
            title={t("savedPage.emptyTitle")}
            description={t("savedPage.emptyHint")}
            ctaHref="/explore?tab=posts"
            ctaLabel={t("savedPage.exploreCta")}
          />
        )
      ) : (
        <>
          {unavailable > 0 && (
            <p role="status" className="mt-6 rounded-[18px] bg-sand-soft p-4 text-sm font-bold text-sand-text">
              {unavailable} {t("savedPage.unavailableNote")}
            </p>
          )}
          <ul className="mt-6 space-y-4">
            {posts.map((post) => (
              <li
                key={post.id}
                className="rounded-[18px] bg-surface p-5 text-true-black shadow-card ring-1 ring-line"
              >
                <Link
                  href={`/pro/${encodeURIComponent(post.author.username)}`}
                  className="flex items-center gap-3 rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {post.author.avatarUrl ? (
                    <Image
                      src={post.author.avatarUrl}
                      alt=""
                      width={44}
                      height={44}
                      unoptimized
                      className="h-11 w-11 rounded-full object-cover ring-2 ring-surface"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-canvas font-extrabold text-true-black ring-2 ring-surface"
                    >
                      {avatarInitial(post.author.fullName || post.author.username)}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-extrabold">
                      {post.author.fullName || post.author.username}
                    </span>
                    <span dir="ltr" className="block truncate text-start text-sm font-semibold text-ink-3">
                      @{post.author.username}
                    </span>
                  </span>
                </Link>
                <p className="mt-4 whitespace-pre-wrap text-[15px] leading-8">{post.body}</p>
                <PostMediaCarousel items={post.media} />
                <PostSocialBar
                  postId={post.id}
                  authorId={post.author.id}
                  onSavedChange={(saved) => handleSavedChange(post, saved)}
                />
                <p className="mt-3 text-xs font-bold text-ink-3">
                  {t("savedPage.savedOn")} {formatDate(locale, post.saved_at)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

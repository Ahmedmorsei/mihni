"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDate } from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useAuth } from "@/lib/auth/AuthContext";
import { supabase } from "@/lib/supabaseClient";
import { splitVisibleSkills } from "@/lib/discover";
import { avatarInitial } from "@/lib/avatarInitial";
import {
  BookIcon,
  CarouselIcon,
  PlaySeriesIcon,
  PollIcon,
  QuizIcon,
} from "@/components/icons";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import StoriesBar from "@/components/StoriesBar";
import PostOwnerControls from "@/components/PostOwnerControls";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import { useInterests } from "@/components/learningSpace/useInterests";
import { topicMatchesText } from "@/lib/learningSpace";

type AvailableProfile = {
  id: string;
  full_name: string | null;
  username: string;
  avatar_url: string | null;
  headline: string | null;
  location: string | null;
  skills: string[];
};

type LatestPost = {
  id: string;
  body: string;
  created_at: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  media: PostMediaItem[];
};

type OwnProfile = {
  id?: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  headline: string | null;
};

type LatestJob = {
  id: string;
  title: string;
  job_type: string;
  work_mode: string;
  location: string | null;
  created_at: string;
};

// Typed surfaces: post cards are tinted by content kind (media =
// blue, text = jade, opportunities = sand, learning = lavender),
// matching the structural semantic hues of the frame system.
const postSurface = (hasMedia: boolean) =>
  hasMedia ? "bg-info-soft" : "bg-brand-soft";

function Avatar({
  src,
  name,
  size = 48,
}: {
  src: string | null;
  name: string;
  size?: number;
}) {
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-full object-cover ring-4 ring-surface dark:ring-night-raised"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black ring-4 ring-surface dark:ring-night-raised"
      style={{ width: size, height: size }}
    >
      {avatarInitial(name)}
    </span>
  );
}

export default function HomePage() {
  const { t, locale } = useLanguage();
  const [profiles, setProfiles] = useState<AvailableProfile[] | null>(null);
  const [posts, setPosts] = useState<LatestPost[] | null>(null);
  const [jobs, setJobs] = useState<LatestJob[] | null>(null);
  const [profilesError, setProfilesError] = useState(false);
  const [postsError, setPostsError] = useState(false);
  const [jobsError, setJobsError] = useState(false);
  const { user, profile: ownProfile } = useAuth();
  const signedIn = user === undefined ? undefined : Boolean(user);
  const interests = useInterests();
  const [feedTab, setFeedTab] = useState<"all" | "following" | "interests" | "opportunities">(
    "all",
  );
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const cursorRef = useRef<{ created_at: string; id: string } | null>(null);
  const [resume, setResume] = useState<{
    seriesId: string;
    title: string;
    percent: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id,full_name,username,avatar_url,headline,location")
          .not("username", "is", null)
          .eq("availability_status", "available")
          .order("full_name", { ascending: true, nullsFirst: false })
          .order("username", { ascending: true })
          .limit(8);
        if (error) throw error;
        const rows = (data ?? []) as Omit<AvailableProfile, "skills">[];
        const skillsByProfile = new Map<string, string[]>();
        if (rows.length) {
          const { data: assignments, error: assignmentsError } = await supabase
            .from("profile_skills")
            .select("profile_id,skill_id")
            .in(
              "profile_id",
              rows.map((row) => row.id),
            );
          if (assignmentsError) throw assignmentsError;
          const skillIds = Array.from(
            new Set((assignments ?? []).map((a) => a.skill_id)),
          );
          const namesById = new Map<string, string>();
          if (skillIds.length) {
            const { data: skills, error: skillsError } = await supabase
              .from("skills")
              .select("id,name")
              .in("id", skillIds);
            if (skillsError) throw skillsError;
            for (const skill of skills ?? [])
              namesById.set(skill.id, skill.name);
          }
          for (const assignment of assignments ?? []) {
            const name = namesById.get(assignment.skill_id);
            if (!name) continue;
            const list = skillsByProfile.get(assignment.profile_id) ?? [];
            list.push(name);
            skillsByProfile.set(assignment.profile_id, list);
          }
        }
        if (!cancelled) {
          setProfiles(
            rows.map((row) => ({
              ...row,
              skills: skillsByProfile.get(row.id) ?? [],
            })),
          );
        }
      } catch {
        if (!cancelled) {
          setProfiles([]);
          setProfilesError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadPosts = useCallback(
    async (tab: "all" | "following" | "interests", append: boolean) => {
      const PAGE = tab === "interests" ? 50 : 12;
      let query = supabase
        .from("posts")
        .select("id,author_id,body,created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE + 1);
      if (tab === "following") {
        if (!user) return [] as LatestPost[];
        const { data: follows, error: followsError } = await supabase
          .from("follows")
          .select("followee_id")
          .eq("follower_id", user.id)
          .limit(500);
        if (followsError) throw followsError;
        const ids = (follows ?? []).map((row) => row.followee_id);
        if (!ids.length) return [] as LatestPost[];
        query = query.in("author_id", ids);
      }
      const cursor = append ? cursorRef.current : null;
      if (cursor) {
        query = query.or(
          `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
        );
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = data ?? [];
      const pageRows = rows.slice(0, PAGE);
      setHasMorePosts(rows.length > PAGE);
      const last = pageRows[pageRows.length - 1];
      cursorRef.current = last
        ? { created_at: last.created_at, id: last.id }
        : null;
      if (!pageRows.length) return [] as LatestPost[];
      const authorIds = Array.from(new Set(pageRows.map((row) => row.author_id)));
      const { data: authors, error: authorsError } = await supabase
        .from("profiles")
        .select("id,full_name,username,avatar_url")
        .in("id", authorIds)
        .not("username", "is", null);
      if (authorsError) throw authorsError;
      const byId = new Map((authors ?? []).map((a) => [a.id, a]));
      const mapped = pageRows.flatMap((row) => {
        const author = byId.get(row.author_id);
        if (!author?.username) return [];
        return [
          {
            id: row.id,
            body: row.body,
            created_at: row.created_at,
            authorId: row.author_id,
            authorName: author.full_name || author.username,
            authorUsername: author.username,
            authorAvatar: author.avatar_url,
            media: [] as PostMediaItem[],
          },
        ];
      });
      let visibleMapped = mapped;
      if (tab === "interests") {
        const topics = interests.topics;
        if (!topics.length) return [] as LatestPost[];
        const { data: assignments } = await supabase.from("profile_skills").select("profile_id,skill_id").in("profile_id", authorIds);
        const skillIds = Array.from(new Set((assignments ?? []).map((a) => a.skill_id)));
        const { data: skillRows } = skillIds.length ? await supabase.from("skills").select("id,name").in("id", skillIds) : { data: [] };
        const names = new Map((skillRows ?? []).map((x) => [x.id, x.name]));
        const skillsByAuthor = new Map<string,string[]>();
        for (const a of assignments ?? []) { const n=names.get(a.skill_id); if(n) skillsByAuthor.set(a.profile_id,[...(skillsByAuthor.get(a.profile_id)??[]),n]); }
        visibleMapped = mapped.filter((post) => topics.some((topic) => topicMatchesText(topic, post.body) || (skillsByAuthor.get(post.authorId) ?? []).some((name) => topicMatchesText(topic, name) || topicMatchesText(name, topic))));
        setHasMorePosts(false);
      }
      const { byPost } = await fetchPostMedia(
        supabase,
        visibleMapped.map((post) => post.id),
      );
      return visibleMapped.map((post) => ({
        ...post,
        media: byPost.get(post.id) ?? [],
      }));
    },
    [user, interests.topics],
  );

  useEffect(() => {
    if (feedTab === "opportunities") return;
    if (feedTab === "following" && user === undefined) return;
    let cancelled = false;
    cursorRef.current = null;
    setPosts(null);
    setPostsError(false);
    loadPosts(feedTab, false)
      .then((mapped) => {
        if (!cancelled) setPosts(mapped);
      })
      .catch(() => {
        if (!cancelled) {
          setPosts([]);
          setPostsError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [feedTab, loadPosts, user]);

  const loadMorePosts = async () => {
    if (loadingMore || feedTab === "opportunities") return;
    setLoadingMore(true);
    try {
      const mapped = await loadPosts(feedTab, true);
      setPosts((current) => {
        const seen = new Set((current ?? []).map((post) => post.id));
        return [...(current ?? []), ...mapped.filter((post) => !seen.has(post.id))];
      });
    } catch {
      setPostsError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  // Real continue-learning for the rail: my lesson_progress -> lessons
  // -> published series, percent from real completed/total counts.
  useEffect(() => {
    if (!user) {
      setResume(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data: progress } = await supabase
          .from("lesson_progress")
          .select("lesson_id,status,started_at,completed_at")
          .eq("user_id", user.id)
          .order("started_at", { ascending: false })
          .limit(100);
        if (!progress?.length) return;
        const lessonIds = progress.map((row) => row.lesson_id);
        const { data: lessons } = await supabase
          .from("lessons")
          .select("id,series_id")
          .in("id", lessonIds)
          .eq("status", "published");
        if (!lessons?.length) return;
        const seriesOf = new Map(lessons.map((l) => [l.id, l.series_id]));
        const latestSeriesId = progress
          .map((row) => seriesOf.get(row.lesson_id))
          .find(Boolean);
        if (!latestSeriesId) return;
        const [{ data: series }, { data: allLessons }] = await Promise.all([
          supabase
            .from("content_series")
            .select("id,title")
            .eq("id", latestSeriesId)
            .eq("status", "published")
            .maybeSingle(),
          supabase
            .from("lessons")
            .select("id")
            .eq("series_id", latestSeriesId)
            .eq("status", "published"),
        ]);
        if (!series || cancelled) return;
        const total = allLessons?.length ?? 0;
        const lessonIdSet = new Set((allLessons ?? []).map((l) => l.id));
        const completed = progress.filter(
          (row) => lessonIdSet.has(row.lesson_id) && row.status === "completed",
        ).length;
        setResume({
          seriesId: series.id,
          title: series.title,
          percent: total ? Math.round((completed / total) * 100) : 0,
        });
      } catch {
        // Rail falls back to the honest empty learning card.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("jobs")
          .select("id,title,job_type,work_mode,location,created_at")
          .eq("status", "open")
          .order("created_at", { ascending: false })
          .limit(3);
        if (error) throw error;
        if (!cancelled) setJobs((data ?? []) as LatestJob[]);
      } catch {
        if (!cancelled) {
          setJobs([]);
          setJobsError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const otherProfiles = (profiles ?? []).filter(
    (profile) => profile.id !== ownProfile?.id,
  );
  const suggestionProfiles = otherProfiles.slice(0, 3);
  const mobileSuggestionProfiles = otherProfiles;
  const retry = () => window.location.reload();
  const errorBox = (onRetry: () => void) => (
    <div
      role="alert"
      className="mt-5 rounded-[18px] bg-coral-soft px-6 py-6 text-sm font-semibold leading-7 text-coral-text"
    >
      <p>{t("home.loadError")}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 min-h-11 rounded-full bg-true-black px-5 font-extrabold text-soft-white hover:bg-brand-solid"
      >
        {t("home.retry")}
      </button>
    </div>
  );

  const formatCards = [
    {
      icon: <PlaySeriesIcon />,
      title: t("home.seriesTitle"),
      text: t("home.seriesText"),
      style: "bg-lavender-soft",
      iconStyle: "bg-surface text-lavender-text",
      href: "/learn",
      cta: t("navbar.learn"),
    },
    {
      icon: <CarouselIcon />,
      title: t("home.carouselTitle"),
      text: t("home.carouselText"),
      style: "bg-info-soft",
      iconStyle: "bg-surface text-info-text",
      href: "/create",
      cta: t("navbar.create"),
    },
    {
      icon: <QuizIcon />,
      title: t("home.quizTitle"),
      text: t("home.quizText"),
      style: "bg-brand-soft",
      iconStyle: "bg-surface text-brand",
      href: "/learn",
      cta: t("navbar.learn"),
    },
    {
      icon: <PollIcon />,
      title: t("home.pollTitle"),
      text: t("home.pollText"),
      style: "bg-coral-soft",
      iconStyle: "bg-surface text-coral-text",
      href: "/learn",
      cta: t("navbar.learn"),
    },
  ];

  const categoryTiles = [
    { label: t("home.category1"), style: "bg-info-soft text-info-text" },
    { label: t("home.category2"), style: "bg-coral-soft text-coral-text" },
    { label: t("home.category3"), style: "bg-brand-soft text-brand" },
    { label: t("home.category4"), style: "bg-sand-soft text-sand-text" },
  ];

  return (
    <div className="px-4 pb-14 pt-6 sm:px-6 lg:px-7 lg:pb-12">
      <div className="mx-auto max-w-[1180px]">
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-9">
          {/* Central social feed */}
          <section aria-labelledby="home-feed-title" className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1
                  id="home-feed-title"
                  className="text-[28px] font-extrabold leading-[1.35] text-ink"
                >
                  {ownProfile?.full_name
                    ? `${t("home.greeting")}، ${ownProfile.full_name}`
                    : t("home.greeting")}
                </h1>
                <p className="mt-1 text-sm leading-7 text-ink-3">
                  {t("home.greetingSub")}
                </p>
              </div>
              <Link
                href="/create"
                className="inline-flex min-h-11 shrink-0 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("navbar.create")}
              </Link>
            </div>

            {/* Composer: static in flow, leads to the real create flow. */}
            <div className="mihni-rise mt-5 rounded-[16px] border border-line bg-surface p-4 shadow-card">
              <div className="flex items-center gap-3">
                <Avatar
                  src={ownProfile?.avatar_url ?? null}
                  name={ownProfile?.full_name || ownProfile?.username || "م"}
                  size={40}
                />
                <Link
                  href="/create"
                  className="flex min-h-12 min-w-0 flex-1 items-center truncate rounded-[12px] bg-canvas px-3 text-sm text-ink-3 ring-1 ring-transparent transition hover:ring-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:px-4"
                >
                  {t("home.composerPlaceholder")}
                </Link>
                <Link
                  href="/create"
                  className="flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[9px] bg-ink px-4 text-sm font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:px-5"
                >
                  {t("home.composerButton")}
                </Link>
              </div>
              <div className="mt-3 grid grid-cols-3 items-center gap-1 border-t border-line pt-3 sm:flex sm:flex-wrap">
                <Link
                  href="/create"
                  className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-1.5 whitespace-nowrap text-center text-[11px] font-bold leading-4 text-ink-2 transition hover:bg-info-soft hover:text-info-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:justify-start sm:px-3 sm:text-[13px]"
                >
                  <CarouselIcon className="hidden h-4 w-4 shrink-0 min-[430px]:block" />
                  {t("home.carouselTitle")}
                </Link>
                <Link
                  href="/learn"
                  className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-1.5 whitespace-nowrap text-center text-[11px] font-bold leading-4 text-ink-2 transition hover:bg-coral-soft hover:text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:justify-start sm:px-3 sm:text-[13px]"
                >
                  <PollIcon className="hidden h-4 w-4 shrink-0 min-[430px]:block" />
                  {t("home.pollTitle")}
                </Link>
                <Link
                  href="/learn"
                  className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-1.5 whitespace-nowrap text-center text-[11px] font-bold leading-4 text-ink-2 transition hover:bg-lavender-soft hover:text-lavender-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:justify-start sm:px-3 sm:text-[13px]"
                >
                  <PlaySeriesIcon className="hidden h-4 w-4 shrink-0 min-[430px]:block" />
                  {t("home.seriesTitle")}
                </Link>
                <span className="ms-auto hidden text-xs font-semibold text-ink-3 lg:inline">
                  {t("home.composerHint")}
                </span>
              </div>
            </div>

            {/* Professional Stories: real 24-hour image/text stories. */}
            <StoriesBar />

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label={t("home.feedsTitle")}
                className="mihni-segmented max-w-full overflow-x-auto"
              >
                {(
                  [
                    ["all", t("home.feedTabAll")],
                    ["following", t("profileSocial.following")],
                    ...(interests.topics.length ? [["interests", t("interests.basedOn")] as const] : []),
                    ["opportunities", t("home.feedTabOpportunities")],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={feedTab === value}
                    onClick={() => setFeedTab(value)}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {posts !== null && !postsError && (
                <span className="mihni-chip mihni-chip-neutral">
                  {new Intl.NumberFormat(
                    locale === "ar" ? "ar-EG" : "en",
                  ).format(posts.length)}{" "}
                  {t("home.postsLabel")}
                </span>
              )}
            </div>

            <div className={feedTab === "opportunities" ? "hidden" : undefined}>
              {postsError ? (
                errorBox(retry)
              ) : posts === null ? (
                <p
                  role="status"
                  className="mt-5 rounded-[18px] border border-line bg-surface px-6 py-8 text-ink-2"
                >
                  {t("home.feedLoading")}
                </p>
              ) : posts.length === 0 ? (
                <div className="mt-5 rounded-[18px] border border-line bg-surface px-6 py-10 text-center shadow-card">
                  <p className="text-lg font-extrabold text-ink">
                    {t("home.feedEmptyTitle")}
                  </p>
                  <p className="mx-auto mt-2 max-w-md leading-8 text-ink-2">
                    {t("home.feedEmpty")}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Link
                      href="/create"
                      className="inline-flex min-h-11 items-center rounded-[10px] bg-ink px-6 text-sm font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {t("home.createWork")}
                    </Link>
                    <Link
                      href="/explore"
                      className="inline-flex min-h-11 items-center rounded-[10px] bg-canvas px-6 text-sm font-extrabold text-ink ring-1 ring-line transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {t("home.feedEmptyDiscover")}
                    </Link>
                    <Link
                      href="/learn"
                      className="inline-flex min-h-11 items-center rounded-[10px] bg-lavender-soft px-6 text-sm font-extrabold text-lavender-text transition hover:bg-info-soft hover:text-info-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {t("home.feedEmptyLearn")}
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="mt-5 space-y-5">
                  {posts.map((post, index) => (
                    <li
                      key={post.id}
                      style={{ animationDelay: `${Math.min(index, 7) * 80}ms` }}
                      className={`mihni-rise mihni-card rounded-[20px] p-5 shadow-card sm:p-6 ${postSurface(post.media.length > 0)}`}
                    >
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/pro/${post.authorUsername}`}
                          className="flex min-w-0 items-center gap-3 rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                          <Avatar
                            src={post.authorAvatar}
                            name={post.authorName}
                            size={44}
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-[15px] font-extrabold text-ink">
                              {post.authorName}
                            </span>
                            <time
                              dateTime={post.created_at}
                              className="block text-xs font-semibold text-ink-3"
                            >
                              {formatDate(locale, post.created_at)}
                            </time>
                          </span>
                        </Link>
                        <span
                          className={`mihni-chip ms-auto shrink-0 ${post.media.length > 0 ? "mihni-chip-blue" : "mihni-chip-jade"}`}
                        >
                          {t("home.postBadge")}
                        </span>
                      </div>
                      <p
                        dir="auto"
                        className="mt-4 whitespace-pre-wrap text-[15px] leading-8 text-ink"
                      >
                        {post.body}
                      </p>
                      <PostMediaCarousel items={post.media} />
                      <PostOwnerControls
                        postId={post.id}
                        authorId={post.authorId}
                        body={post.body}
                        onEdited={(nextBody) =>
                          setPosts(
                            (current) =>
                              current?.map((item) =>
                                item.id === post.id
                                  ? { ...item, body: nextBody }
                                  : item,
                              ) ?? current,
                          )
                        }
                        onDeleted={() =>
                          setPosts(
                            (current) =>
                              current?.filter((item) => item.id !== post.id) ??
                              current,
                          )
                        }
                      />
                      <PostSocialBar
                        postId={post.id}
                        authorId={post.authorId}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {hasMorePosts && posts !== null && posts.length > 0 && (
                <div className="mt-6 text-center">
                  <button
                    type="button"
                    onClick={loadMorePosts}
                    disabled={loadingMore}
                    className="min-h-11 rounded-[10px] bg-surface px-6 text-sm font-extrabold text-ink ring-1 ring-line transition hover:bg-canvas disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {loadingMore ? t("home.feedLoading") : t("profileSocial.loadMore")}
                  </button>
                </div>
              )}
            </div>

            {(jobs === null ||
              jobsError ||
              jobs.length > 0 ||
              feedTab === "opportunities") && (
              <section
                aria-labelledby="home-jobs-title"
                className={`mt-10 ${jobs && jobs.length > 0 ? "" : "hidden lg:block"} ${feedTab === "following" ? "hidden" : ""}`}
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-sand-text">
                      {t("home.jobsLabel")}
                    </p>
                    <h2
                      id="home-jobs-title"
                      className="mt-1 text-xl font-extrabold text-ink"
                    >
                      {t("home.jobsTitle")}
                    </h2>
                  </div>
                  <Link
                    href="/opportunities"
                    className="text-sm font-extrabold text-ink-2 hover:text-ink hover:underline"
                  >
                    {t("home.jobsViewAll")}
                  </Link>
                </div>
                {jobsError ? (
                  errorBox(retry)
                ) : jobs === null ? (
                  <p
                    role="status"
                    className="mt-4 rounded-[18px] border border-line bg-surface px-6 py-6 text-ink-2"
                  >
                    {t("home.jobsLoading")}
                  </p>
                ) : jobs.length === 0 ? (
                  <p className="mt-4 rounded-[18px] border border-line bg-surface px-6 py-6 text-ink-2">
                    {t("home.jobsEmpty")}
                  </p>
                ) : (
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {jobs.map((job, index) => (
                      <li key={job.id}>
                        <Link
                          href={`/opportunities/${job.id}`}
                          style={{
                            animationDelay: `${Math.min(index, 7) * 70}ms`,
                          }}
                          className="mihni-rise mihni-card flex h-full min-h-24 flex-col justify-between rounded-[18px] bg-sand-soft p-4 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:min-h-28 sm:p-5"
                        >
                          <span className="line-clamp-2 block font-extrabold leading-7 text-ink">
                            {job.title}
                          </span>
                          <span className="mt-2 block text-sm font-semibold text-ink-2">
                            {job.location && (
                              <>
                                <bdi>{job.location}</bdi>
                                {" · "}
                              </>
                            )}
                            <time dateTime={job.created_at}>
                              <bdi>{formatDate(locale, job.created_at)}</bdi>
                            </time>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* Real learning/social formats: every card opens a live surface. */}
            <section aria-labelledby="home-formats-title" className="mt-10">
              <h2
                id="home-formats-title"
                className="text-xl font-extrabold text-ink"
              >
                {t("home.formatsTitle")}
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-3">
                {formatCards.map((item) => (
                  <li key={item.title}>
                    <Link
                      href={item.href}
                      className={`block h-full rounded-[18px] p-4 transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${item.style}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${item.iconStyle}`}
                      >
                        {item.icon}
                      </span>
                      <h3 className="mt-3 text-sm font-extrabold text-ink">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-[13px] leading-6 text-ink-2">
                        {item.text}
                      </p>
                      <span className="mihni-chip mihni-chip-neutral mt-3 bg-surface">
                        {item.cta}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </section>

          {/* End rail: learning entry, real suggestions, category tiles. */}
          <aside className="hidden xl:block">
            <div className="sticky top-[calc(64px+1.5rem)] max-h-[calc(100vh-64px-3rem)] space-y-7 overflow-y-auto pe-1 pb-2">
              <section
                aria-labelledby="home-learning-title"
                className="rounded-[18px] bg-brand-soft p-5"
              >
                <span className="mihni-chip mihni-chip-jade">
                  {t("home.learningTitle")}
                </span>
                <h2
                  id="home-learning-title"
                  className="mt-3 text-[17px] font-extrabold leading-7 text-ink"
                >
                  {resume ? resume.title : t("home.learningEmptyTitle")}
                </h2>
                {resume ? (
                  <>
                    <div
                      className="mihni-progress mt-3"
                      role="progressbar"
                      aria-valuenow={resume.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={t("home.learningTitle")}
                    >
                      <span style={{ width: `${resume.percent}%` }} />
                    </div>
                    <p className="mt-2 text-[13px] font-bold text-brand">
                      {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en").format(resume.percent)}%
                    </p>
                  </>
                ) : (
                  <p className="mt-1.5 text-[13px] leading-7 text-ink-2">
                    {t("home.learningEmptyText")}
                  </p>
                )}
                <Link
                  href={resume ? `/learn/${resume.seriesId}` : "/learn"}
                  className="mt-4 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {t("home.learningCta")}
                </Link>
              </section>

              <section aria-labelledby="home-suggestions-title">
                <div className="flex items-center justify-between gap-3">
                  <h2
                    id="home-suggestions-title"
                    className="text-[15px] font-extrabold text-ink"
                  >
                    {t("home.suggestionsTitle")}
                  </h2>
                  <Link
                    href="/discover"
                    className="text-[13px] font-extrabold text-ink-2 hover:text-ink hover:underline"
                  >
                    {t("home.availableViewAll")}
                  </Link>
                </div>
                {profilesError ? (
                  <span className="hidden" />
                ) : profiles === null ? (
                  <p role="status" className="mt-4 text-sm text-ink-2">
                    {t("home.availableLoading")}
                  </p>
                ) : suggestionProfiles.length === 0 ? (
                  <p className="mt-4 rounded-[18px] border border-line bg-surface px-5 py-5 text-sm leading-7 text-ink-2">
                    {t("home.suggestionsEmpty")}
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {suggestionProfiles.map((profile) => {
                      const { visible, remaining } = splitVisibleSkills(
                        profile.skills,
                      );
                      return (
                        <li key={profile.id}>
                          <Link
                            href={`/pro/${profile.username}`}
                            className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3 transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                          >
                            <Avatar
                              src={profile.avatar_url}
                              name={profile.full_name || profile.username}
                              size={40}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-extrabold text-ink">
                                {profile.full_name || profile.username}
                              </span>
                              <span className="block truncate text-xs font-semibold text-ink-3">
                                {profile.headline ||
                                  profile.location ||
                                  visible.join(" · ")}
                                {remaining > 0 ? ` +${remaining}` : ""}
                              </span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby="home-recommendations-title">
                <h2
                  id="home-recommendations-title"
                  className="text-[15px] font-extrabold text-ink"
                >
                  {t("home.recommendationsTitle")}
                </h2>
                <ul className="mt-3 grid grid-cols-2 gap-3">
                  {categoryTiles.map((tile, index) => (
                    <li key={tile.label}>
                      <Link
                        href={`/explore?q=${encodeURIComponent(tile.label)}`}
                        style={{ animationDelay: `${index * 70}ms` }}
                        className={`mihni-rise flex min-h-[92px] items-center justify-center rounded-[16px] p-3 text-center text-sm font-extrabold transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${tile.style}`}
                      >
                        {tile.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-[18px] border border-dashed border-line-strong bg-surface p-5 text-center">
                <p className="font-extrabold text-ink">
                  {t("home.nextStepTitle")}
                </p>
                <p className="mt-1.5 text-[13px] leading-7 text-ink-2">
                  {t("home.nextStepText")}
                </p>
                <Link
                  href={signedIn ? "/create" : "/signup"}
                  className="mt-4 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {signedIn ? t("home.createWork") : t("home.joinCommunity")}
                </Link>
              </section>
            </div>
          </aside>
        </div>

        {/* Mobile/tablet real suggestions below the feed. */}
        {(profiles === null ||
          profilesError ||
          mobileSuggestionProfiles.length > 0) && (
          <section
            aria-labelledby="home-mobile-suggestions"
            className="mt-10 xl:hidden"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="home-mobile-suggestions"
                className="text-xl font-extrabold text-ink"
              >
                {t("home.suggestionsTitle")}
              </h2>
              <Link
                href="/discover"
                className="text-sm font-extrabold text-ink-2 hover:text-ink hover:underline"
              >
                {t("home.availableViewAll")}
              </Link>
            </div>
            {profilesError ? (
              <span className="hidden" />
            ) : profiles === null ? (
              <p role="status" className="mt-4 text-ink-2">
                {t("home.availableLoading")}
              </p>
            ) : (
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {mobileSuggestionProfiles.map((profile, index) => {
                  const { visible, remaining } = splitVisibleSkills(
                    profile.skills,
                  );
                  return (
                    <li key={profile.id}>
                      <Link
                        href={`/pro/${profile.username}`}
                        className="mihni-card block h-full rounded-[18px] bg-surface p-5 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        style={{
                          animationDelay: `${Math.min(index, 7) * 60}ms`,
                        }}
                      >
                        <span className="flex items-center gap-3">
                          <Avatar
                            src={profile.avatar_url}
                            name={profile.full_name || profile.username}
                            size={48}
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-extrabold text-ink">
                              {profile.full_name || profile.username}
                            </span>
                            {profile.location && (
                              <span className="block truncate text-sm font-semibold text-ink-3">
                                {profile.location}
                              </span>
                            )}
                          </span>
                        </span>
                        {profile.headline && (
                          <span className="mt-3 block text-sm leading-7 text-ink-2">
                            {profile.headline}
                          </span>
                        )}
                        {visible.length > 0 && (
                          <span className="mt-3 flex flex-wrap gap-1.5">
                            {visible.map((skill) => (
                              <span
                                key={skill}
                                className="mihni-chip mihni-chip-blue"
                              >
                                {skill}
                              </span>
                            ))}
                            {remaining > 0 && (
                              <span className="mihni-chip mihni-chip-neutral">
                                +{remaining}
                              </span>
                            )}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

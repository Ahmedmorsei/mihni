"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { splitVisibleSkills } from "@/lib/discover";
import { avatarInitial } from "@/lib/avatarInitial";
import { BookIcon, CarouselIcon, PlaySeriesIcon, PollIcon, QuizIcon } from "@/components/icons";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import StoriesBar from "@/components/StoriesBar";
import PostOwnerControls from "@/components/PostOwnerControls";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";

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

type OwnProfile = { id?: string; full_name: string | null; username: string | null; avatar_url: string | null; headline: string | null };

type LatestJob = {
  id: string;
  title: string;
  job_type: string;
  work_mode: string;
  location: string | null;
  created_at: string;
};

// One calm card surface everywhere; colour appears only as a single
// small semantic touch (badge, icon, avatar) per card.
const cardSurface = "bg-surface";

function Avatar({ src, name, size = 48 }: { src: string | null; name: string; size?: number }) {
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
  const [ownProfile, setOwnProfile] = useState<OwnProfile | null | undefined>(undefined);
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [feedTab, setFeedTab] = useState<"all" | "posts" | "opportunities">("all");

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
            .in("profile_id", rows.map((row) => row.id));
          if (assignmentsError) throw assignmentsError;
          const skillIds = Array.from(new Set((assignments ?? []).map((a) => a.skill_id)));
          const namesById = new Map<string, string>();
          if (skillIds.length) {
            const { data: skills, error: skillsError } = await supabase
              .from("skills")
              .select("id,name")
              .in("id", skillIds);
            if (skillsError) throw skillsError;
            for (const skill of skills ?? []) namesById.set(skill.id, skill.name);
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
          setProfiles(rows.map((row) => ({ ...row, skills: skillsByProfile.get(row.id) ?? [] })));
        }
      } catch {
        if (!cancelled) { setProfiles([]); setProfilesError(true); }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("posts")
          .select("id,author_id,body,created_at")
          .order("created_at", { ascending: false })
          .limit(6);
        if (error) throw error;
        const rows = data ?? [];
        if (!rows.length) {
          if (!cancelled) setPosts([]);
          return;
        }
        const authorIds = Array.from(new Set(rows.map((row) => row.author_id)));
        const { data: authors, error: authorsError } = await supabase
          .from("profiles")
          .select("id,full_name,username,avatar_url")
          .in("id", authorIds)
          .not("username", "is", null);
        if (authorsError) throw authorsError;
        const byId = new Map((authors ?? []).map((a) => [a.id, a]));
        const mapped = rows.flatMap((row) => {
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
              media: [],
            },
          ];
        });
        // Media is additive: if post_media/signed URLs fail (e.g. before
        // the alt_text migration lands on Test) posts still render.
        const { byPost } = await fetchPostMedia(supabase, mapped.map((post) => post.id));
        if (!cancelled) {
          setPosts(mapped.map((post) => ({ ...post, media: byPost.get(post.id) ?? [] })));
        }
      } catch {
        if (!cancelled) { setPosts([]); setPostsError(true); }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
        if (!cancelled) { setJobs([]); setJobsError(true); }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (cancelled) return;
      setSignedIn(Boolean(auth.user));
      if (!auth.user) { setOwnProfile(null); return; }
      const { data, error } = await supabase.from("profiles").select("id,full_name,username,avatar_url,headline").eq("id", auth.user.id).maybeSingle();
      if (!cancelled) setOwnProfile(error ? { id: auth.user.id, full_name: null, username: null, avatar_url: null, headline: null } : ((data as OwnProfile | null) ?? { id: auth.user.id, full_name: null, username: null, avatar_url: null, headline: null }));
    };
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => load());
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  const otherProfiles = (profiles ?? []).filter((profile) => profile.id !== ownProfile?.id);
  const suggestionProfiles = otherProfiles.slice(0, 3);
  const mobileSuggestionProfiles = otherProfiles;
  const retry = () => window.location.reload();
  const errorBox = (onRetry: () => void) => (
    <div role="alert" className="mt-5 rounded-[1.25rem] bg-coral-soft px-6 py-6 text-sm font-semibold leading-7 text-coral-text">
      <p>{t("home.loadError")}</p>
      <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-full bg-true-black px-5 font-extrabold text-soft-white hover:bg-brand-solid">{t("home.retry")}</button>
    </div>
  );

  const sideLinks = [
    [t("navbar.home"), "/", true],
    [t("navbar.explore"), "/explore", false],
    [t("navbar.create"), "/create", false],
    [t("navbar.learn"), "/learn", false],
    [t("navbar.messages"), "/messages", false],
    [t("navbar.opportunities"), "/opportunities", false],
    [t("navbar.services"), "/services", false],
    [t("navbar.requests"), "/requests", false],
    [t("navbar.profile"), "/profile", false],
  ] as const;

  return (
    <div className="px-4 pb-20 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pb-12">
      <div className="mx-auto max-w-7xl lg:max-w-[1500px]">
        <div className="grid gap-8 lg:grid-cols-[215px_minmax(0,1fr)] lg:gap-7 xl:grid-cols-[240px_minmax(0,1fr)_285px] xl:gap-9">
          {/* Logical start sidebar: right in Arabic RTL, left in English LTR. */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pe-1 pb-2">
              <div className="text-center">
                {ownProfile === undefined ? (<p role="status" className="py-10 text-sm text-ink-2">{t("home.availableLoading")}</p>) : ownProfile ? (
                  <Link href={ownProfile.username ? `/pro/${ownProfile.username}` : "/profile"} className="block rounded-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                    <span className="mx-auto block w-fit rounded-full bg-brand-solid p-1.5">
                      <Avatar src={ownProfile.avatar_url} name={ownProfile.full_name || ownProfile.username || "م"} size={76} />
                    </span>
                    <h2 className="mt-4 text-xl font-extrabold">{ownProfile.full_name || ownProfile.username || t("home.sidebarTitle")}</h2>
                    {ownProfile.username && <p dir="ltr" className="mt-1 text-sm font-bold text-ink-2">@{ownProfile.username}</p>}
                    <p className="mx-auto mt-2 max-w-[210px] text-sm leading-6 text-ink-2">{ownProfile.username ? (ownProfile.headline || t("home.sidebarSignedText")) : t("home.completeProfile")}</p>
                  </Link>
                ) : (
                  <>
                    <span aria-hidden="true" className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand-solid text-3xl font-extrabold text-white ring-8 ring-canvas">م</span>
                    <h2 className="mt-4 text-xl font-extrabold">{t("home.sidebarTitle")}</h2>
                    <p className="mx-auto mt-2 max-w-[210px] text-sm leading-6 text-ink-2">{t("home.sidebarText")}</p>
                  </>
                )}
              </div>
              <nav aria-label={t("navbar.sidebarLabel")} className="mt-7 space-y-2">
                {sideLinks.map(([label, href, active]) => (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-full px-5 font-bold transition ${
                      active
                        ? "bg-true-black text-soft-white shadow-md"
                        : "text-gray-700 hover:bg-surface hover:text-true-black dark:text-gray-200 dark:hover:bg-surface dark:hover:text-ink"
                    }`}
                  >
                    <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${active ? "bg-brand-solid" : "bg-line-strong"}`} />
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="mt-8 rounded-panel border-2 border-dashed border-line bg-surface p-6 text-center">
                <p className="font-extrabold">{t("home.nextStepTitle")}</p>
                <p className="mt-2 text-sm leading-6 text-ink-2">{t("home.nextStepText")}</p>
                <Link href={signedIn ? "/create" : "/signup"} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-true-black px-5 font-bold text-soft-white hover:bg-brand-solid">
                  {signedIn ? t("home.createWork") : t("home.joinCommunity")}
                </Link>
              </div>
            </div>
          </aside>

          {/* Central visual feed */}
          <section aria-labelledby="home-feed-title" className="min-w-0">
            <p className="inline-flex rounded-full bg-brand-soft px-5 py-2 text-sm font-extrabold text-brand">
              {t("home.communityLabel")}
            </p>
            <h1 className="mt-4 max-w-2xl text-4xl font-extrabold leading-[1.3] sm:text-5xl sm:leading-[1.25]">
              {t("home.titleLead")}{" "}
              <span className="underline decoration-brand decoration-4 underline-offset-[10px] [text-decoration-skip-ink:auto]">{t("home.titleHighlight")}</span>
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-ink-2">{t("home.description")}</p>

            <form action="/explore" method="get" role="search" className="mt-8 flex flex-col gap-2 rounded-[1.25rem] bg-surface p-2.5 shadow-card ring-1 ring-line focus-within:ring-2 focus-within:ring-brand sm:flex-row sm:items-center sm:rounded-full">
              <label htmlFor="home-search" className="sr-only">{t("home.searchLabel")}</label>
              <input
                id="home-search"
                name="q"
                type="search"
                enterKeyHint="search"
                placeholder={t("home.searchPlaceholder")}
                className="min-h-12 flex-1 rounded-full bg-transparent px-5 text-base outline-none placeholder:text-ink-2 focus:ring-2 focus:ring-brand"
              />
              <button type="submit" className="min-h-12 rounded-full bg-ink px-8 font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {t("home.searchButton")}
              </button>
            </form>

            <nav aria-label={t("home.quickLinksLabel")} className="mt-4 flex flex-wrap gap-2">
              <Link href="/opportunities" className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t("navbar.opportunities")}</Link>
              <Link href="/services" className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t("navbar.services")}</Link>
              <Link href="/requests" className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t("navbar.requests")}</Link>
            </nav>

            {/* Professional Stories: real 24-hour image/text stories. */}
            <StoriesBar />

            {/* Learning entry: real series/quizzes/polls live under /learn. */}
            <section aria-labelledby="home-learning-title" className="mt-7 rounded-[1.25rem] bg-surface p-5 shadow-card ring-1 ring-line sm:p-6">
              <div className="flex items-start gap-4">
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-lavender-soft text-lavender-text">
                  <BookIcon />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-gray-700 dark:text-gray-200">{t("home.learningTitle")}</p>
                  <h2 id="home-learning-title" className="mt-1 text-xl font-extrabold">{t("home.learningEmptyTitle")}</h2>
                  <p className="mt-2 leading-7 text-ink-2">{t("home.learningEmptyText")}</p>
                  <Link href="/learn" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-canvas px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink">
                    {t("home.learningCta")}
                  </Link>
                </div>
              </div>
            </section>

            <div className="mt-10 hidden flex-wrap items-center justify-between gap-4 lg:flex">
              <h2 className="text-3xl font-extrabold">{t("home.feedsTitle")}</h2>
              <div role="group" aria-label={t("home.feedsTitle")} className="flex rounded-full bg-surface p-1 ring-1 ring-line">
                {([["all", t("home.feedTabAll")], ["posts", t("home.feedTabPosts")], ["opportunities", t("home.feedTabOpportunities")]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={feedTab === value} onClick={() => setFeedTab(value)} className={`min-h-11 rounded-full px-4 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${feedTab === value ? "bg-true-black text-soft-white shadow" : "text-ink-2 hover:text-true-black"}`}>{label}</button>
                ))}
              </div>
            </div>
            <div className={`mt-6 flex flex-wrap items-end justify-between gap-3 ${feedTab === "opportunities" ? "lg:hidden" : ""}`}>
              <div>
                <p className="text-sm font-extrabold text-gray-700 dark:text-gray-200">{t("home.postsLabel")}</p>
                <h2 id="feed" className="mt-1 text-3xl font-extrabold">{t("home.feedTitle")}</h2>
              </div>
              <Link href="/create" className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-extrabold text-on-ink hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {t("home.createWork")}
              </Link>
            </div>

            <div className={feedTab === "opportunities" ? "lg:hidden" : undefined}>{postsError ? errorBox(retry) : posts === null ? (
              <p role="status" className="mt-7 rounded-[1.25rem] bg-surface px-7 py-8 text-ink-2 ring-1 ring-line">{t("home.feedLoading")}</p>
            ) : posts.length === 0 ? (
              <div className="mt-7 rounded-[1.25rem] bg-surface px-8 py-10 text-center shadow-card ring-1 ring-line">
                <p className="text-xl font-extrabold">{t("home.feedEmptyTitle")}</p>
                <p className="mx-auto mt-2 max-w-md leading-8 text-gray-700 dark:text-gray-200">{t("home.feedEmpty")}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Link href="/create" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-6 font-bold text-on-ink transition hover:bg-brand-solid hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                    {t("home.createWork")}
                  </Link>
                  <Link href="/explore" className="inline-flex min-h-11 items-center rounded-full bg-surface px-6 font-extrabold text-true-black ring-1 ring-border-light transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-night-raised dark:text-ink">
                    {t("home.feedEmptyDiscover")}
                  </Link>
                  <Link href="/learn" className="inline-flex min-h-11 items-center rounded-full bg-surface px-6 font-extrabold text-true-black ring-1 ring-border-light transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-night-raised dark:text-ink">
                    {t("home.feedEmptyLearn")}
                  </Link>
                </div>
              </div>
            ) : (
              <ul className={`mt-7 space-y-7 ${feedTab === "opportunities" ? "lg:hidden" : ""}`}>
                {posts.map((post, index) => (
                  <li key={post.id} style={{ animationDelay: `${Math.min(index, 7) * 80}ms` }} className={`mihni-rise mihni-card min-h-48 rounded-[1.25rem] p-7 shadow-card sm:min-h-56 sm:p-9 ${cardSurface}`}>
                    <Link href={`/pro/${post.authorUsername}`} className="flex items-center gap-3 rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      <Avatar src={post.authorAvatar} name={post.authorName} size={56} />
                      <span className="min-w-0">
                        <span className="block truncate font-extrabold">{post.authorName}</span>
                        <time dateTime={post.created_at} className="block text-xs font-semibold text-ink-2">
                          {formatDate(locale, post.created_at)}
                        </time>
                      </span>
                      <span className="ms-auto shrink-0 rounded-full bg-brand-soft px-3 py-1 text-xs font-extrabold text-brand">{t("home.postBadge")}</span>
                    </Link>
                    <p dir="auto" className="mt-6 whitespace-pre-wrap text-lg leading-9 text-gray-800 dark:text-gray-100">{post.body}</p>
                    <PostMediaCarousel items={post.media} />
                    <PostOwnerControls
                      postId={post.id}
                      authorId={post.authorId}
                      body={post.body}
                      onEdited={(nextBody) =>
                        setPosts((current) =>
                          current?.map((item) => (item.id === post.id ? { ...item, body: nextBody } : item)) ?? current
                        )
                      }
                      onDeleted={() =>
                        setPosts((current) => current?.filter((item) => item.id !== post.id) ?? current)
                      }
                    />
                    <PostSocialBar postId={post.id} authorId={post.authorId} />
                    <Link href={`/pro/${post.authorUsername}`} className="mt-5 inline-flex min-h-12 items-center rounded-full bg-canvas px-5 text-sm font-extrabold text-true-black ring-1 ring-line hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      {t("home.viewAuthor")}
                    </Link>
                  </li>
                ))}
              </ul>
            )}</div>

            {/* Composer: static in flow on mobile so it never covers feed content; sticky only on lg. Leads to the real create flow. */}
            <div className="mihni-rise z-20 mt-9 lg:sticky rounded-[1.25rem] border border-line bg-surface p-3 shadow-panel lg:bottom-5">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black sm:flex">م</span>
                <Link href="/create" className="flex min-h-12 flex-1 items-center rounded-full bg-canvas px-5 text-ink-2 ring-1 ring-line transition hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  {t("home.composerPlaceholder")}
                </Link>
                <Link href="/create" className="flex min-h-12 shrink-0 items-center rounded-full bg-true-black px-6 font-extrabold text-on-ink transition hover:bg-brand-solid hover:text-white active:scale-95">
                  {t("home.composerButton")}
                </Link>
              </div>
              <p className="mt-2 px-2 text-xs font-semibold text-ink-2">{t("home.composerHint")}</p>
            </div>

            {(jobs === null || jobsError || jobs.length > 0 || feedTab === "opportunities") && (
              <section aria-labelledby="home-jobs-title" className={`mt-12 ${jobs && jobs.length > 0 ? "" : "hidden lg:block"} ${feedTab === "posts" ? "lg:hidden" : ""}`}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-gray-700 dark:text-gray-200">{t("home.jobsLabel")}</p>
                    <h2 id="home-jobs-title" className="mt-1 text-2xl font-extrabold">{t("home.jobsTitle")}</h2>
                  </div>
                  <Link href="/opportunities" className="text-sm font-extrabold text-gray-700 dark:text-gray-200 hover:underline">{t("home.jobsViewAll")}</Link>
                </div>
                {jobsError ? errorBox(retry) : jobs === null ? <p role="status" className="mt-6 rounded-[1.25rem] bg-surface px-6 py-6 text-ink-2 ring-1 ring-line">{t("home.jobsLoading")}</p> : jobs.length === 0 ? <p className="mt-6 rounded-[1.25rem] bg-surface px-6 py-6 text-ink-2 ring-1 ring-line">{t("home.jobsEmpty")}</p> : (
                <ul className="mt-6 grid gap-5 sm:grid-cols-3">
                  {jobs.map((job, index) => (
                    <li key={job.id}>
                      <Link href={`/opportunities/${job.id}`} style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }} className={`block h-full min-h-44 mihni-rise mihni-card rounded-[1.25rem] p-7 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${cardSurface}`}>
                        <span className="block font-extrabold leading-7">{job.title}</span>
                        <span className="mt-2 block text-sm font-semibold text-ink-2">
                          {job.location && <><bdi>{job.location}</bdi>{" · "}</>}
                          <time dateTime={job.created_at}><bdi>{formatDate(locale, job.created_at)}</bdi></time>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>)}
              </section>
            )}
            {/* Real learning/social formats: every card opens a live surface. */}
            <section aria-labelledby="home-formats-title" className="mt-12">
              <h2 id="home-formats-title" className="text-2xl font-extrabold">{t("home.formatsTitle")}</h2>
              <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { icon: <PlaySeriesIcon />, title: t("home.seriesTitle"), text: t("home.seriesText"), style: "bg-surface ring-1 ring-line", href: "/learn", cta: t("navbar.learn") },
                  { icon: <CarouselIcon />, title: t("home.carouselTitle"), text: t("home.carouselText"), style: "bg-surface ring-1 ring-line", href: "/create", cta: t("navbar.create") },
                  { icon: <QuizIcon />, title: t("home.quizTitle"), text: t("home.quizText"), style: "bg-surface ring-1 ring-line", href: "/learn", cta: t("navbar.learn") },
                  { icon: <PollIcon />, title: t("home.pollTitle"), text: t("home.pollText"), style: "bg-surface ring-1 ring-line", href: "/learn", cta: t("navbar.learn") },
                ].map((item) => (
                  <li key={item.title}>
                    <Link href={item.href} className={`block h-full rounded-[1.25rem] p-3.5 transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${item.style}`}>
                      <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-brand">{item.icon}</span>
                      <h3 className="mt-3 text-sm font-extrabold">{item.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-ink-2">{item.text}</p>
                      <span className="mt-2 inline-block rounded-full bg-canvas px-2.5 py-0.5 text-xs font-extrabold text-gray-700 ring-1 ring-border-light dark:bg-canvas dark:text-gray-200">{item.cta}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </section>

          {/* End rail: real suggestions and recommendations. */}
          <aside className="hidden xl:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] space-y-8 overflow-y-auto pe-1 pb-2">
              <section aria-labelledby="home-suggestions-title">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="home-suggestions-title" className="text-xl font-extrabold">{t("home.suggestionsTitle")}</h2>
                  <Link href="/discover" className="text-sm font-extrabold text-gray-700 dark:text-gray-200 hover:underline">{t("home.availableViewAll")}</Link>
                </div>
                {profilesError ? <span className="hidden" /> : profiles === null ? (
                  <p role="status" className="mt-4 text-sm text-ink-2">{t("home.availableLoading")}</p>
                ) : suggestionProfiles.length === 0 ? (
                  <p className="mt-5 rounded-[1.25rem] bg-surface px-6 py-6 text-sm leading-7 text-ink-2 ring-1 ring-line">{t("home.suggestionsEmpty")}</p>
                ) : (
                  <ul className="mt-5 space-y-4">
                    {suggestionProfiles.map((profile) => {
                      const { visible, remaining } = splitVisibleSkills(profile.skills);
                      return (
                        <li key={profile.id}>
                          <Link href={`/pro/${profile.username}`} className="flex items-center gap-3 rounded-[1.25rem] bg-surface p-4 ring-1 ring-border-light transition hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:ring-line">
                            <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={48} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-extrabold">{profile.full_name || profile.username}</span>
                              <span className="block truncate text-xs font-semibold text-ink-2">
                                {profile.headline || profile.location || visible.join(" · ")}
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
                <h2 id="home-recommendations-title" className="text-xl font-extrabold">{t("home.recommendationsTitle")}</h2>
                <ul className="mt-5 flex flex-wrap gap-4">
                  {[1, 2, 3, 4].map((category, index) => (
                    <li key={category}>
                      <Link href={`/explore?q=${encodeURIComponent(t(`home.category${category}`))}`} style={{ animationDelay: `${index * 70}ms` }} className={`flex h-24 w-24 items-center justify-center mihni-rise mihni-card rounded-full p-3 text-center text-sm font-extrabold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand bg-surface ring-1 ring-line hover:text-brand`}>
                        {t(`home.category${category}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </aside>
        </div>

        {/* Mobile/tablet real suggestions below the feed. */}
        {(profiles === null || profilesError || mobileSuggestionProfiles.length > 0) && (
        <section aria-labelledby="home-mobile-suggestions" className="mt-12 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-mobile-suggestions" className="text-2xl font-extrabold">{t("home.suggestionsTitle")}</h2>
            <Link href="/discover" className="text-sm font-extrabold text-gray-700 dark:text-gray-200 hover:underline">{t("home.availableViewAll")}</Link>
          </div>
          {profilesError ? <span className="hidden" /> : profiles === null ? (
            <p role="status" className="mt-4 text-ink-2">{t("home.availableLoading")}</p>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2">
              {mobileSuggestionProfiles.map((profile, index) => {
                const { visible, remaining } = splitVisibleSkills(profile.skills);
                return (
                  <li key={profile.id}>
                    <Link href={`/pro/${profile.username}`} className={`mihni-card block h-full min-h-44 rounded-[1.25rem] p-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${cardSurface}`}>
                      <span className="flex items-center gap-3">
                        <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={52} />
                        <span className="min-w-0">
                          <span className="block truncate font-extrabold">{profile.full_name || profile.username}</span>
                          {profile.location && <span className="block truncate text-sm font-semibold text-ink-2">{profile.location}</span>}
                        </span>
                      </span>
                      {profile.headline && <span className="mt-3 block text-sm leading-7 text-gray-700 dark:text-gray-200">{profile.headline}</span>}
                      {visible.length > 0 && (
                        <span className="mt-3 flex flex-wrap gap-1.5">
                          {visible.map((skill) => (
                            <span key={skill} className="rounded-full bg-canvas px-2.5 py-1 text-xs font-bold text-true-black ring-1 ring-line">{skill}</span>
                          ))}
                          {remaining > 0 && <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-bold text-true-black ring-1 ring-line">+{remaining}</span>}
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

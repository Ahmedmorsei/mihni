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

const pastelCards = [
  "bg-ref-sky dark:bg-primary/15",
  "bg-ref-cream dark:bg-coral/10",
  "bg-ref-lavender dark:bg-purple/15",
  "bg-ref-mint dark:bg-turquoise/10",
];

const categoryStyles = [
  "bg-ref-sky text-true-black dark:bg-primary/20 dark:text-soft-white",
  "bg-ref-pink text-true-black dark:bg-coral/25 dark:text-soft-white",
  "bg-ref-purple text-true-black dark:bg-purple/25 dark:text-soft-white",
  "bg-ref-green text-true-black dark:bg-turquoise/20 dark:text-soft-white",
];

function Avatar({ src, name, size = 48 }: { src: string | null; name: string; size?: number }) {
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-full object-cover ring-4 ring-white dark:ring-night-raised"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender font-extrabold text-true-black ring-4 ring-white dark:ring-night-raised"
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
  const faceProfiles = otherProfiles.slice(0, 2);
  const suggestionProfiles = otherProfiles.slice(2, 5);
  const mobileStoryProfiles = otherProfiles.slice(0, 4);
  const mobileSuggestionProfiles = otherProfiles.slice(4);
  const retry = () => window.location.reload();
  const errorBox = (onRetry: () => void) => (
    <div role="alert" className="mt-5 rounded-[2.5rem] bg-pastel-pink px-6 py-6 text-sm font-semibold leading-7 text-true-black dark:bg-coral/20 dark:text-soft-white">
      <p>{t("home.loadError")}</p>
      <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-full bg-true-black px-5 font-extrabold text-soft-white hover:bg-feed-blue">{t("home.retry")}</button>
    </div>
  );

  const sideLinks = [
    [t("navbar.home"), "/", true],
    [t("navbar.messages"), "/messages", false],
    [t("navbar.discover"), "/discover", false],
    [t("navbar.opportunities"), "/opportunities", false],
    [t("navbar.services"), "/services", false],
    [t("navbar.requests"), "/requests", false],
    [t("navbar.profile"), "/profile", false],
  ] as const;

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className="relative overflow-hidden px-3 pb-20 pt-5 sm:px-6 sm:pt-8 bg-gradient-to-br from-ref-outer via-ref-outer-mid to-ref-outer-end lg:px-8 lg:pb-10 dark:lg:from-night dark:lg:via-night dark:lg:to-night">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 start-[8%] h-64 w-64 rounded-full bg-pastel-pink/60 blur-3xl dark:bg-coral/10" />
      <div aria-hidden="true" className="pointer-events-none absolute top-72 end-[4%] h-72 w-72 rounded-full bg-pastel-blue/70 blur-3xl dark:bg-primary/10" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-10 start-[35%] h-56 w-56 rounded-full bg-pastel-yellow/70 blur-3xl dark:bg-coral/10" />

      <div className="relative mx-auto max-w-7xl rounded-[3.25rem] border border-white/90 bg-white p-5 shadow-[0_24px_80px_rgba(80,72,58,0.10)] sm:p-8 lg:max-w-[1500px] lg:rounded-[3.75rem] lg:border-white lg:bg-white lg:p-8 lg:shadow-[0_28px_90px_rgba(70,85,110,0.22)] xl:p-10 dark:border-white/10 dark:bg-night-raised/90">
        <div className="grid gap-8 lg:grid-cols-[215px_minmax(0,1fr)] lg:gap-7 xl:grid-cols-[240px_minmax(0,1fr)_285px] xl:gap-9">
          {/* Logical start sidebar: right in Arabic RTL, left in English LTR. */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pe-1 pb-2">
              <div className="text-center">
                {ownProfile === undefined ? (<p role="status" className="py-10 text-sm text-gray-600">{t("home.availableLoading")}</p>) : ownProfile ? (
                  <Link href={ownProfile.username ? `/pro/${ownProfile.username}` : "/profile"} className="block rounded-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <span className="mx-auto block w-fit rounded-full bg-gradient-to-br from-ref-pink via-ref-purple to-pastel-sky p-1.5">
                      <Avatar src={ownProfile.avatar_url} name={ownProfile.full_name || ownProfile.username || "م"} size={76} />
                    </span>
                    <h2 className="mt-4 text-xl font-extrabold">{ownProfile.full_name || ownProfile.username || t("home.sidebarTitle")}</h2>
                    {ownProfile.username && <p dir="ltr" className="mt-1 text-sm font-bold text-gray-600">@{ownProfile.username}</p>}
                    <p className="mx-auto mt-2 max-w-[210px] text-sm leading-6 text-gray-600 dark:text-gray-300">{ownProfile.username ? (ownProfile.headline || t("home.sidebarSignedText")) : t("home.completeProfile")}</p>
                  </Link>
                ) : (
                  <>
                    <span aria-hidden="true" className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-ref-pink via-ref-purple to-pastel-sky text-3xl font-extrabold text-true-black ring-8 ring-canvas dark:ring-true-black">م</span>
                    <h2 className="mt-4 text-xl font-extrabold">{t("home.sidebarTitle")}</h2>
                    <p className="mx-auto mt-2 max-w-[210px] text-sm leading-6 text-gray-600 dark:text-gray-300">{t("home.sidebarText")}</p>
                  </>
                )}
              </div>
              <nav aria-label={t("navbar.label")} className="mt-7 space-y-2">
                {sideLinks.map(([label, href, active]) => (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-full px-5 font-bold transition ${
                      active
                        ? "bg-true-black text-soft-white shadow-md dark:bg-soft-white dark:text-true-black"
                        : "text-gray-700 hover:bg-pastel-blue hover:text-true-black dark:text-gray-200 dark:hover:bg-true-black dark:hover:text-soft-white"
                    }`}
                  >
                    <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${active ? "bg-pastel-sage" : "bg-pastel-rose"}`} />
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="mt-8 rounded-panel border-2 border-dashed border-pastel-violet/70 bg-pastel-lavender/70 p-6 text-center dark:bg-purple/15">
                <p className="font-extrabold">{t("home.nextStepTitle")}</p>
                <p className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">{t("home.nextStepText")}</p>
                <Link href={signedIn ? "/create" : "/signup"} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-true-black px-5 font-bold text-soft-white hover:bg-primary">
                  {signedIn ? t("home.createWork") : t("home.joinCommunity")}
                </Link>
              </div>
            </div>
          </aside>

          {/* Central visual feed */}
          <section aria-labelledby="home-feed-title" className="min-w-0">
            <p className="inline-flex rounded-full bg-pastel-mint px-5 py-2 text-sm font-extrabold text-true-black dark:bg-turquoise/20 dark:text-turquoise">
              {t("home.communityLabel")}
            </p>
            <h1 className="mt-4 max-w-2xl text-4xl font-extrabold leading-[1.3] sm:text-5xl sm:leading-[1.25]">
              {t("home.titleLead")}{" "}
              <span className="underline decoration-pastel-rose decoration-4 underline-offset-[10px] [text-decoration-skip-ink:auto]">{t("home.titleHighlight")}</span>
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-gray-600 dark:text-gray-300">{t("home.description")}</p>

            <form action="/discover" method="get" role="search" className="mt-8 flex flex-col gap-2 rounded-[2rem] bg-[#FFFCF4] p-2.5 shadow-inner ring-1 ring-border-light sm:flex-row sm:items-center sm:rounded-full dark:bg-true-black dark:ring-white/10">
              <label htmlFor="home-search" className="sr-only">{t("home.searchLabel")}</label>
              <input
                id="home-search"
                name="q"
                type="search"
                enterKeyHint="search"
                placeholder={t("home.searchPlaceholder")}
                className="min-h-12 flex-1 rounded-full bg-transparent px-5 text-base outline-none placeholder:text-gray-600 dark:placeholder:text-gray-300 focus:ring-2 focus:ring-primary"
              />
              <button type="submit" className="min-h-12 rounded-full bg-pastel-blue px-8 font-extrabold text-true-black ring-1 ring-feed-blue/40 transition hover:bg-ref-sky focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-feed-blue">
                {t("home.searchButton")}
              </button>
            </form>

            <nav aria-label={t("home.quickLinksLabel")} className="mt-4 flex flex-wrap gap-2">
              <Link href="/opportunities" className="inline-flex min-h-11 items-center rounded-full bg-pastel-yellow px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-ref-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{t("navbar.opportunities")}</Link>
              <Link href="/services" className="inline-flex min-h-11 items-center rounded-full bg-pastel-mint px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-ref-mint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{t("navbar.services")}</Link>
              <Link href="/requests" className="inline-flex min-h-11 items-center rounded-full bg-pastel-pink px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-ref-pink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{t("navbar.requests")}</Link>
            </nav>

            {/* Stories-like row: real published profiles only, honest empty state. */}
            <div className="mt-9 lg:hidden">
              <h2 className="font-extrabold">{t("home.storiesTitle")}</h2>
              {profilesError ? errorBox(retry) : profiles === null ? (
                <p role="status" className="mt-3 text-sm text-gray-600">{t("home.availableLoading")}</p>
              ) : mobileStoryProfiles.length === 0 ? (
                <p className="mt-3 rounded-soft bg-pastel-yellow px-5 py-4 text-sm text-gray-600 dark:bg-coral/15 dark:text-gray-300">{t("home.storiesEmpty")}</p>
              ) : (
                <ul className="mt-3 flex gap-4 overflow-x-auto pb-2">
                  {mobileStoryProfiles.map((profile) => (
                    <li key={profile.id} className="w-20 shrink-0 text-center">
                      <Link href={`/pro/${profile.username}`} className="block rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <span className="mx-auto block w-fit rounded-full bg-gradient-to-br from-pastel-rose via-pastel-violet to-pastel-sky p-1">
                          <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={64} />
                        </span>
                        <span className="mt-2 block truncate text-xs font-bold">{profile.full_name || profile.username}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Learning continuation: honest empty state until lesson series exist. */}
            <section aria-labelledby="home-learning-title" className="mt-7 rounded-[2rem] bg-pastel-lavender p-5 dark:bg-purple/15 sm:p-6">
              <div className="flex items-start gap-4">
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/80 text-true-black dark:bg-true-black/40 dark:text-soft-white">
                  <BookIcon />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-gray-700 dark:text-gray-200">{t("home.learningTitle")}</p>
                  <h2 id="home-learning-title" className="mt-1 text-xl font-extrabold">{t("home.learningEmptyTitle")}</h2>
                  <p className="mt-2 leading-7 text-gray-600 dark:text-gray-300">{t("home.learningEmptyText")}</p>
                  <Link href="/discover" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-white/85 px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black/40 dark:text-soft-white">
                    {t("home.learningCta")}
                  </Link>
                </div>
              </div>
            </section>

            <div className="mt-10 hidden flex-wrap items-center justify-between gap-4 lg:flex">
              <h2 className="text-3xl font-extrabold">{t("home.feedsTitle")}</h2>
              <div role="group" aria-label={t("home.feedsTitle")} className="flex rounded-full bg-ref-sky p-1 dark:bg-night">
                {([["all", t("home.feedTabAll")], ["posts", t("home.feedTabPosts")], ["opportunities", t("home.feedTabOpportunities")]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={feedTab === value} onClick={() => setFeedTab(value)} className={`min-h-11 rounded-full px-4 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${feedTab === value ? "bg-true-black text-soft-white shadow" : "text-gray-600 hover:text-true-black dark:text-gray-300"}`}>{label}</button>
                ))}
              </div>
            </div>
            <div className={`mt-6 flex flex-wrap items-end justify-between gap-3 ${feedTab === "opportunities" ? "lg:hidden" : ""}`}>
              <div>
                <p className="text-sm font-extrabold text-gray-700 dark:text-gray-200">{t("home.postsLabel")}</p>
                <h2 id="home-feed-title" className="mt-1 text-3xl font-extrabold">{t("home.feedTitle")}</h2>
              </div>
              <Link href="/create" className="inline-flex min-h-11 items-center rounded-full bg-pastel-pink px-5 text-sm font-extrabold text-true-black hover:bg-pastel-rose hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-coral/20 dark:text-soft-white">
                {t("home.createWork")}
              </Link>
            </div>

            <div className={feedTab === "opportunities" ? "lg:hidden" : undefined}>{postsError ? errorBox(retry) : posts === null ? (
              <p role="status" className="mt-7 rounded-[2.75rem] bg-pastel-blue px-7 py-8 text-gray-600 dark:bg-primary/15 dark:text-gray-300">{t("home.feedLoading")}</p>
            ) : posts.length === 0 ? (
              <div className="mt-7 rounded-[2.75rem] bg-pastel-yellow px-8 py-10 text-center dark:bg-coral/15">
                <p className="leading-8 text-gray-700 dark:text-gray-200">{t("home.feedEmpty")}</p>
                <Link href="/create" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 font-bold text-white transition hover:bg-ref-pink hover:text-true-black active:scale-95">
                  {t("home.createWork")}
                </Link>
              </div>
            ) : (
              <ul className={`mt-7 space-y-7 ${feedTab === "opportunities" ? "lg:hidden" : ""}`}>
                {posts.map((post, index) => (
                  <li key={post.id} style={{ animationDelay: `${Math.min(index, 7) * 80}ms` }} className={`mihni-rise mihni-card min-h-48 rounded-[2.75rem] p-7 shadow-[0_14px_40px_rgba(80,72,58,0.07)] sm:min-h-56 sm:p-9 ${pastelCards[index % pastelCards.length]}`}>
                    <Link href={`/pro/${post.authorUsername}`} className="flex items-center gap-3 rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <Avatar src={post.authorAvatar} name={post.authorName} size={56} />
                      <span className="min-w-0">
                        <span className="block truncate font-extrabold">{post.authorName}</span>
                        <time dateTime={post.created_at} className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                          {formatDate(locale, post.created_at)}
                        </time>
                      </span>
                      <span className="ms-auto shrink-0 rounded-full bg-white/80 px-3 py-1 text-xs font-extrabold text-true-black dark:bg-true-black/40 dark:text-soft-white">{t("home.postBadge")}</span>
                    </Link>
                    <p className="mt-6 whitespace-pre-wrap text-lg leading-9 text-gray-800 dark:text-gray-100">{post.body}</p>
                    <PostMediaCarousel items={post.media} />
                    <PostSocialBar postId={post.id} authorId={post.authorId} />
                    <Link href={`/pro/${post.authorUsername}`} className="mt-5 inline-flex min-h-12 items-center rounded-full bg-white/80 px-5 text-sm font-extrabold text-true-black hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black/40 dark:text-soft-white">
                      {t("home.viewAuthor")}
                    </Link>
                  </li>
                ))}
              </ul>
            )}</div>

            {/* Floating composer: leads to the real create flow. */}
            <div className="mihni-rise sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 mt-9 lg:bottom-5 rounded-[2.5rem] border border-white/80 bg-white p-3 shadow-[0_18px_50px_rgba(37,60,70,0.18)] dark:border-white/10 dark:bg-night-raised/95">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage to-pastel-sky font-extrabold text-true-black sm:flex">م</span>
                <Link href="/create" className="flex min-h-12 flex-1 items-center rounded-full bg-canvas px-5 text-gray-600 ring-1 ring-border-light transition hover:ring-primary dark:bg-true-black dark:text-gray-300 dark:ring-white/10">
                  {t("home.composerPlaceholder")}
                </Link>
                <Link href="/create" className="flex min-h-12 shrink-0 items-center rounded-full bg-true-black px-6 font-extrabold text-white transition hover:bg-ref-pink hover:text-true-black active:scale-95">
                  {t("home.composerButton")}
                </Link>
              </div>
              <p className="mt-2 px-2 text-xs font-semibold text-gray-600 dark:text-gray-300">{t("home.composerHint")}</p>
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
                {jobsError ? errorBox(retry) : jobs === null ? <p role="status" className="mt-6 rounded-panel bg-pastel-blue px-6 py-6 text-gray-600">{t("home.jobsLoading")}</p> : jobs.length === 0 ? <p className="mt-6 rounded-panel bg-pastel-yellow px-6 py-6 text-gray-600">{t("home.jobsEmpty")}</p> : (
                <ul className="mt-6 grid gap-5 sm:grid-cols-3">
                  {jobs.map((job, index) => (
                    <li key={job.id}>
                      <Link href={`/opportunities/${job.id}`} style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }} className={`block h-full min-h-44 mihni-rise mihni-card rounded-[2.5rem] p-7 shadow-[0_14px_40px_rgba(80,72,58,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${pastelCards[(index + 1) % pastelCards.length]}`}>
                        <span className="block font-extrabold leading-7">{job.title}</span>
                        <span className="mt-2 block text-sm font-semibold text-gray-600 dark:text-gray-300">
                          {job.location && <><bdi>{job.location}</bdi>{" · "}</>}
                          <time dateTime={job.created_at}><bdi>{formatDate(locale, job.created_at)}</bdi></time>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>)}
              </section>
            )}
            {/* Coming soon: disabled placeholders, no counters or fake actions. */}
            <section aria-labelledby="home-coming-title" className="mt-12">
              <h2 id="home-coming-title" className="text-2xl font-extrabold">{t("home.comingTitle")}</h2>
              <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { icon: <PlaySeriesIcon />, title: t("home.seriesTitle"), text: t("home.seriesText"), style: pastelCards[0] },
                  { icon: <CarouselIcon />, title: t("home.carouselTitle"), text: t("home.carouselText"), style: pastelCards[1] },
                  { icon: <QuizIcon />, title: t("home.quizTitle"), text: t("home.quizText"), style: pastelCards[2] },
                  { icon: <PollIcon />, title: t("home.pollTitle"), text: t("home.pollText"), style: pastelCards[3] },
                ].map((item) => (
                  <li key={item.title}>
                    <article className={`h-full rounded-[1.5rem] p-3.5 ${item.style}`}>
                      <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-true-black dark:bg-true-black/40 dark:text-soft-white">{item.icon}</span>
                      <h3 className="mt-3 text-sm font-extrabold">{item.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-gray-600 dark:text-gray-300">{item.text}</p>
                      <span className="mt-2 inline-block rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-extrabold text-gray-700 ring-1 ring-border-light dark:bg-true-black/40 dark:text-gray-200">{t("home.comingSoon")}</span>
                    </article>
                  </li>
                ))}
              </ul>
            </section>
          </section>

          {/* End rail: stories, real suggestions, recommendations. */}
          <aside className="hidden xl:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] space-y-8 overflow-y-auto pe-1 pb-2">
              <section aria-labelledby="home-stories-title">
                <h2 id="home-stories-title" className="text-xl font-extrabold">{t("home.storiesTitle")}</h2>
                {profilesError ? errorBox(retry) : profiles === null ? (
                  <p role="status" className="mt-4 text-sm text-gray-600">{t("home.availableLoading")}</p>
                ) : faceProfiles.length === 0 ? (
                  <p className="mt-5 rounded-[2.5rem] bg-pastel-yellow px-6 py-6 text-sm leading-7 text-gray-600 dark:bg-coral/15 dark:text-gray-300">{t("home.storiesEmpty")}</p>
                ) : (
                  <ul className="mt-5 grid grid-cols-2 gap-4">
                    {faceProfiles.map((profile, index) => (
                      <li key={profile.id}>
                        <Link href={`/pro/${profile.username}`} style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }} className={`flex min-h-36 flex-col items-center justify-center mihni-rise mihni-card rounded-[2.5rem] p-5 text-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${pastelCards[index % pastelCards.length]}`}>
                          <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={64} />
                          <span className="mt-3 line-clamp-2 text-sm font-extrabold">{profile.full_name || profile.username}</span>
                          {profile.headline && <span className="mt-1 line-clamp-2 text-xs font-semibold text-gray-600 dark:text-gray-300">{profile.headline}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="home-suggestions-title">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="home-suggestions-title" className="text-xl font-extrabold">{t("home.suggestionsTitle")}</h2>
                  <Link href="/discover" className="text-sm font-extrabold text-gray-700 dark:text-gray-200 hover:underline">{t("home.availableViewAll")}</Link>
                </div>
                {profilesError ? <span className="hidden" /> : profiles === null ? (
                  <p role="status" className="mt-4 text-sm text-gray-600">{t("home.availableLoading")}</p>
                ) : suggestionProfiles.length === 0 ? (
                  <p className="mt-5 rounded-[2.5rem] bg-pastel-blue px-6 py-6 text-sm leading-7 text-gray-600 dark:bg-primary/15 dark:text-gray-300">{t("home.suggestionsEmpty")}</p>
                ) : (
                  <ul className="mt-5 space-y-4">
                    {suggestionProfiles.map((profile) => {
                      const { visible, remaining } = splitVisibleSkills(profile.skills);
                      return (
                        <li key={profile.id}>
                          <Link href={`/pro/${profile.username}`} className="flex items-center gap-3 rounded-[2rem] bg-[#FFFCF4] p-4 ring-1 ring-border-light transition hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black dark:ring-white/10">
                            <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={48} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-extrabold">{profile.full_name || profile.username}</span>
                              <span className="block truncate text-xs font-semibold text-gray-600 dark:text-gray-300">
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
                      <Link href="/discover" style={{ animationDelay: `${index * 70}ms` }} className={`flex h-24 w-24 items-center justify-center mihni-rise mihni-card rounded-full p-3 text-center text-sm font-extrabold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${categoryStyles[index]}`}>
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
            <p role="status" className="mt-4 text-gray-600">{t("home.availableLoading")}</p>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2">
              {mobileSuggestionProfiles.map((profile, index) => {
                const { visible, remaining } = splitVisibleSkills(profile.skills);
                return (
                  <li key={profile.id}>
                    <Link href={`/pro/${profile.username}`} className={`block h-full min-h-44 rounded-[2.5rem] p-7 shadow-[0_14px_40px_rgba(80,72,58,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${pastelCards[index % pastelCards.length]}`}>
                      <span className="flex items-center gap-3">
                        <Avatar src={profile.avatar_url} name={profile.full_name || profile.username} size={52} />
                        <span className="min-w-0">
                          <span className="block truncate font-extrabold">{profile.full_name || profile.username}</span>
                          {profile.location && <span className="block truncate text-sm font-semibold text-gray-600 dark:text-gray-300">{profile.location}</span>}
                        </span>
                      </span>
                      {profile.headline && <span className="mt-3 block text-sm leading-7 text-gray-700 dark:text-gray-200">{profile.headline}</span>}
                      {visible.length > 0 && (
                        <span className="mt-3 flex flex-wrap gap-1.5">
                          {visible.map((skill) => (
                            <span key={skill} className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-bold text-true-black dark:bg-true-black/40 dark:text-soft-white">{skill}</span>
                          ))}
                          {remaining > 0 && <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-bold text-true-black dark:bg-true-black/40 dark:text-soft-white">+{remaining}</span>}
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

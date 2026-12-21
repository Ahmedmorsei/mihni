"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import { escapeIlikeTerm } from "@/lib/discover";
import {
  EXPLORE_TABS,
  buildExploreHref,
  extractHashtags,
  isHashtagQuery,
  normalizeHashtag,
  parseExploreParams,
  rankHashtags,
  type ExploreTab,
  type HashtagCount,
} from "@/lib/explore";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import PersonCard, { type PersonSummary } from "@/components/PersonCard";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import EmptyState from "@/components/EmptyState";
import Spinner from "@/components/Spinner";
import { SearchIcon } from "@/components/icons";

// Unified Explore/Search: people, posts, hashtags, skills in one
// familiar surface. Everything shown is a real published row; hashtag
// counts come from the latest real post bodies, skill counts from
// profile_skills aggregates, and suggestions are simply recent
// published profiles / active skills — no invented trends.

type ExplorePost = {
  id: string;
  body: string;
  created_at: string;
  author: PersonSummary;
  media: PostMediaItem[];
};

type SkillCount = {
  id: string;
  name: string;
  slug: string;
  category: string;
  count: number;
};

const tabLabelKeys: Record<ExploreTab, string> = {
  all: "explore.tabAll",
  people: "explore.tabPeople",
  posts: "explore.tabPosts",
  tags: "explore.tabTags",
  skills: "explore.tabSkills",
};

function ExplorePageInner() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useMemo(
    () =>
      parseExploreParams({
        q: searchParams.get("q") ?? undefined,
        tab: searchParams.get("tab") ?? undefined,
      }),
    [searchParams],
  );
  const [input, setInput] = useState(params.q);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [hashtags, setHashtags] = useState<HashtagCount[]>([]);
  const [skills, setSkills] = useState<SkillCount[]>([]);

  useEffect(() => setInput(params.q), [params.q]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(false);
      const q = params.q;
      const tab = params.tab;
      const term = escapeIlikeTerm(q.replace(/^#/, ""));
      // Only fetch the sections this tab actually renders: a dedicated
      // tab no longer pays for people + posts + hashtags + 24 skill
      // count queries it will never show.
      const needsPeople = tab === "all" || tab === "people";
      const needsPosts = tab === "all" || tab === "posts";
      const needsTags = tab === "all" || tab === "tags";
      const needsSkills = tab === "all" || tab === "skills";
      try {
        // Independent reads run in parallel instead of waterfalling.
        const [peopleRows, visiblePosts, ranked, counted] = await Promise.all([
          (async (): Promise<PersonSummary[]> => {
            if (!needsPeople || isHashtagQuery(q)) return [];
            const { data: userData } = await supabase.auth.getUser();
            const me = userData.user?.id ?? null;
            let peopleQuery = supabase
              .from("profiles")
              .select("id,full_name,username,avatar_url,headline")
              .not("username", "is", null);
            if (q) {
              peopleQuery = peopleQuery.or(
                `full_name.ilike."%${term}%",headline.ilike."%${term}%",username.ilike."%${term}%"`,
              );
            }
            const { data, error } = await peopleQuery
              .order("full_name", { ascending: true })
              .order("username", { ascending: true })
              .limit(q ? 24 : 12);
            if (error) throw error;
            return (data ?? [])
              .filter((row) => row.id !== me && row.username)
              .map((row) => ({
                id: row.id as string,
                fullName: row.full_name as string | null,
                username: row.username as string,
                avatarUrl: row.avatar_url as string | null,
                headline: row.headline as string | null,
              }));
          })(),
          (async (): Promise<ExplorePost[]> => {
            if (!needsPosts) return [];
            // Only published authors surface (the tightened posts RLS
            // also enforces this and blocked pairs once applied).
            let postsQuery = supabase
              .from("posts")
              .select("id,author_id,body,created_at")
              .order("created_at", { ascending: false });
            if (q) {
              const needle = isHashtagQuery(q) ? `#${normalizeHashtag(q)}` : q;
              postsQuery = postsQuery.ilike(
                "body",
                `%${escapeIlikeTerm(needle)}%`,
              );
            }
            const { data: postRows, error } = await postsQuery.limit(40);
            if (error) throw error;
            const rows = postRows ?? [];
            const authorIds = Array.from(
              new Set(rows.map((row) => row.author_id)),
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
            const visible = rows
              .flatMap((row) => {
                const author = authorsById.get(row.author_id);
                return author
                  ? [
                      {
                        id: row.id,
                        body: row.body,
                        created_at: row.created_at,
                        author,
                        media: [] as PostMediaItem[],
                      },
                    ]
                  : [];
              })
              .slice(0, q ? 20 : 12);
            const { byPost } = await fetchPostMedia(
              supabase,
              visible.map((post) => post.id),
            );
            return visible.map((post) => ({
              ...post,
              media: byPost.get(post.id) ?? [],
            }));
          })(),
          (async (): Promise<HashtagCount[]> => {
            if (!needsTags) return [];
            // Hashtags from the latest 100 real post bodies.
            const { data: recentBodies, error } = await supabase
              .from("posts")
              .select("body")
              .order("created_at", { ascending: false })
              .limit(100);
            if (error) throw error;
            let entries = rankHashtags(
              (recentBodies ?? []).map((row) => row.body),
              24,
            );
            if (q) {
              const needle = (normalizeHashtag(q) ?? q).toLocaleLowerCase();
              entries = entries.filter((entry) => entry.tag.includes(needle));
            }
            return entries.slice(0, 12);
          })(),
          (async (): Promise<SkillCount[]> => {
            if (!needsSkills) return [];
            // Skills with real published-profile counts.
            const { data: skillRows, error } = await supabase
              .from("skills")
              .select("id,name,slug,category")
              .order("name");
            if (error) throw error;
            const catalog = skillRows ?? [];
            const matched = q
              ? catalog.filter((skill) =>
                  `${skill.name} ${skill.category} ${skill.slug}`
                    .toLocaleLowerCase()
                    .includes(q.replace(/^#/, "").toLocaleLowerCase()),
                )
              : catalog;
            const withCounts: SkillCount[] = await Promise.all(
              matched.slice(0, 24).map(async (skill) => {
                const { count } = await supabase
                  .from("profile_skills")
                  .select("profile_id", { count: "exact", head: true })
                  .eq("skill_id", skill.id);
                return { ...skill, count: count ?? 0 };
              }),
            );
            withCounts.sort(
              (a, b) => b.count - a.count || a.name.localeCompare(b.name),
            );
            return withCounts;
          })(),
        ]);

        if (!active) return;
        setPeople(peopleRows);
        setPosts(visiblePosts);
        setHashtags(ranked);
        // The dedicated skills tab shows the full counted set; only
        // the mixed "all" overview (without a query) is trimmed to 8.
        setSkills(tab === "skills" || q ? counted : counted.slice(0, 8));
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [params.q, params.tab]);

  function submit(event: FormEvent) {
    event.preventDefault();
    router.replace(buildExploreHref({ q: input.trim(), tab: params.tab }));
  }

  const show = (tab: ExploreTab) => params.tab === "all" || params.tab === tab;
  const nothingFound =
    !loading &&
    !loadError &&
    params.q &&
    ((params.tab === "all" &&
      !people.length &&
      !posts.length &&
      !hashtags.length &&
      !skills.length) ||
      (params.tab === "people" && !people.length) ||
      (params.tab === "posts" && !posts.length) ||
      (params.tab === "tags" && !hashtags.length) ||
      (params.tab === "skills" && !skills.length));

  const sectionTitle = "text-lg font-extrabold";

  return (
    <main className="mihni-rise mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <h1 className="text-[28px] font-extrabold leading-[1.35] text-ink">
        {t("explore.title")}
      </h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">
        {t("explore.subtitle")}
      </p>

      <form onSubmit={submit} role="search" className="mt-6">
        <label htmlFor="explore-q" className="sr-only">
          {t("explore.searchLabel")}
        </label>
        <div className="flex items-center gap-2 rounded-[12px] bg-canvas p-1.5 ring-1 ring-line focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand">
          <span className="ps-3 text-ink-2" aria-hidden="true">
            <SearchIcon />
          </span>
          <input
            id="explore-q"
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={t("explore.searchPlaceholder")}
            className="min-h-11 min-w-0 flex-1 bg-transparent pe-1 text-base font-semibold outline-none placeholder:text-ink-3 sm:placeholder:text-[15px]"
          />
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-[10px] bg-ink px-3 text-sm font-extrabold text-on-ink hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:px-5"
          >
            {t("explore.searchShort")}
          </button>
        </div>
      </form>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <nav
          aria-label={t("explore.title")}
          className="mihni-segmented max-w-full overflow-x-auto [&>*]:shrink-0"
        >
          {EXPLORE_TABS.map((tab) => (
            <Link
              key={tab}
              href={buildExploreHref({ q: params.q, tab })}
              aria-current={params.tab === tab ? "page" : undefined}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t(tabLabelKeys[tab])}
            </Link>
          ))}
        </nav>
        <Link
          href="/discover"
          className="inline-flex min-h-11 items-center rounded-[10px] bg-brand-soft px-4 text-sm font-extrabold text-brand transition hover:bg-brand-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {t("explore.advancedFilters")}
        </Link>
      </div>

      {loading ? (
        <div
          className="flex min-h-60 items-center justify-center"
          aria-busy="true"
        >
          <Spinner className="h-6 w-6 text-brand" />
          <span className="sr-only">{t("explore.searching")}</span>
        </div>
      ) : loadError ? (
        <EmptyState tone="error" title={t("explore.loadError")} />
      ) : nothingFound ? (
        <EmptyState
          title={t("explore.noResults")}
          description={t("explore.noResultsHint")}
        />
      ) : (
        <div className="mt-8 space-y-10">
          {show("people") && (
            <section aria-labelledby="explore-people">
              <h2 id="explore-people" className={sectionTitle}>
                {params.q ? t("explore.people") : t("explore.suggestedPeople")}
              </h2>
              {!params.q && (
                <p className="mt-1 text-sm text-ink-2">
                  {t("explore.suggestedNote")}
                </p>
              )}
              {people.length ? (
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {people.map((person) => (
                    <PersonCard key={person.id} person={person} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  {t("explore.emptyPeople")}
                </p>
              )}
            </section>
          )}

          {show("tags") && (
            <section aria-labelledby="explore-tags">
              <h2 id="explore-tags" className={sectionTitle}>
                {t("explore.hashtags")}
              </h2>
              {hashtags.length ? (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {hashtags.map(({ tag, count }) => (
                    <li key={tag}>
                      <Link
                        href={buildExploreHref({ q: `#${tag}`, tab: "posts" })}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-info-soft px-4 text-sm font-extrabold text-info-text transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        aria-label={`#${tag} — ${count} ${t("explore.postsWithTag")}`}
                      >
                        <bdi>#{tag}</bdi>
                        <span className="tabular-nums text-ink-3">{count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  {t("explore.emptyTags")}
                </p>
              )}
            </section>
          )}

          {show("skills") && (
            <section aria-labelledby="explore-skills">
              <h2 id="explore-skills" className={sectionTitle}>
                {t("explore.skills")}
              </h2>
              {skills.length ? (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <li key={skill.id}>
                      <Link
                        href={`/discover?skill=${encodeURIComponent(skill.slug)}`}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-lavender-soft px-4 text-sm font-extrabold text-lavender-text transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        {skill.name}
                        <span className="tabular-nums text-ink-3">
                          {skill.count} {t("explore.profilesCount")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  {t("explore.emptySkills")}
                </p>
              )}
            </section>
          )}

          {show("posts") && (
            <section aria-labelledby="explore-posts">
              <h2 id="explore-posts" className={sectionTitle}>
                {params.q ? t("explore.posts") : t("explore.recentPosts")}
              </h2>
              {posts.length ? (
                <ul className="mt-4 max-w-3xl space-y-4">
                  {posts.map((post) => (
                    <li
                      key={post.id}
                      className={`mihni-card rounded-[20px] p-5 text-ink shadow-card ${post.media.length > 0 ? "bg-info-soft" : "bg-brand-soft"}`}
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
                            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface font-extrabold text-brand ring-2 ring-surface"
                          >
                            {avatarInitial(
                              post.author.fullName || post.author.username,
                            )}
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-extrabold">
                            {post.author.fullName || post.author.username}
                          </span>
                          <span
                            dir="ltr"
                            className="block truncate text-start text-sm font-semibold text-ink-3"
                          >
                            @{post.author.username}
                          </span>
                        </span>
                        <time
                          dateTime={post.created_at}
                          className="ms-auto shrink-0 text-xs font-bold text-ink-3"
                        >
                          {formatDate(locale, post.created_at)}
                        </time>
                      </Link>
                      <p className="mt-4 whitespace-pre-wrap text-[15px] leading-8">
                        {post.body}
                      </p>
                      {extractHashtags(post.body).length > 0 && (
                        <p className="mt-3 flex flex-wrap gap-1.5">
                          {extractHashtags(post.body).map((tag) => (
                            <Link
                              key={tag}
                              href={buildExploreHref({
                                q: `#${tag}`,
                                tab: "posts",
                              })}
                              className="inline-flex min-h-11 items-center rounded-full bg-surface/80 px-3 text-xs font-extrabold text-info-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <bdi>#{tag}</bdi>
                            </Link>
                          ))}
                        </p>
                      )}
                      <PostMediaCarousel items={post.media} />
                      <PostSocialBar
                        postId={post.id}
                        authorId={post.author.id}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  {t("explore.emptyPosts")}
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-60 items-center justify-center"
          aria-busy="true"
        >
          <Spinner className="h-6 w-6 text-brand" />
        </div>
      }
    >
      <ExplorePageInner />
    </Suspense>
  );
}

import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createSupabaseServerSessionClient } from "@/lib/supabaseServer";
import { availabilityStatusSchema } from "@/lib/profileIdentity";
import type { PostRow } from "@/lib/posts";
import DeletePostButton from "@/components/DeletePostButton";
import { PostMediaForPost } from "@/components/PostMediaCarousel";
import StartConversationButton from "@/components/StartConversationButton";
import ReviewForm from "@/components/ReviewForm";
import BlockButton from "@/components/BlockButton";
import ReportButton from "@/components/ReportButton";
import PostSocialBar from "@/components/PostSocialBar";
import FollowButton from "@/components/FollowButton";
import ProfileStats from "@/components/ProfileStats";
import OwnProfileActions from "@/components/OwnProfileActions";
import ProfilePostGrid from "@/components/ProfilePostGrid";
import { LocaleShell, LocalizedText } from "@/components/Localized";
import {
  averageRating,
  categoryLabels,
  type ReviewRow,
  type ServiceRow,
} from "@/lib/market";

export const dynamic = "force-dynamic";

const availabilityLabelKeys = {
  available: "profileSocial.available",
  busy: "profileSocial.busy",
  unavailable: "profileSocial.unavailable",
} as const;

const availabilityDotClasses = {
  available: "bg-emerald-500",
  busy: "bg-amber-500",
  unavailable: "bg-gray-400",
} as const;

// Skill categories come from the catalog data; accents stay restrained and
// never encode trust or quality.
const categoryMeta: Record<string, { label: string; chipClasses: string }> = {
  Technology: { label: "تقنية", chipClasses: "mihni-chip mihni-chip-jade" },
  "Technical Trades": {
    label: "حرف تقنية",
    chipClasses: "mihni-chip mihni-chip-jade",
  },
  Business: {
    label: "أعمال",
    chipClasses: "mihni-chip mihni-chip-lavender",
  },
};

type PublicSkill = { id: string; name: string; slug: string; category: string };

type PublishedSeries = {
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  category: string | null;
  created_at: string;
};

type PortfolioProject = {
  id: string;
  title: string;
  description: string | null;
  url: string | null;
  image_url: string | null;
  created_at: string;
};

// Owner-claimed work link for one skill. Self-added by the owner;
// never rendered as verification, a badge, or a trust signal.
type PublicEvidence = {
  id: string;
  skill_id: string;
  project_id: string | null;
  post_id: string | null;
  note: string | null;
  created_at: string;
};

// Restrained tone rotation for series/portfolio cards; tones never
// encode trust, quality, or ranking.
const cardTones = [
  "bg-brand-soft",
  "bg-lavender-soft",
  "bg-info-soft",
  "bg-sand-soft",
] as const;

function httpsUrl(value: string | null | undefined): string | null {
  return typeof value === "string" && value.startsWith("https://")
    ? value
    : null;
}

export default async function PublicProfessionalProfile({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  // Session-aware client, created per request (never module-level):
  // profile/post/series/project RLS hides a blocked pair via
  // pair_blocked(auth.uid()), which only works when a signed-in
  // viewer's JWT reaches Postgres. The previous anonymous client
  // always ran as anon, so a blocked signed-in viewer still saw the
  // full profile. Guests have no session cookie and keep reading as
  // anon; the selected columns below are unchanged public fields and
  // no Service Role key is involved.
  const supabase = createSupabaseServerSessionClient(await cookies());
  // cover_url is part of the profile row (migration
  // 20261219210000_profile_cover_follow_lists.sql); environments that
  // have not applied it yet must not serve this page version.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id,full_name,username,avatar_url,cover_url,headline,bio,location,account_type,availability_status",
    )
    .eq("username", username)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) notFound();

  const coverUrl = httpsUrl(profile.cover_url);

  // Independent server queries run in parallel. Query failures are
  // logged and shown explicitly per section; silently hiding a
  // section made real outages indistinguishable from empty content.
  // The one deliberate exception is projects: until migration
  // 20261221210000_learning_space_portfolio.sql is applied on an
  // environment the table does not exist, and that must hide the
  // portfolio section instead of breaking the profile.
  const [
    assignmentsResult,
    postsResult,
    postCountResult,
    servicesResult,
    reviewsResult,
    reviewRatingsResult,
    seriesResult,
    projectsResult,
    evidenceResult,
  ] = await Promise.all([
    supabase
      .from("profile_skills")
      .select("skill_id")
      .eq("profile_id", profile.id),
    supabase
      .from("posts")
      .select("id,author_id,body,created_at")
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(24),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("author_id", profile.id),
    supabase
      .from("services")
      .select(
        "id,provider_id,title,description,category,price_note,status,created_at",
      )
      .eq("provider_id", profile.id)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("reviews")
      .select("id,reviewer_id,reviewee_id,rating,body,created_at")
      .eq("reviewee_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    // Rating column only, no limit: the displayed average/count are
    // over ALL visible reviews, never the latest-20 window dressed
    // up as the total. If this query fails we fall back to an
    // explicitly labelled latest-N average below.
    supabase.from("reviews").select("rating").eq("reviewee_id", profile.id),
    supabase
      .from("content_series")
      .select("id,title,description,cover_url,category,created_at")
      .eq("author_id", profile.id)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("projects")
      .select("id,title,description,url,image_url,created_at")
      .eq("owner_id", profile.id)
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(12),
    // Same migration tolerance as projects: skill_evidence may not
    // exist on this environment yet. RLS only returns published
    // rows whose linked project/post is itself publicly visible.
    supabase
      .from("skill_evidence")
      .select("id,skill_id,project_id,post_id,note,created_at")
      .eq("owner_id", profile.id)
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(24),
  ]);

  const { data: assignments, error: skillsError } = assignmentsResult;
  if (skillsError) throw skillsError;
  const skillIds = (assignments ?? []).map(({ skill_id }) => skill_id);

  const { data: postRows, error: postsError } = postsResult;
  let posts: PostRow[] = [];
  if (postsError)
    console.error("profile posts query failed", postsError.code ?? "unknown");
  else posts = (postRows ?? []) as PostRow[];

  const { count: postCount, error: postCountError } = postCountResult;
  if (postCountError)
    console.error(
      "profile post count query failed",
      postCountError.code ?? "unknown",
    );

  const { data: serviceRows, error: servicesError } = servicesResult;
  let services: ServiceRow[] = [];
  if (servicesError)
    console.error(
      "profile services query failed",
      servicesError.code ?? "unknown",
    );
  else services = (serviceRows ?? []) as ServiceRow[];

  const { data: reviewRows, error: reviewsError } = reviewsResult;
  let reviews: ReviewRow[] = [];
  if (reviewsError) {
    console.error(
      "profile reviews query failed",
      reviewsError.code ?? "unknown",
    );
  } else {
    reviews = (reviewRows ?? []) as ReviewRow[];
  }

  const { data: ratingRows, error: ratingsError } = reviewRatingsResult;
  if (ratingsError)
    console.error(
      "profile review ratings query failed",
      ratingsError.code ?? "unknown",
    );
  const allRatings = ratingsError
    ? null
    : ((ratingRows ?? []) as { rating: number }[]);
  // Full average when the ratings query succeeded; otherwise the
  // latest-window average, labelled as such in the render below.
  const ratingAverage = averageRating(allRatings ?? reviews);
  const ratingTotal = allRatings ? allRatings.length : null;

  const { data: seriesRows, error: seriesError } = seriesResult;
  let publishedSeries: PublishedSeries[] = [];
  if (seriesError)
    console.error(
      "profile series query failed",
      seriesError.code ?? "unknown",
    );
  else publishedSeries = (seriesRows ?? []) as PublishedSeries[];

  const { data: projectRows, error: projectsError } = projectsResult;
  let projects: PortfolioProject[] = [];
  if (projectsError) {
    // Expected until the portfolio migration lands: hide the
    // section, keep the profile. Code only, no row data logged.
    console.error(
      "profile projects query failed",
      projectsError.code ?? "unknown",
    );
  } else {
    projects = (projectRows ?? []) as PortfolioProject[];
  }

  const { data: evidenceRows, error: evidenceError } = evidenceResult;
  let evidence: PublicEvidence[] = [];
  if (evidenceError) {
    // Expected until the portfolio migration lands: hide the
    // section, keep the profile. Code only, no row data logged.
    console.error(
      "profile evidence query failed",
      evidenceError.code ?? "unknown",
    );
  } else {
    evidence = (evidenceRows ?? []) as PublicEvidence[];
  }

  // Dependent lookups (need ids from above) also run in parallel:
  // skill rows, reviewer names, and real published-lesson counts
  // per series (counted from lesson rows, never a stored counter).
  const reviewerIds = Array.from(
    new Set(reviews.map((review) => review.reviewer_id)),
  );
  // Evidence rows may reference a skill since removed from
  // profile_skills, a project outside the latest-12 window, or a
  // post outside the latest-24 window, so resolve their labels
  // directly instead of assuming the lists above contain them.
  const evidenceSkillIds = Array.from(
    new Set(evidence.map((row) => row.skill_id)),
  ).filter((id) => !skillIds.includes(id));
  const evidenceProjectIds = Array.from(
    new Set(
      evidence
        .map((row) => row.project_id)
        .filter((id): id is string => id !== null),
    ),
  );
  const evidencePostIds = Array.from(
    new Set(
      evidence
        .map((row) => row.post_id)
        .filter((id): id is string => id !== null),
    ),
  );
  const [
    skillsResult,
    reviewersResult,
    lessonCountsResult,
    evidenceSkillsResult,
    evidenceProjectsResult,
    evidencePostsResult,
  ] = await Promise.all([
    skillIds.length
      ? supabase
          .from("skills")
          .select("id,name,slug,category")
          .in("id", skillIds)
          .order("name")
      : Promise.resolve({ data: [], error: null }),
    reviewerIds.length
      ? supabase
          .from("profiles")
          .select("id,full_name,username")
          .in("id", reviewerIds)
      : Promise.resolve({ data: [], error: null }),
    publishedSeries.length
      ? supabase
          .from("lessons")
          .select("series_id")
          .eq("status", "published")
          .in(
            "series_id",
            publishedSeries.map((series) => series.id),
          )
      : Promise.resolve({ data: [], error: null }),
    evidenceSkillIds.length
      ? supabase.from("skills").select("id,name").in("id", evidenceSkillIds)
      : Promise.resolve({ data: [], error: null }),
    evidenceProjectIds.length
      ? supabase
          .from("projects")
          .select("id,title,url")
          .eq("owner_id", profile.id)
          .eq("is_published", true)
          .in("id", evidenceProjectIds)
      : Promise.resolve({ data: [], error: null }),
    evidencePostIds.length
      ? supabase
          .from("posts")
          .select("id,body")
          .eq("author_id", profile.id)
          .in("id", evidencePostIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (skillsResult.error) throw skillsResult.error;
  const skills = (skillsResult.data ?? []) as PublicSkill[];

  const reviewerNames = new Map<string, string>();
  for (const reviewer of reviewersResult.data ?? []) {
    const name = reviewer.full_name || reviewer.username;
    if (name) reviewerNames.set(reviewer.id, name);
  }

  // On a count failure the chip is omitted rather than showing a
  // fabricated zero.
  const lessonCounts = new Map<string, number>();
  if (lessonCountsResult.error) {
    console.error(
      "profile series lesson count query failed",
      lessonCountsResult.error.code ?? "unknown",
    );
  } else {
    for (const lesson of lessonCountsResult.data ?? []) {
      lessonCounts.set(
        lesson.series_id,
        (lessonCounts.get(lesson.series_id) ?? 0) + 1,
      );
    }
  }
  const lessonCountsAvailable = !lessonCountsResult.error;

  // Evidence labels. A lookup failure omits that label (the row
  // falls back to the generic project/post wording) rather than
  // failing the profile; rows whose skill name cannot be resolved
  // are dropped below so nothing renders as a raw id.
  const evidenceSkillNames = new Map<string, string>(
    skills.map((skill) => [skill.id, skill.name]),
  );
  if (evidenceSkillsResult.error) {
    console.error(
      "profile evidence skills query failed",
      evidenceSkillsResult.error.code ?? "unknown",
    );
  } else {
    for (const skill of evidenceSkillsResult.data ?? []) {
      evidenceSkillNames.set(skill.id, skill.name);
    }
  }
  const evidenceProjects = new Map<
    string,
    { title: string; url: string | null }
  >();
  if (evidenceProjectsResult.error) {
    console.error(
      "profile evidence projects query failed",
      evidenceProjectsResult.error.code ?? "unknown",
    );
  } else {
    for (const project of evidenceProjectsResult.data ?? []) {
      evidenceProjects.set(project.id, {
        title: project.title,
        url: project.url,
      });
    }
  }
  const evidencePosts = new Map<string, string>();
  if (evidencePostsResult.error) {
    console.error(
      "profile evidence posts query failed",
      evidencePostsResult.error.code ?? "unknown",
    );
  } else {
    for (const post of evidencePostsResult.data ?? []) {
      evidencePosts.set(post.id, post.body);
    }
  }
  const visibleEvidence = evidence.filter((row) =>
    evidenceSkillNames.has(row.skill_id),
  );

  // Only verified availability values render an indicator; missing or
  // unknown values hide it instead of defaulting to "unavailable".
  const availability = availabilityStatusSchema.safeParse(
    profile.availability_status,
  );
  const accountTypeKey =
    profile.account_type === "company"
      ? "profileSocial.company"
      : "profileSocial.professional";

  const skillsByCategory = new Map<string, PublicSkill[]>();
  for (const skill of skills) {
    const group = skillsByCategory.get(skill.category) ?? [];
    group.push(skill);
    skillsByCategory.set(skill.category, group);
  }

  return (
    <main className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <LocaleShell>
        <article className="overflow-hidden rounded-[18px] border border-line bg-surface shadow-card">
          {coverUrl ? (
            <Image
              src={coverUrl}
              alt=""
              width={1200}
              height={400}
              unoptimized
              className="h-40 w-full object-cover sm:h-48"
            />
          ) : (
            <div
              aria-hidden="true"
              className="h-40 sm:h-48"
              style={{
                background:
                  "radial-gradient(circle at 18% 30%, rgb(var(--brand-chip)) 0 90px, transparent 91px), radial-gradient(circle at 82% 20%, rgb(var(--lavender-soft)) 0 120px, transparent 121px), radial-gradient(circle at 65% 90%, rgb(var(--sand-soft)) 0 80px, transparent 81px), linear-gradient(120deg, rgb(var(--info-soft)), rgb(var(--brand-soft)) 55%, rgb(var(--lavender-soft)))",
              }}
            />
          )}
          <div className="p-5 pt-0 sm:p-7 sm:pt-0">
            <div className="-mt-11 flex flex-col gap-3 sm:-mt-12">
              {profile.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt=""
                  width={112}
                  height={112}
                  unoptimized
                  className="h-[92px] w-[92px] rounded-full object-cover ring-4 ring-surface"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-[92px] w-[92px] items-center justify-center rounded-full bg-brand-soft text-4xl font-extrabold text-brand ring-4 ring-surface"
                >
                  {avatarInitial(profile.full_name || profile.username)}
                </div>
              )}
              <div className="min-w-0 flex-1 text-start">
                <div className="flex flex-wrap items-center gap-2">
                  <h1
                    dir="auto"
                    className="text-2xl font-extrabold leading-[1.35] text-ink"
                  >
                    {profile.full_name || profile.username}
                  </h1>
                  <span className="mihni-chip mihni-chip-jade">
                    <LocalizedText k={accountTypeKey} />
                  </span>
                </div>
                <p className="mt-1 text-start text-sm font-bold text-ink-3">
                  <bdi dir="ltr">@{profile.username}</bdi>
                </p>
                {profile.headline && (
                  <p
                    dir="auto"
                    className="mt-2 text-[15px] font-extrabold leading-7 text-ink"
                  >
                    {profile.headline}
                  </p>
                )}
                {profile.location && (
                  <p className="mt-2 text-start text-sm font-semibold text-ink-2">
                    <bdi dir="auto">{profile.location}</bdi>
                  </p>
                )}
                {availability.success && (
                  <p className="mihni-chip mihni-chip-jade mt-3">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${availabilityDotClasses[availability.data]}`}
                    />
                    <LocalizedText
                      k={availabilityLabelKeys[availability.data]}
                    />
                  </p>
                )}
              </div>
            </div>

            <ProfileStats
              profileId={profile.id}
              username={profile.username}
              postCount={postCountError ? null : (postCount ?? 0)}
            />
            <div className="mt-4 flex flex-wrap items-start gap-2">
              <OwnProfileActions profileId={profile.id} />
              <FollowButton profileId={profile.id} showCounts={false} />
              <StartConversationButton otherUserId={profile.id} />
              <BlockButton otherUserId={profile.id} />
            </div>
          </div>
        </article>

        <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            {profile.bio && (
              <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="profileSocial.about" />
                </h2>
                <p dir="auto" className="mt-3 whitespace-pre-wrap text-start text-sm leading-8 text-ink-2">
                  {profile.bio}
                </p>
              </section>
            )}

            {(seriesError || publishedSeries.length > 0) && (
              <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="learn.title" />
                </h2>
                {seriesError ? (
                  <p
                    role="alert"
                    className="mt-3 text-sm font-medium text-coral-text"
                  >
                    <LocalizedText k="learn.loadError" />
                  </p>
                ) : (
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                    {publishedSeries.map((series, index) => {
                      const cover = httpsUrl(series.cover_url);
                      return (
                        <li key={series.id}>
                          <Link
                            href={`/learn/${series.id}`}
                            className={`block h-full rounded-[14px] p-4 transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${cardTones[index % cardTones.length]}`}
                          >
                            {cover && (
                              // eslint-disable-next-line @next/next/no-img-element -- author-supplied https cover; next/image has no remote patterns configured
                              <img
                                src={cover}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="mb-3 aspect-video w-full rounded-[10px] object-cover"
                              />
                            )}
                            <span
                              dir="auto"
                              className="block font-bold leading-7 text-ink"
                            >
                              {series.title}
                            </span>
                            {series.description && (
                              <span
                                dir="auto"
                                className="mt-1 line-clamp-3 block text-[13px] leading-7 text-ink-2"
                              >
                                {series.description}
                              </span>
                            )}
                            <span className="mt-3 flex flex-wrap gap-1.5">
                              {series.category && (
                                <span
                                  dir="auto"
                                  className="mihni-chip mihni-chip-lavender"
                                >
                                  {series.category}
                                </span>
                              )}
                              {lessonCountsAvailable && (
                                <span className="mihni-chip mihni-chip-jade">
                                  {lessonCounts.get(series.id) ?? 0}{" "}
                                  <LocalizedText k="learn.lessonsCount" />
                                </span>
                              )}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {projects.length > 0 && (
              <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="portfolio.publicTitle" />
                </h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {projects.map((project, index) => {
                    const image = httpsUrl(project.image_url);
                    const href = httpsUrl(project.url);
                    const card = (
                      <>
                        {image && (
                          // eslint-disable-next-line @next/next/no-img-element -- owner-supplied https image; next/image has no remote patterns configured
                          <img
                            src={image}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="mb-3 aspect-video w-full rounded-[10px] object-cover"
                          />
                        )}
                        <span
                          dir="auto"
                          className="block font-bold leading-7 text-ink"
                        >
                          {project.title}
                        </span>
                        {project.description && (
                          <span
                            dir="auto"
                            className="mt-1 line-clamp-3 block text-[13px] leading-7 text-ink-2"
                          >
                            {project.description}
                          </span>
                        )}
                        {href && (
                          <span className="mihni-chip mihni-chip-blue mt-3">
                            <span lang="ar">رابط العمل</span>
                            <span aria-hidden="true"> · </span>
                            <span lang="en">View work</span>
                          </span>
                        )}
                      </>
                    );
                    const classes = `block h-full rounded-[14px] p-4 ${cardTones[(index + 1) % cardTones.length]}`;
                    return (
                      <li key={project.id}>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className={`${classes} transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand`}
                          >
                            {card}
                          </a>
                        ) : (
                          <div className={classes}>{card}</div>
                        )}
                        <div className="mt-2 px-1">
                          <ReportButton
                            targetType="project"
                            targetId={project.id}
                            ownerId={profile.id}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {visibleEvidence.length > 0 && (
              <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="evidence.title" />
                </h2>
                {/* Honest framing, always shown with the rows: these
                    links are added by the owner and are not
                    verification by anyone else. No badge, score, or
                    trust styling is applied to a row. */}
                <p className="mt-1 text-sm leading-6 text-ink-2">
                  <LocalizedText k="evidence.subtitle" />
                </p>
                <ul className="mt-4 space-y-3">
                  {visibleEvidence.map((row) => {
                    const linkedProject = row.project_id
                      ? evidenceProjects.get(row.project_id)
                      : undefined;
                    const linkedPostBody = row.post_id
                      ? evidencePosts.get(row.post_id)
                      : undefined;
                    // The anchor only exists when the post is in
                    // the rendered latest-posts list; older posts
                    // render as plain text instead of a dead link.
                    const postAnchor = row.post_id
                      ? posts.some((post) => post.id === row.post_id)
                      : false;
                    const projectHref = httpsUrl(linkedProject?.url);
                    return (
                      <li
                        key={row.id}
                        className="rounded-[14px] bg-lavender-soft p-4"
                      >
                        <span className="mihni-chip mihni-chip-lavender">
                          {evidenceSkillNames.get(row.skill_id)}
                        </span>
                        {row.project_id ? (
                          projectHref ? (
                            <a
                              href={projectHref}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="mt-2 block font-bold leading-7 text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <span dir="auto">
                                {linkedProject?.title ?? (
                                  <LocalizedText k="evidence.project" />
                                )}
                              </span>
                            </a>
                          ) : (
                            <p
                              dir="auto"
                              className="mt-2 font-bold leading-7 text-ink"
                            >
                              {linkedProject?.title ?? (
                                <LocalizedText k="evidence.project" />
                              )}
                            </p>
                          )
                        ) : postAnchor ? (
                          <a
                            href={`#post-${row.post_id}`}
                            className="mt-2 block font-bold leading-7 text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                          >
                            <span dir="auto" className="line-clamp-2">
                              {linkedPostBody ? (
                                linkedPostBody.trim().replace(/\s+/g, " ")
                              ) : (
                                <LocalizedText k="evidence.post" />
                              )}
                            </span>
                          </a>
                        ) : (
                          <p
                            dir="auto"
                            className="mt-2 line-clamp-2 font-bold leading-7 text-ink"
                          >
                            {linkedPostBody ? (
                              linkedPostBody.trim().replace(/\s+/g, " ")
                            ) : (
                              <LocalizedText k="evidence.post" />
                            )}
                          </p>
                        )}
                        {row.note && (
                          <p
                            dir="auto"
                            className="mt-1 whitespace-pre-wrap text-[13px] leading-7 text-ink-2"
                          >
                            {row.note}
                          </p>
                        )}
                        <div className="mt-2">
                          <ReportButton
                            targetType="skill_evidence"
                            targetId={row.id}
                            ownerId={profile.id}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {
              <section
                id="profile-posts"
                data-testid="profile-posts"
                className="scroll-mt-28 rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6"
              >
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="profileSocial.posts" />
                </h2>
                {postsError ? (
                  <p
                    role="alert"
                    className="mt-3 text-sm font-medium text-coral-text"
                  >
                    <LocalizedText k="profileSocial.postsError" />
                  </p>
                ) : posts.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-2">
                    <LocalizedText k="profileSocial.noPosts" />
                  </p>
                ) : null}
                {posts.length > 0 && (
                  <div className="mt-4">
                    <ProfilePostGrid posts={posts} />
                    <h3 className="mt-8 text-sm font-extrabold text-ink-2">
                      <LocalizedText k="profileSocial.allPosts" />
                    </h3>
                  </div>
                )}
                <ul className="mt-4 space-y-4">
                  {posts.map((post) => (
                    <li
                      key={post.id}
                      id={`post-${post.id}`}
                      className="scroll-mt-28 rounded-[18px] bg-brand-soft p-5"
                    >
                      <p
                        dir="auto"
                        className="whitespace-pre-wrap text-[15px] leading-8 text-ink"
                      >
                        {post.body}
                      </p>
                      {/* Media stays a per-post client loader on
                          purpose: PostMediaCarousel accepts batched
                          items, but batching media rows and signed
                          URLs here needs a batch loader in
                          PostMediaCarousel (outside this page's
                          scope). The per-post loader already runs
                          with the viewer's session, so its block
                          check applies. */}
                      <PostMediaForPost postId={post.id} />
                      <PostSocialBar
                        postId={post.id}
                        authorId={post.author_id}
                      />
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <time
                          dateTime={post.created_at}
                          className="text-xs text-ink-2"
                        >
                          {/* Locale lives in client storage, so a
                              server page cannot follow it yet;
                              Arabic is the default locale. A
                              LocalizedDate client component (or a
                              locale cookie) is the follow-up. */}
                          {formatDate("ar", post.created_at)}
                        </time>
                        <span className="flex items-center gap-3">
                          <ReportButton
                            targetType="post"
                            targetId={post.id}
                            ownerId={post.author_id}
                          />
                          <DeletePostButton
                            postId={post.id}
                            authorId={post.author_id}
                          />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            }

            {servicesError && (
              <p
                role="alert"
                className="rounded-[18px] bg-coral-soft p-5 text-sm font-bold text-coral-text"
              >
                <LocalizedText k="profileSocial.servicesError" />
              </p>
            )}
            {services.length > 0 && (
              <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
                <h2 className="text-[17px] font-extrabold text-ink">
                  <LocalizedText k="profileSocial.services" />
                </h2>
                <ul className="mt-4 space-y-3">
                  {services.map((service) => (
                    <li key={service.id}>
                      <Link
                        href={`/services/${service.id}`}
                        className="block rounded-[14px] bg-info-soft p-4 transition hover:ring-2 hover:ring-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        <span dir="auto" className="block font-bold">
                          {service.title}
                        </span>
                        <span className="mt-2 flex flex-wrap gap-1.5">
                          <span className="mihni-chip mihni-chip-blue">
                            {categoryLabels[service.category]} ·{" "}
                            {service.category}
                          </span>
                          {service.price_note && (
                            <span className="mihni-chip mihni-chip-sand">
                              {service.price_note}
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6">
              <h2 className="text-[17px] font-extrabold text-ink">
                <LocalizedText k="profileSocial.reviews" />
              </h2>
              {reviewsError ? (
                <p
                  role="alert"
                  className="mt-3 text-sm font-medium text-coral-text"
                >
                  <LocalizedText k="profileSocial.reviewsError" />
                </p>
              ) : reviews.length ? (
                <>
                  <p className="mt-2 text-sm text-ink-2">
                    {ratingTotal !== null ? (
                      <>
                        <LocalizedText k="profileSocial.averageRating" />{" "}
                        {ratingAverage?.toFixed(1)} · {ratingTotal}{" "}
                        <LocalizedText k="profileSocial.ofReviews" />
                        {ratingTotal > reviews.length && (
                          <>
                            {" "}
                            · <span lang="ar">تُعرض أحدث {reviews.length}</span>
                            <span aria-hidden="true"> · </span>
                            <span lang="en">
                              showing latest {reviews.length}
                            </span>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <span lang="ar">
                          متوسط أحدث {reviews.length} تقييم
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span lang="en">
                          Average of latest {reviews.length} reviews
                        </span>{" "}
                        {ratingAverage?.toFixed(1)}
                      </>
                    )}
                  </p>
                  <ul className="mt-4 space-y-3">
                    {reviews.map((review) => (
                      <li
                        key={review.id}
                        className="rounded-[14px] bg-sand-soft p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">
                            {reviewerNames.get(review.reviewer_id) ?? (
                              <LocalizedText k="profileSocial.professional" />
                            )}
                          </span>
                          <span
                            aria-label={`${review.rating} من 5 · ${review.rating} of 5`}
                            className="text-sand-text"
                          >
                            {"★".repeat(review.rating)}
                          </span>
                          <time
                            dateTime={review.created_at}
                            className="text-xs text-ink-2"
                          >
                            {formatDate("ar", review.created_at)}
                          </time>
                        </div>
                        {review.body && (
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-2">
                            {review.body}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  <LocalizedText k="profileSocial.noReviews" />
                </p>
              )}
              <ReviewForm revieweeId={profile.id} />
            </section>

            <div className="flex flex-wrap items-start gap-3">
              <Link
                href="/explore?tab=people"
                className="inline-flex min-h-11 items-center rounded-[10px] bg-canvas px-5 text-sm font-extrabold text-ink ring-1 ring-line transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <LocalizedText k="profileSocial.discoverMore" />
              </Link>
            </div>
            <div>
              <ReportButton
                targetType="profile"
                targetId={profile.id}
                ownerId={profile.id}
              />
            </div>
          </div>
          <aside className="min-w-0">
            <section className="rounded-[18px] border border-line bg-surface p-5 shadow-card xl:sticky xl:top-[calc(68px+1.5rem)]">
              <h2 className="text-[17px] font-extrabold text-ink">
                <LocalizedText k="profileSocial.skills" />
              </h2>
              {skills.length ? (
                <div className="mt-4 space-y-5">
                  {Array.from(skillsByCategory.entries()).map(
                    ([category, group]) => {
                      const meta = categoryMeta[category] ?? {
                        label: category,
                        chipClasses: "mihni-chip mihni-chip-blue",
                      };
                      return (
                        <div key={category}>
                          <h3 className="text-sm font-semibold text-ink-2">
                            {meta.label === category
                              ? category
                              : `${meta.label} · ${category}`}
                          </h3>
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {group.map((skill) => (
                              <li key={skill.id} className={meta.chipClasses}>
                                {skill.name}
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    },
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-ink-2">
                  <LocalizedText k="profileSocial.noSkills" />
                </p>
              )}
            </section>
          </aside>
        </div>
      </LocaleShell>
    </main>
  );
}

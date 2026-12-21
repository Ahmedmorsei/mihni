import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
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

const supabase = createSupabaseServerClient();

type PublicSkill = { id: string; name: string; slug: string; category: string };

export default async function PublicProfessionalProfile({
  params,
}: {
  params: { username: string };
}) {
  const { username } = params;
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id,full_name,username,avatar_url,headline,bio,location,account_type,availability_status",
    )
    .eq("username", username)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) notFound();

  // Cover lives in its own query: before the cover migration lands on
  // an environment the column does not exist, and that must degrade
  // to the calm brand-soft header instead of breaking the profile.
  let coverUrl: string | null = null;
  const { data: coverRow } = await supabase
    .from("profiles")
    .select("cover_url")
    .eq("id", profile.id)
    .maybeSingle();
  if (
    coverRow &&
    typeof coverRow.cover_url === "string" &&
    coverRow.cover_url.startsWith("https://")
  ) {
    coverUrl = coverRow.cover_url;
  }

  const { data: assignments, error: skillsError } = await supabase
    .from("profile_skills")
    .select("skill_id")
    .eq("profile_id", profile.id);
  if (skillsError) throw skillsError;

  const skillIds = (assignments ?? []).map(({ skill_id }) => skill_id);
  let skills: PublicSkill[] = [];
  if (skillIds.length) {
    const { data, error } = await supabase
      .from("skills")
      .select("id,name,slug,category")
      .in("id", skillIds)
      .order("name");
    if (error) throw error;
    skills = (data ?? []) as PublicSkill[];
  }

  // Query failures are logged and shown explicitly; silently hiding a
  // section made real outages indistinguishable from empty content.
  let posts: PostRow[] = [];
  const { data: postRows, error: postsError } = await supabase
    .from("posts")
    .select("id,author_id,body,created_at")
    .eq("author_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(24);
  if (postsError)
    console.error("profile posts query failed", postsError.code ?? "unknown");
  else posts = (postRows ?? []) as PostRow[];

  const { count: postCount, error: postCountError } = await supabase
    .from("posts")
    .select("id", { count: "exact", head: true })
    .eq("author_id", profile.id);
  if (postCountError)
    console.error(
      "profile post count query failed",
      postCountError.code ?? "unknown",
    );

  // Services/reviews follow the same explicit-error rule as posts.
  let services: ServiceRow[] = [];
  const { data: serviceRows, error: servicesError } = await supabase
    .from("services")
    .select(
      "id,provider_id,title,description,category,price_note,status,created_at",
    )
    .eq("provider_id", profile.id)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(10);
  if (servicesError)
    console.error(
      "profile services query failed",
      servicesError.code ?? "unknown",
    );
  else services = (serviceRows ?? []) as ServiceRow[];

  let reviews: ReviewRow[] = [];
  const reviewerNames = new Map<string, string>();
  const { data: reviewRows, error: reviewsError } = await supabase
    .from("reviews")
    .select("id,reviewer_id,reviewee_id,rating,body,created_at")
    .eq("reviewee_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (reviewsError) {
    console.error(
      "profile reviews query failed",
      reviewsError.code ?? "unknown",
    );
  } else {
    reviews = (reviewRows ?? []) as ReviewRow[];
    if (reviews.length) {
      const { data: reviewers } = await supabase
        .from("profiles")
        .select("id,full_name,username")
        .in(
          "id",
          Array.from(new Set(reviews.map((review) => review.reviewer_id))),
        );
      for (const reviewer of reviewers ?? []) {
        reviewerNames.set(
          reviewer.id,
          reviewer.full_name || reviewer.username || "مهني",
        );
      }
    }
  }
  const ratingAverage = averageRating(reviews);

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
              <div className="min-w-0 flex-1">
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
                <p
                  dir="ltr"
                  className="mt-1 text-start text-sm font-bold text-ink-3"
                >
                  @{profile.username}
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
                  <p className="mt-2 text-sm font-semibold text-ink-2">
                    <bdi>{profile.location}</bdi>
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
                <p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-ink-2">
                  {profile.bio}
                </p>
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
                          {formatDate("ar", post.created_at)}
                        </time>
                        <span className="flex items-center gap-3">
                          <ReportButton targetType="post" targetId={post.id} />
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
                            {categoryLabels[service.category]}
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
                    <LocalizedText k="profileSocial.averageRating" />{" "}
                    {ratingAverage?.toFixed(1)} · {reviews.length}{" "}
                    <LocalizedText k="profileSocial.ofReviews" />
                  </p>
                  <ul className="mt-4 space-y-3">
                    {reviews.map((review) => (
                      <li
                        key={review.id}
                        className="rounded-[14px] bg-sand-soft p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">
                            {reviewerNames.get(review.reviewer_id) ?? "مهني"}
                          </span>
                          <span
                            aria-label={`${review.rating} من 5`}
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
              <ReportButton targetType="profile" targetId={profile.id} />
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
                            {meta.label}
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

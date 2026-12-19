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
import { averageRating, categoryLabels, type ReviewRow, type ServiceRow } from "@/lib/market";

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
  Technology: { label: "تقنية", chipClasses: "bg-primary/10 text-primary" },
  "Technical Trades": {
    label: "حرف تقنية",
    chipClasses: "bg-turquoise/15 text-teal-700 dark:text-turquoise",
  },
  Business: {
    label: "أعمال",
    chipClasses: "bg-violet/10 text-violet dark:text-violet",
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
    .select("id,full_name,username,avatar_url,headline,bio,location,account_type,availability_status")
    .eq("username", username)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) notFound();

  // Cover lives in its own query: before the cover migration lands on
  // an environment the column does not exist, and that must degrade
  // to the pastel gradient header instead of breaking the profile.
  let coverUrl: string | null = null;
  const { data: coverRow } = await supabase
    .from("profiles")
    .select("cover_url")
    .eq("id", profile.id)
    .maybeSingle();
  if (coverRow && typeof coverRow.cover_url === "string" && coverRow.cover_url.startsWith("https://")) {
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
  if (postsError) console.error("profile posts query failed", postsError.code ?? "unknown");
  else posts = (postRows ?? []) as PostRow[];

  const { count: postCount, error: postCountError } = await supabase
    .from("posts")
    .select("id", { count: "exact", head: true })
    .eq("author_id", profile.id);
  if (postCountError) console.error("profile post count query failed", postCountError.code ?? "unknown");

  // Services/reviews follow the same explicit-error rule as posts.
  let services: ServiceRow[] = [];
  const { data: serviceRows, error: servicesError } = await supabase
    .from("services")
    .select("id,provider_id,title,description,category,price_note,status,created_at")
    .eq("provider_id", profile.id)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(10);
  if (servicesError) console.error("profile services query failed", servicesError.code ?? "unknown");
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
    console.error("profile reviews query failed", reviewsError.code ?? "unknown");
  } else {
    reviews = (reviewRows ?? []) as ReviewRow[];
    if (reviews.length) {
      const { data: reviewers } = await supabase
        .from("profiles")
        .select("id,full_name,username")
        .in("id", Array.from(new Set(reviews.map((review) => review.reviewer_id))));
      for (const reviewer of reviewers ?? []) {
        reviewerNames.set(reviewer.id, reviewer.full_name || reviewer.username || "مهني");
      }
    }
  }
  const ratingAverage = averageRating(reviews);

  // Only verified availability values render an indicator; missing or
  // unknown values hide it instead of defaulting to "unavailable".
  const availability = availabilityStatusSchema.safeParse(profile.availability_status);
  const accountTypeKey = profile.account_type === "company" ? "profileSocial.company" : "profileSocial.professional";

  const skillsByCategory = new Map<string, PublicSkill[]>();
  for (const skill of skills) {
    const group = skillsByCategory.get(skill.category) ?? [];
    group.push(skill);
    skillsByCategory.set(skill.category, group);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
      <LocaleShell>
      <article className="overflow-hidden rounded-[2rem] border border-gray-200 bg-white shadow-[0_24px_80px_rgba(70,85,110,0.16)] dark:border-gray-800 dark:bg-night-raised">
        {coverUrl ? (
          <Image src={coverUrl} alt="" width={1200} height={400} unoptimized className="h-36 w-full object-cover sm:h-48" />
        ) : (
          <div aria-hidden="true" className="h-36 bg-gradient-to-l from-pastel-sky via-pastel-lavender to-pastel-pink sm:h-48 dark:from-night dark:via-night-raised dark:to-night" />
        )}
        <div className="p-6 pt-0 sm:p-10 sm:pt-0">
          <div className="-mt-12 flex flex-col gap-4 sm:-mt-14">
            {profile.avatar_url ? <Image src={profile.avatar_url} alt="" width={112} height={112} unoptimized className="h-24 w-24 rounded-full object-cover ring-4 ring-white sm:h-28 sm:w-28 dark:ring-night-raised" /> : <div aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender text-4xl font-extrabold text-true-black ring-4 ring-white sm:h-28 sm:w-28 dark:ring-night-raised">{avatarInitial(profile.full_name || profile.username)}</div>}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold sm:text-3xl">{profile.full_name || profile.username}</h1>
                <span className="rounded-full bg-pastel-mint px-2.5 py-1 text-xs font-bold text-true-black dark:bg-night dark:text-gray-300"><LocalizedText k={accountTypeKey} /></span>
              </div>
              <p dir="ltr" className="mt-1 text-start text-sm font-bold text-gray-500 dark:text-gray-400">@{profile.username}</p>
              {profile.headline && <p className="mt-2 text-lg text-gray-700 dark:text-gray-200">{profile.headline}</p>}
              {profile.location && <p className="mt-2 text-sm font-semibold text-gray-600 dark:text-gray-300"><bdi>{profile.location}</bdi></p>}
              {availability.success && (
                <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 dark:bg-night dark:text-gray-200">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${availabilityDotClasses[availability.data]}`} />
                  <LocalizedText k={availabilityLabelKeys[availability.data]} />
                </p>
              )}
            </div>
          </div>

          <ProfileStats profileId={profile.id} username={profile.username} postCount={postCountError ? null : (postCount ?? 0)} />
          <div className="mt-4 flex flex-wrap items-start gap-2">
            <OwnProfileActions profileId={profile.id} />
            <FollowButton profileId={profile.id} showCounts={false} />
            <StartConversationButton otherUserId={profile.id} />
            <BlockButton otherUserId={profile.id} />
          </div>

          {profile.bio && <section className="mt-9 border-t border-gray-200 pt-7 dark:border-gray-800">
            <h2 className="text-base font-bold"><LocalizedText k="profileSocial.about" /></h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-gray-600 dark:text-gray-300">{profile.bio}</p>
          </section>}

          <section className="mt-9 border-t border-gray-200 pt-7 dark:border-gray-800">
            <h2 className="text-base font-bold"><LocalizedText k="profileSocial.skills" /></h2>
            {skills.length ? (
              <div className="mt-4 space-y-5">
                {Array.from(skillsByCategory.entries()).map(([category, group]) => {
                  const meta = categoryMeta[category] ?? {
                    label: category,
                    chipClasses: "bg-primary/10 text-primary",
                  };
                  return (
                    <div key={category}>
                      <h3 className="text-sm font-semibold text-gray-600">{meta.label}</h3>
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {group.map((skill) => (
                          <li key={skill.id} className={`rounded-full px-3 py-1.5 text-sm font-medium ${meta.chipClasses}`}>{skill.name}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ) : <p className="mt-3 text-sm text-gray-600"><LocalizedText k="profileSocial.noSkills" /></p>}
          </section>

          {(
            <section id="profile-posts" data-testid="profile-posts" className="mt-9 scroll-mt-24 border-t border-gray-200 pt-7 dark:border-gray-800">
              <h2 className="text-base font-bold"><LocalizedText k="profileSocial.posts" /></h2>
              {postsError ? (
                <p role="alert" className="mt-3 text-sm font-medium text-coral"><LocalizedText k="profileSocial.postsError" /></p>
              ) : posts.length === 0 ? (
                <p className="mt-3 text-sm text-gray-600"><LocalizedText k="profileSocial.noPosts" /></p>
              ) : null}
              {posts.length > 0 && (
                <div className="mt-4">
                  <ProfilePostGrid posts={posts} />
                  <h3 className="mt-8 text-sm font-extrabold text-gray-600 dark:text-gray-300"><LocalizedText k="profileSocial.allPosts" /></h3>
                </div>
              )}
              <ul className="mt-4 space-y-4">
                {posts.map((post) => (
                  <li key={post.id} id={`post-${post.id}`} className="scroll-mt-24 rounded-[1.5rem] bg-pastel-sky/50 p-4 ring-1 ring-border-light dark:bg-night dark:ring-white/10">
                    <p className="whitespace-pre-wrap text-sm leading-8 text-gray-700 dark:text-gray-200">{post.body}</p>
                    <PostMediaForPost postId={post.id} />
                    <PostSocialBar postId={post.id} authorId={post.author_id} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <time dateTime={post.created_at} className="text-xs text-gray-600">
                        {formatDate("ar", post.created_at)}
                      </time>
                      <span className="flex items-center gap-3">
                        <ReportButton targetType="post" targetId={post.id} />
                        <DeletePostButton postId={post.id} authorId={post.author_id} />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {servicesError && (
            <p role="alert" className="mt-9 border-t border-gray-200 pt-7 text-sm font-medium text-coral dark:border-gray-800"><LocalizedText k="profileSocial.servicesError" /></p>
          )}
          {services.length > 0 && (
            <section className="mt-9 border-t border-gray-200 pt-7 dark:border-gray-800">
              <h2 className="text-base font-bold"><LocalizedText k="profileSocial.services" /></h2>
              <ul className="mt-4 space-y-3">
                {services.map((service) => (
                  <li key={service.id}>
                    <Link href={`/services/${service.id}`} className="block rounded-xl bg-gray-50 p-4 transition hover:border-primary dark:bg-night">
                      <span className="font-bold">{service.title}</span>
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{categoryLabels[service.category]}</span>
                        {service.price_note && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night-raised dark:text-gray-300">{service.price_note}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-9 border-t border-gray-200 pt-7 dark:border-gray-800">
            <h2 className="text-base font-bold"><LocalizedText k="profileSocial.reviews" /></h2>
            {reviewsError ? (
              <p role="alert" className="mt-3 text-sm font-medium text-coral"><LocalizedText k="profileSocial.reviewsError" /></p>
            ) : reviews.length ? (
              <>
                <p className="mt-2 text-sm text-gray-600">
                  <LocalizedText k="profileSocial.averageRating" /> {ratingAverage?.toFixed(1)} · {reviews.length} <LocalizedText k="profileSocial.ofReviews" />
                </p>
                <ul className="mt-4 space-y-3">
                  {reviews.map((review) => (
                    <li key={review.id} className="rounded-xl bg-gray-50 p-4 dark:bg-night">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{reviewerNames.get(review.reviewer_id) ?? "مهني"}</span>
                        <span aria-label={`${review.rating} من 5`} className="text-amber-400">{"★".repeat(review.rating)}</span>
                        <time dateTime={review.created_at} className="text-xs text-gray-600">
                          {formatDate("ar", review.created_at)}
                        </time>
                      </div>
                      {review.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-gray-600 dark:text-gray-300">{review.body}</p>}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-3 text-sm text-gray-600"><LocalizedText k="profileSocial.noReviews" /></p>
            )}
            <ReviewForm revieweeId={profile.id} />
          </section>

          <div className="mt-10 flex flex-wrap items-start gap-3 border-t border-gray-200 pt-7 dark:border-gray-800">
            <Link href="/explore?tab=people" className="inline-flex min-h-11 items-center rounded-full bg-pastel-yellow px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-pastel-mint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <LocalizedText k="profileSocial.discoverMore" />
            </Link>
          </div>
          <div className="mt-4">
            <ReportButton targetType="profile" targetId={profile.id} />
          </div>
        </div>
      </article>
      </LocaleShell>
    </main>
  );
}

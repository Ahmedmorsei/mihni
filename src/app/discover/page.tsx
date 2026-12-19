import Image from "next/image";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { availabilityStatusSchema } from "@/lib/profileIdentity";
import {
  DISCOVER_PAGE_SIZE,
  buildDiscoverHref,
  escapeIlikeTerm,
  parseDiscoverParams,
  splitVisibleSkills,
  type DiscoverParams,
} from "@/lib/discover";
import { avatarInitial } from "@/lib/avatarInitial";
import EmptyState from "@/components/EmptyState";
import ListPageHeader from "@/components/ListPageHeader";

export const metadata = { title: "اكتشف المحترفين" };
export const dynamic = "force-dynamic";

const availabilityLabels = {
  available: "متاح للعمل",
  busy: "مشغول حالياً",
  unavailable: "غير متاح",
} as const;

const availabilityDotClasses = {
  available: "bg-emerald-500",
  busy: "bg-amber-500",
  unavailable: "bg-gray-400",
} as const;

// Anonymous client only. RLS and column grants limit reads to published
// profiles and their public fields; no private data is selected.
const supabase = createSupabaseServerClient();

type Skill = { id: string; name: string; slug: string; category: string };

type Profile = {
  id: string;
  full_name: string | null;
  username: string;
  avatar_url: string | null;
  headline: string | null;
  location: string | null;
  account_type: string;
  availability_status: string;
};

const focusClasses =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const inputClasses = `min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950 ${focusClasses}`;

async function loadDiscover(params: DiscoverParams, skills: Skill[]) {
  const { count: publishedCount, error: publishedError } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .not("username", "is", null);
  if (publishedError) throw publishedError;

  let skillProfileIds: string[] | null = null;
  if (params.skill) {
    const skill = skills.find((item) => item.slug === params.skill);
    if (!skill) {
      skillProfileIds = [];
    } else {
      const { data, error } = await supabase
        .from("profile_skills")
        .select("profile_id")
        .eq("skill_id", skill.id);
      if (error) throw error;
      skillProfileIds = (data ?? []).map((row) => row.profile_id as string);
    }
  }

  const limit = params.batches * DISCOVER_PAGE_SIZE;
  let query = supabase
    .from("profiles")
    .select(
      "id,full_name,username,avatar_url,headline,location,account_type,availability_status",
      { count: "exact" }
    )
    .not("username", "is", null);

  if (skillProfileIds !== null) {
    query = query.in(
      "id",
      skillProfileIds.length
        ? skillProfileIds
        : ["00000000-0000-0000-0000-000000000000"]
    );
  }
  if (params.q) {
    const term = escapeIlikeTerm(params.q);
    query = query.or(
      `full_name.ilike."%${term}%",headline.ilike."%${term}%",username.ilike."%${term}%"`
    );
  }
  if (params.location) {
    query = query.ilike("location", `%${escapeIlikeTerm(params.location)}%`);
  }
  if (params.availability) {
    query = query.eq("availability_status", params.availability);
  }
  if (params.accountType) {
    query = query.eq("account_type", params.accountType);
  }

  // Deterministic ordering with username as the unique tie-breaker keeps
  // offset batches stable and duplicate-free.
  const { data, error, count } = await query
    .order("availability_status", { ascending: true })
    .order("full_name", { ascending: true })
    .order("username", { ascending: true })
    .range(0, limit);
  if (error) throw error;

  const rows = (data ?? []) as Profile[];
  const hasMore = rows.length > limit;
  const profiles = rows.slice(0, limit);

  // Skills are fetched only for the current batch, in two queries total.
  const skillsByProfile = new Map<string, Skill[]>();
  if (profiles.length) {
    const profileIds = profiles.map((profile) => profile.id);
    const { data: assignments, error: assignmentsError } = await supabase
      .from("profile_skills")
      .select("profile_id,skill_id")
      .in("profile_id", profileIds);
    if (assignmentsError) throw assignmentsError;

    const skillIds = Array.from(
      new Set((assignments ?? []).map((row) => row.skill_id as string))
    );
    const skillsById = new Map<string, Skill>();
    if (skillIds.length) {
      const { data: skillRows, error: skillsError } = await supabase
        .from("skills")
        .select("id,name,slug,category")
        .in("id", skillIds)
        .order("name");
      if (skillsError) throw skillsError;
      for (const skill of (skillRows ?? []) as Skill[]) {
        skillsById.set(skill.id, skill);
      }
    }

    for (const row of assignments ?? []) {
      const skill = skillsById.get(row.skill_id as string);
      if (!skill) continue;
      const list = skillsByProfile.get(row.profile_id as string) ?? [];
      list.push(skill);
      skillsByProfile.set(row.profile_id as string, list);
    }
  }

  return {
    publishedCount: publishedCount ?? 0,
    profiles,
    total: count ?? profiles.length,
    hasMore,
    skillsByProfile,
  };
}

function FilterChip({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-pastel-yellow px-3 py-1.5 text-sm font-bold text-gray-800 ${focusClasses}`}
    >
      {label}
      <span aria-hidden="true">×</span>
      <span className="sr-only">إزالة هذا الفلتر</span>
    </Link>
  );
}

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  let skills: Skill[] = [];
  try {
    const { data, error } = await supabase
      .from("skills")
      .select("id,name,slug,category")
      .order("name");
    if (error) throw error;
    skills = (data ?? []) as Skill[];

    const params = parseDiscoverParams(
      searchParams,
      skills.map((skill) => skill.slug)
    );
    const { publishedCount, profiles, total, hasMore, skillsByProfile } =
      await loadDiscover(params, skills);

    const activeSkill = skills.find((skill) => skill.slug === params.skill);
    const hasActiveFilters = Boolean(
      params.q || params.skill || params.location || params.availability || params.accountType
    );

    return (
      <section dir="rtl" className="mihni-rise mx-auto my-4 max-w-6xl rounded-[2.5rem] bg-white px-4 py-10 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-14 dark:bg-night-raised">
        <ListPageHeader eyebrow="اكتشف" title="اكتشف المحترفين" subtitle="ابحث عن أصحاب المهارات والشركات وتصفح ملفاتهم المهنية." />
        <nav aria-label="روابط سريعة" className="mt-4 flex flex-wrap gap-2">
          <Link href="/opportunities" className={`inline-flex min-h-11 items-center rounded-full bg-pastel-yellow px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light ${focusClasses}`}>فرص العمل</Link>
          <Link href="/services" className={`inline-flex min-h-11 items-center rounded-full bg-pastel-mint px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light ${focusClasses}`}>الخدمات</Link>
          <Link href="/requests" className={`inline-flex min-h-11 items-center rounded-full bg-pastel-pink px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light ${focusClasses}`}>الطلبات</Link>
        </nav>

        <details className="mt-6 rounded-2xl border border-border-light bg-white p-3 dark:border-gray-800 dark:bg-gray-950 lg:hidden" open={hasActiveFilters}>
          <summary className="flex min-h-11 cursor-pointer items-center justify-between px-2 font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">البحث والفلاتر<span aria-hidden="true" className="text-gray-600">▾</span></summary>
          <form method="get" action="/discover" className="mt-3 grid gap-3">
            <div>
              <label htmlFor="discover-q-m" className="mb-1 block text-sm font-medium">البحث</label>
              <input id="discover-q-m" name="q" type="search" defaultValue={params.q} placeholder="الاسم أو المسمى أو اسم المستخدم" className={inputClasses} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="discover-skill-m" className="mb-1 block text-sm font-medium">المهارة</label>
                <select id="discover-skill-m" name="skill" defaultValue={params.skill} className={inputClasses}>
                  <option value="">كل المهارات</option>
                  {skills.map((skill) => (<option key={skill.id} value={skill.slug}>{skill.name}</option>))}
                </select>
              </div>
              <div>
                <label htmlFor="discover-availability-m" className="mb-1 block text-sm font-medium">حالة التوفر</label>
                <select id="discover-availability-m" name="availability" defaultValue={params.availability} className={inputClasses}>
                  <option value="">الكل</option><option value="available">متاح للعمل</option><option value="busy">مشغول حالياً</option><option value="unavailable">غير متاح</option>
                </select>
              </div>
              <div>
                <label htmlFor="discover-location-m" className="mb-1 block text-sm font-medium">الموقع</label>
                <input id="discover-location-m" name="location" type="text" defaultValue={params.location} placeholder="مثال: القاهرة" className={inputClasses} />
              </div>
              <div>
                <label htmlFor="discover-account-type-m" className="mb-1 block text-sm font-medium">نوع الحساب</label>
                <select id="discover-account-type-m" name="account_type" defaultValue={params.accountType} className={inputClasses}>
                  <option value="">الكل</option><option value="professional">مهني</option><option value="company">شركة</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={`min-h-11 flex-1 rounded-full bg-true-black px-5 text-sm font-extrabold text-white ${focusClasses}`}>بحث</button>
              {hasActiveFilters && (<Link href="/discover" className={`inline-flex min-h-11 items-center rounded-full border border-gray-300 px-4 text-sm font-semibold dark:border-gray-700 ${focusClasses}`}>مسح</Link>)}
            </div>
          </form>
        </details>
        <form method="get" action="/discover" className="mt-8 hidden gap-4 sm:grid-cols-2 lg:grid lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="discover-q" className="mb-1.5 block text-sm font-medium">
              البحث
            </label>
            <input
              id="discover-q"
              name="q"
              type="search"
              defaultValue={params.q}
              placeholder="ابحث بالاسم أو المسمى أو اسم المستخدم"
              className={inputClasses}
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="discover-skill" className="mb-1.5 block text-sm font-medium">
              المهارة
            </label>
            <select id="discover-skill" name="skill" defaultValue={params.skill} className={inputClasses}>
              <option value="">كل المهارات</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.slug}>
                  {skill.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="discover-location" className="mb-1.5 block text-sm font-medium">
              الموقع
            </label>
            <input
              id="discover-location"
              name="location"
              type="text"
              defaultValue={params.location}
              placeholder="مثال: القاهرة"
              className={inputClasses}
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="discover-availability" className="mb-1.5 block text-sm font-medium">
              حالة التوفر
            </label>
            <select
              id="discover-availability"
              name="availability"
              defaultValue={params.availability}
              className={inputClasses}
            >
              <option value="">الكل</option>
              <option value="available">متاح للعمل</option>
              <option value="busy">مشغول حالياً</option>
              <option value="unavailable">غير متاح</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="discover-account-type" className="mb-1.5 block text-sm font-medium">
              نوع الحساب
            </label>
            <select
              id="discover-account-type"
              name="account_type"
              defaultValue={params.accountType}
              className={inputClasses}
            >
              <option value="">الكل</option>
              <option value="professional">مهني</option>
              <option value="company">شركة</option>
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-1 lg:flex-col lg:items-stretch lg:justify-end">
            <button
              type="submit"
              className={`min-h-11 rounded-full bg-true-black px-5 py-2.5 text-sm font-extrabold text-white ${focusClasses}`}
            >
              بحث
            </button>
            {hasActiveFilters && (
              <Link
                href="/discover"
                className={`inline-flex min-h-11 items-center rounded-full border border-gray-300 px-4 text-sm font-extrabold dark:border-gray-700 ${focusClasses}`}
              >
                مسح كل الفلاتر
              </Link>
            )}
          </div>
        </form>

        {hasActiveFilters && (
          <div className="mt-5 flex flex-wrap gap-2" aria-label="الفلاتر النشطة">
            {params.q && (
              <FilterChip
                label={`بحث: ${params.q}`}
                href={buildDiscoverHref(params, { q: "", batches: 1 })}
              />
            )}
            {activeSkill && (
              <FilterChip
                label={`مهارة: ${activeSkill.name}`}
                href={buildDiscoverHref(params, { skill: "", batches: 1 })}
              />
            )}
            {params.location && (
              <FilterChip
                label={`موقع: ${params.location}`}
                href={buildDiscoverHref(params, { location: "", batches: 1 })}
              />
            )}
            {params.availability && (
              <FilterChip
                label={availabilityLabels[params.availability]}
                href={buildDiscoverHref(params, { availability: "", batches: 1 })}
              />
            )}
            {params.accountType && (
              <FilterChip
                label={params.accountType === "company" ? "شركة" : "مهني"}
                href={buildDiscoverHref(params, { accountType: "", batches: 1 })}
              />
            )}
          </div>
        )}

        <p aria-live="polite" className="mt-5 text-sm font-semibold text-gray-600 dark:text-gray-300">
          {profiles.length ? `عدد النتائج: ${total}` : ""}
        </p>

        {publishedCount === 0 ? (
          <EmptyState title="لا توجد ملفات منشورة بعد" description="أكمل ملفك المهني واختر اسم مستخدم ليظهر ملفك هنا." ctaHref="/profile" ctaLabel="أكمل ملفك المهني" />
        ) : profiles.length === 0 ? (
          <EmptyState title="لا توجد نتائج مطابقة" description="جرّب تعديل البحث أو إزالة بعض الفلاتر." ctaHref="/discover" ctaLabel="مسح كل الفلاتر" ctaVariant="secondary" />
        ) : (
          <>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {profiles.map((profile, index) => {
                const availability = availabilityStatusSchema.safeParse(
                  profile.availability_status
                );
                const profileSkills = skillsByProfile.get(profile.id) ?? [];
                const { visible, remaining } = splitVisibleSkills(profileSkills);
                return (
                  <li key={profile.id} data-testid="discover-profile-card">
                    <Link
                      href={`/pro/${profile.username}`}
                      style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }} className={`mihni-rise mihni-card flex h-full gap-4 rounded-[2rem] p-5 ${["bg-ref-sky","bg-ref-cream","bg-ref-lavender","bg-ref-mint"][index % 4]} dark:bg-gray-950 ${focusClasses}`}
                    >
                      {profile.avatar_url ? (
                        <Image
                          src={profile.avatar_url}
                          alt={`الصورة الشخصية لـ ${profile.full_name ?? "المهني"}`}
                          width={64}
                          height={64}
                          unoptimized
                          className="h-16 w-16 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender text-2xl font-extrabold text-true-black ring-4 ring-white dark:ring-night-raised"
                        >
                          {avatarInitial(profile.full_name || profile.username)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">{profile.full_name || profile.username}</span>
                          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                            {profile.account_type === "company" ? "شركة" : "مهني"}
                          </span>
                        </div>
                        {profile.headline && (
                          <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">{profile.headline}</p>
                        )}
                        {profile.location && (
                          <p className="mt-1 text-sm font-semibold text-gray-600 dark:text-gray-300"><bdi>{profile.location}</bdi></p>
                        )}
                        {availability.success && (
                          <p className={`mt-2 inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-sm font-bold ${availability.data === "available" ? "bg-pastel-mint text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"}`}>
                            <span
                              aria-hidden="true"
                              className={`h-2 w-2 rounded-full ${availabilityDotClasses[availability.data]}`}
                            />
                            {availabilityLabels[availability.data]}
                          </p>
                        )}
                        {visible.length > 0 && (
                          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="المهارات">
                            {visible.map((skill) => (
                              <li
                                key={skill.id}
                                className="rounded-full bg-pastel-blue px-2.5 py-1 text-xs font-bold text-gray-800 dark:bg-primary/20 dark:text-gray-100"
                              >
                                {skill.name}
                              </li>
                            ))}
                            {remaining > 0 && (
                              <li className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                +{remaining}
                              </li>
                            )}
                          </ul>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {hasMore && (
              <div className="mt-8 text-center">
                <Link
                  href={buildDiscoverHref(params, { batches: params.batches + 1 })}
                  className={`inline-flex min-h-11 items-center rounded-full border border-gray-300 bg-white px-6 text-sm font-extrabold text-true-black dark:border-gray-700 dark:bg-night dark:text-soft-white ${focusClasses}`}
                >
                  عرض المزيد
                </Link>
              </div>
            )}
          </>
        )}
      </section>
    );
  } catch {
    const params = parseDiscoverParams(
      searchParams,
      skills.map((skill) => skill.slug)
    );
    return (
      <section dir="rtl" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-bold">اكتشف المحترفين</h1>
        <EmptyState tone="error" title="حدث خطأ أثناء تحميل النتائج" description="تحقق من اتصالك ثم حاول مرة أخرى." ctaHref={buildDiscoverHref(params)} ctaLabel="إعادة المحاولة" />
      </section>
    );
  }
}

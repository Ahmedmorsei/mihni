import Image from "next/image";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { availabilityStatusSchema } from "@/lib/profileIdentity";
import {
  DISCOVER_PAGE_SIZE,
  buildDiscoverHref,
  escapeIlikeTerm,
  parseDiscoverParams,
  splitVisibleSkills,
  type DiscoverParams,
} from "@/lib/discover";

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

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Anonymous client only. RLS and column grants limit reads to published
// profiles and their public fields; no private data is selected.
const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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
const inputClasses = `w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950 ${focusClasses}`;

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
      className={`inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary ${focusClasses}`}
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
      <section dir="rtl" className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="text-3xl font-bold">اكتشف المحترفين</h1>
        <p className="mt-2 text-gray-600 dark:text-gray-300">
          ابحث عن أصحاب المهارات والشركات وتصفح ملفاتهم المهنية.
        </p>

        <form method="get" action="/discover" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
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
          <div>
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
          <div>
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
          <div>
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
          <div>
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
          <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-5">
            <button
              type="submit"
              className={`rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white ${focusClasses}`}
            >
              بحث
            </button>
            {hasActiveFilters && (
              <Link
                href="/discover"
                className={`rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold dark:border-gray-700 ${focusClasses}`}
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

        <p aria-live="polite" className="mt-6 text-sm text-gray-500">
          {profiles.length ? `عدد النتائج: ${total}` : ""}
        </p>

        {publishedCount === 0 ? (
          <div className="mt-8 rounded-2xl border border-gray-200 p-8 text-center dark:border-gray-800">
            <p className="font-semibold">لا توجد ملفات منشورة بعد</p>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              أكمل ملفك المهني واختر اسم مستخدم ليظهر ملفك هنا.
            </p>
            <Link
              href="/profile"
              className={`mt-5 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white ${focusClasses}`}
            >
              أكمل ملفك المهني
            </Link>
          </div>
        ) : profiles.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-gray-200 p-8 text-center dark:border-gray-800">
            <p className="font-semibold">لا توجد نتائج مطابقة</p>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              جرّب تعديل البحث أو إزالة بعض الفلاتر.
            </p>
            <Link
              href="/discover"
              className={`mt-5 inline-block rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-semibold dark:border-gray-700 ${focusClasses}`}
            >
              مسح كل الفلاتر
            </Link>
          </div>
        ) : (
          <>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {profiles.map((profile) => {
                const availability = availabilityStatusSchema.safeParse(
                  profile.availability_status
                );
                const profileSkills = skillsByProfile.get(profile.id) ?? [];
                const { visible, remaining } = splitVisibleSkills(profileSkills);
                return (
                  <li key={profile.id}>
                    <Link
                      href={`/pro/${profile.username}`}
                      className={`flex h-full gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-950 ${focusClasses}`}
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
                          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gray-100 text-2xl text-gray-400 dark:bg-gray-800"
                        >
                          م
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
                          <p className="mt-1 text-sm text-gray-500">{profile.location}</p>
                        )}
                        {availability.success && (
                          <p className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-primary">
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
                                className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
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
                  className={`inline-block rounded-lg border border-gray-300 px-6 py-2.5 text-sm font-semibold dark:border-gray-700 ${focusClasses}`}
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
        <div className="mt-8 rounded-2xl border border-gray-200 p-8 text-center dark:border-gray-800">
          <p className="font-semibold">حدث خطأ أثناء تحميل النتائج</p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            تحقق من اتصالك ثم حاول مرة أخرى.
          </p>
          <Link
            href={buildDiscoverHref(params)}
            className={`mt-5 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white ${focusClasses}`}
          >
            إعادة المحاولة
          </Link>
        </div>
      </section>
    );
  }
}

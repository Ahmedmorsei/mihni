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
import { LocalizedText } from "@/components/Localized";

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
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const inputClasses = `min-h-11 w-full rounded-[10px] border border-line bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition focus:bg-surface ${focusClasses}`;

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
      { count: "exact" },
    )
    .not("username", "is", null);

  if (skillProfileIds !== null) {
    query = query.in(
      "id",
      skillProfileIds.length
        ? skillProfileIds
        : ["00000000-0000-0000-0000-000000000000"],
    );
  }
  if (params.q) {
    const term = escapeIlikeTerm(params.q);
    query = query.or(
      `full_name.ilike."%${term}%",headline.ilike."%${term}%",username.ilike."%${term}%"`,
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
      new Set((assignments ?? []).map((row) => row.skill_id as string)),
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
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-sand-soft px-3 py-1.5 text-sm font-bold text-sand-text ring-1 ring-line ${focusClasses}`}
    >
      {label}
      <span aria-hidden="true">×</span>
      <span className="sr-only">إزالة هذا الفلتر</span>
    </Link>
  );
}

export default async function DiscoverPage({
  searchParams: searchParamsPromise,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await searchParamsPromise;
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
      skills.map((skill) => skill.slug),
    );
    const { publishedCount, profiles, total, hasMore, skillsByProfile } =
      await loadDiscover(params, skills);

    const activeSkill = skills.find((skill) => skill.slug === params.skill);
    const hasActiveFilters = Boolean(
      params.q ||
      params.skill ||
      params.location ||
      params.availability ||
      params.accountType,
    );

    return (
      <section
        dir="rtl"
        className="mihni-rise mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8"
      >
        <ListPageHeader
          eyebrow="اكتشف"
          title={<LocalizedText k="discover.title" />}
          subtitle="ابحث عن أصحاب المهارات والشركات وتصفح ملفاتهم المهنية."
        />
        <nav
          aria-label="روابط سريعة"
          className="mihni-segmented mt-5 max-w-full overflow-x-auto"
        >
          <Link href="/opportunities" className={focusClasses}>
            فرص العمل
          </Link>
          <Link href="/services" className={focusClasses}>
            الخدمات
          </Link>
          <Link href="/requests" className={focusClasses}>
            الطلبات
          </Link>
        </nav>

        <details
          className="mt-5 rounded-[18px] border border-line bg-surface p-4 shadow-card lg:hidden"
          open={hasActiveFilters}
        >
          <summary className="flex min-h-11 cursor-pointer items-center justify-between px-2 font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            البحث والفلاتر
            <span aria-hidden="true" className="text-ink-2">
              ▾
            </span>
          </summary>
          <form method="get" action="/discover" className="mt-3 grid gap-3">
            <div>
              <label
                htmlFor="discover-q-m"
                className="mb-1 block text-sm font-medium"
              >
                البحث
              </label>
              <input
                id="discover-q-m"
                name="q"
                type="search"
                defaultValue={params.q}
                placeholder="الاسم أو المسمى أو اسم المستخدم"
                className={inputClasses}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="discover-skill-m"
                  className="mb-1 block text-sm font-medium"
                >
                  المهارة
                </label>
                <select
                  id="discover-skill-m"
                  name="skill"
                  defaultValue={params.skill}
                  className={inputClasses}
                >
                  <option value="">كل المهارات</option>
                  {skills.map((skill) => (
                    <option key={skill.id} value={skill.slug}>
                      {skill.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="discover-availability-m"
                  className="mb-1 block text-sm font-medium"
                >
                  حالة التوفر
                </label>
                <select
                  id="discover-availability-m"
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
                <label
                  htmlFor="discover-location-m"
                  className="mb-1 block text-sm font-medium"
                >
                  الموقع
                </label>
                <input
                  id="discover-location-m"
                  name="location"
                  type="text"
                  defaultValue={params.location}
                  placeholder="مثال: القاهرة"
                  className={inputClasses}
                />
              </div>
              <div>
                <label
                  htmlFor="discover-account-type-m"
                  className="mb-1 block text-sm font-medium"
                >
                  نوع الحساب
                </label>
                <select
                  id="discover-account-type-m"
                  name="account_type"
                  defaultValue={params.accountType}
                  className={inputClasses}
                >
                  <option value="">الكل</option>
                  <option value="professional">مهني</option>
                  <option value="company">شركة</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className={`min-h-11 flex-1 rounded-[10px] bg-ink px-5 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white ${focusClasses}`}
              >
                بحث
              </button>
              {hasActiveFilters && (
                <Link
                  href="/discover"
                  className={`inline-flex min-h-11 items-center rounded-[10px] bg-canvas px-4 text-sm font-extrabold text-ink ring-1 ring-line ${focusClasses}`}
                >
                  مسح
                </Link>
              )}
            </div>
          </form>
        </details>
        <form
          method="get"
          action="/discover"
          className="mt-6 hidden gap-4 rounded-[18px] border border-line bg-surface p-5 shadow-card sm:grid-cols-2 lg:grid lg:grid-cols-12"
        >
          <div className="sm:col-span-2 lg:col-span-3">
            <label
              htmlFor="discover-q"
              className="mb-1.5 block text-sm font-medium"
            >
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
            <label
              htmlFor="discover-skill"
              className="mb-1.5 block text-sm font-medium"
            >
              المهارة
            </label>
            <select
              id="discover-skill"
              name="skill"
              defaultValue={params.skill}
              className={inputClasses}
            >
              <option value="">كل المهارات</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.slug}>
                  {skill.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label
              htmlFor="discover-location"
              className="mb-1.5 block text-sm font-medium"
            >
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
            <label
              htmlFor="discover-availability"
              className="mb-1.5 block text-sm font-medium"
            >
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
            <label
              htmlFor="discover-account-type"
              className="mb-1.5 block text-sm font-medium"
            >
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
              className={`min-h-11 rounded-[10px] bg-ink px-5 py-2.5 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white ${focusClasses}`}
            >
              بحث
            </button>
            {hasActiveFilters && (
              <Link
                href="/discover"
                className={`inline-flex min-h-11 items-center justify-center rounded-[10px] bg-canvas px-4 text-sm font-extrabold text-ink ring-1 ring-line ${focusClasses}`}
              >
                مسح كل الفلاتر
              </Link>
            )}
          </div>
        </form>

        {hasActiveFilters && (
          <div
            className="mt-5 flex flex-wrap gap-2"
            aria-label="الفلاتر النشطة"
          >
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
                href={buildDiscoverHref(params, {
                  availability: "",
                  batches: 1,
                })}
              />
            )}
            {params.accountType && (
              <FilterChip
                label={params.accountType === "company" ? "شركة" : "مهني"}
                href={buildDiscoverHref(params, {
                  accountType: "",
                  batches: 1,
                })}
              />
            )}
          </div>
        )}

        <p aria-live="polite" className="mt-5 text-sm font-semibold text-ink-2">
          {profiles.length ? `عدد النتائج: ${total}` : ""}
        </p>

        {publishedCount === 0 ? (
          <EmptyState
            title="لا توجد ملفات منشورة بعد"
            description="أكمل ملفك المهني واختر اسم مستخدم ليظهر ملفك هنا."
            ctaHref="/profile"
            ctaLabel="أكمل ملفك المهني"
          />
        ) : profiles.length === 0 ? (
          <EmptyState
            title="لا توجد نتائج مطابقة"
            description="جرّب تعديل البحث أو إزالة بعض الفلاتر."
            ctaHref="/discover"
            ctaLabel="مسح كل الفلاتر"
            ctaVariant="secondary"
          />
        ) : (
          <>
            <ul className="mt-5 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3">
              {profiles.map((profile, index) => {
                const availability = availabilityStatusSchema.safeParse(
                  profile.availability_status,
                );
                const profileSkills = skillsByProfile.get(profile.id) ?? [];
                const { visible, remaining } =
                  splitVisibleSkills(profileSkills);
                return (
                  <li key={profile.id} data-testid="discover-profile-card">
                    <Link
                      href={`/pro/${profile.username}`}
                      style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }}
                      className={`mihni-rise mihni-card flex h-full flex-col rounded-[18px] bg-surface p-5 shadow-card ${focusClasses}`}
                    >
                      {profile.avatar_url ? (
                        <Image
                          src={profile.avatar_url}
                          alt={`الصورة الشخصية لـ ${profile.full_name ?? "المهني"}`}
                          width={48}
                          height={48}
                          unoptimized
                          className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-brand-soft"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-extrabold text-brand ring-2 ring-canvas"
                        >
                          {avatarInitial(profile.full_name || profile.username)}
                        </div>
                      )}
                      <div className="mt-3 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-extrabold text-ink">
                            {profile.full_name || profile.username}
                          </span>
                          <span className="mihni-chip mihni-chip-neutral">
                            {profile.account_type === "company"
                              ? "شركة"
                              : "مهني"}
                          </span>
                        </div>
                        {profile.headline && (
                          <p className="mt-1.5 line-clamp-2 text-[13px] leading-6 text-ink-2">
                            {profile.headline}
                          </p>
                        )}
                        {profile.location && (
                          <p className="mt-1 text-xs font-semibold text-ink-3">
                            <bdi>{profile.location}</bdi>
                          </p>
                        )}
                        {availability.success && (
                          <p
                            className={`mihni-chip mt-3 ${availability.data === "available" ? "mihni-chip-jade" : availability.data === "busy" ? "mihni-chip-sand" : "mihni-chip-neutral"}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-2 w-2 rounded-full ${availabilityDotClasses[availability.data]}`}
                            />
                            {availabilityLabels[availability.data]}
                          </p>
                        )}
                        {visible.length > 0 && (
                          <ul
                            className="mt-3 flex flex-wrap gap-1.5"
                            aria-label="المهارات"
                          >
                            {visible.map((skill) => (
                              <li
                                key={skill.id}
                                className="mihni-chip mihni-chip-blue"
                              >
                                {skill.name}
                              </li>
                            ))}
                            {remaining > 0 && (
                              <li className="mihni-chip mihni-chip-neutral">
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
                  href={buildDiscoverHref(params, {
                    batches: params.batches + 1,
                  })}
                  className={`inline-flex min-h-11 items-center rounded-[10px] bg-canvas px-6 text-sm font-extrabold text-ink ring-1 ring-line transition hover:bg-surface ${focusClasses}`}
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
      skills.map((skill) => skill.slug),
    );
    return (
      <section dir="rtl" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-[28px] font-extrabold leading-[1.35] text-ink">
          <LocalizedText k="discover.title" />
        </h1>
        <EmptyState
          tone="error"
          title={<LocalizedText k="discover.loadError" />}
          description={<LocalizedText k="discover.loadErrorHint" />}
          ctaHref={buildDiscoverHref(params)}
          ctaLabel={<LocalizedText k="discover.retry" />}
        />
      </section>
    );
  }
}

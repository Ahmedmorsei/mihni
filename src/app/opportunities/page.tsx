import Image from "next/image";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { escapeIlikeTerm } from "@/lib/discover";
import {
  jobTypeLabels,
  jobTypes,
  parseJobParams,
  workModeLabels,
  workModes,
  type JobRow,
} from "@/lib/jobs";
import EmptyState from "@/components/EmptyState";
import { avatarInitial } from "@/lib/avatarInitial";
import ListPageHeader from "@/components/ListPageHeader";

export const dynamic = "force-dynamic";
export const metadata = { title: "فرص العمل" };

const supabase = createSupabaseServerClient();

type Poster = { id: string; full_name: string | null; username: string; avatar_url: string | null };

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const params = parseJobParams(searchParams);
  const hasFilters = Boolean(params.q || params.jobType || params.workMode || params.location);

  let query = supabase
    .from("jobs")
    .select("id,poster_id,title,description,job_type,work_mode,location,status,created_at")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(50);
  if (params.q) {
    const term = escapeIlikeTerm(params.q);
    query = query.or(`title.ilike."%${term}%",description.ilike."%${term}%"`);
  }
  if (params.jobType) query = query.eq("job_type", params.jobType);
  if (params.workMode) query = query.eq("work_mode", params.workMode);
  if (params.location) query = query.ilike("location", `%${escapeIlikeTerm(params.location)}%`);

  const { data, error } = await query;
  // A load error is shown as an error state below, never as "no jobs".
  const jobs = (error ? [] : (data ?? [])) as JobRow[];

  const posters = new Map<string, Poster>();
  if (jobs.length) {
    const { data: rows } = await supabase
      .from("profiles")
      .select("id,full_name,username,avatar_url")
      .in("id", Array.from(new Set(jobs.map((job) => job.poster_id))))
      .not("username", "is", null);
    for (const row of (rows ?? []) as Poster[]) posters.set(row.id, row);
  }
  const visibleJobs = jobs.filter((job) => posters.has(job.poster_id));

  const inputClasses = "min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700 dark:bg-night-raised";

  return (
    <main dir="rtl" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <ListPageHeader eyebrow="فرص العمل" title="فرص مهنية حقيقية" subtitle="ابحث عن فرص عمل حقيقية من شركات ومهنيين يبحثون عن مهاراتك." />
      <nav aria-label="روابط سريعة" className="mt-4 flex flex-wrap gap-2">
        <Link href="/create/job" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">انشر فرصة</Link>
        <Link href="/discover" className="inline-flex min-h-11 items-center rounded-full bg-ref-sky px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">اكتشف المحترفين</Link>
      </nav>

      <form method="get" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-12" role="search">
        <label className="grid gap-1 text-sm font-medium sm:col-span-2 lg:col-span-4">
          بحث
          <input name="q" defaultValue={params.q} placeholder="عنوان الفرصة أو كلمة من الوصف" className={inputClasses} />
        </label>
        <label className="grid gap-1 text-sm font-medium lg:col-span-2">
          نوع الفرصة
          <select name="type" defaultValue={params.jobType} className={inputClasses}>
            <option value="">كل الأنواع</option>
            {jobTypes.map((type) => <option key={type} value={type}>{jobTypeLabels[type]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium lg:col-span-2">
          نمط العمل
          <select name="mode" defaultValue={params.workMode} className={inputClasses}>
            <option value="">كل الأنماط</option>
            {workModes.map((mode) => <option key={mode} value={mode}>{workModeLabels[mode]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium lg:col-span-2">
          الموقع
          <input name="location" defaultValue={params.location} placeholder="القاهرة" className={inputClasses} />
        </label>
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-2">
          <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">بحث</button>
          {hasFilters && <Link href="/opportunities" className="inline-flex min-h-11 items-center px-2 text-sm font-extrabold text-gray-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-gray-200">مسح الفلاتر</Link>}
        </div>
      </form>

      <p aria-live="polite" className="mt-6 text-sm font-semibold text-gray-600 dark:text-gray-300">
        {visibleJobs.length ? `${visibleJobs.length} فرصة مفتوحة` : ""}
      </p>

      {error ? (
        <EmptyState tone="error" title="تعذر تحميل الفرص" description="حدث خطأ أثناء التحميل. تحقق من اتصالك ثم حاول مرة أخرى." ctaHref="/opportunities" ctaLabel="إعادة المحاولة" />
      ) : visibleJobs.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {visibleJobs.map((job) => {
            const poster = posters.get(job.poster_id)!;
            return (
              <li key={job.id}>
                <Link href={`/opportunities/${job.id}`} className="block h-full rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-800 dark:bg-night-raised">
                  <span className="flex items-center gap-3">
                    {poster.avatar_url ? (
                      <Image src={poster.avatar_url} alt="" width={40} height={40} unoptimized className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender font-extrabold text-true-black">{avatarInitial(poster.full_name || poster.username)}</span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{poster.full_name || poster.username}</span>
                      <time dateTime={job.created_at} className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                        {formatDate("ar", job.created_at)}
                      </time>
                    </span>
                  </span>
                  <span className="mt-3 block text-lg font-bold">{job.title}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{jobTypeLabels[job.job_type]}</span>
                    <span className="rounded-full bg-turquoise/15 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-turquoise">{workModeLabels[job.work_mode]}</span>
                    {job.location && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night dark:text-gray-300">{job.location}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        hasFilters ? (
          <EmptyState title="لا توجد فرص مطابقة" description="جرّب تعديل البحث أو إزالة بعض الفلاتر." ctaHref="/opportunities" ctaLabel="مسح الفلاتر" ctaVariant="secondary" />
        ) : (
          <EmptyState title="لا توجد فرص مفتوحة بعد" description="عد قريباً، أو انشر أول فرصة ليصل إليها المحترفون." ctaHref="/create/job" ctaLabel="انشر فرصة" />
        )
      )}
    </main>
  );
}

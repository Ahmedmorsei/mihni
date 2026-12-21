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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = parseJobParams(await searchParams);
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

  const inputClasses = "min-h-11 rounded-[10px] border border-line bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

  return (
    <main dir="rtl" className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <ListPageHeader eyebrow="فرص العمل" title="فرص مهنية حقيقية" subtitle="ابحث عن فرص عمل حقيقية من شركات ومهنيين يبحثون عن مهاراتك." />
      <nav aria-label="روابط سريعة" className="mt-4 flex flex-wrap gap-2">
        <Link href="/create/job" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">انشر فرصة</Link>
        <Link href="/discover" className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">اكتشف المحترفين</Link>
      </nav>

      <form method="get" className="mt-6 grid gap-3 rounded-[18px] border border-line bg-surface p-5 shadow-card sm:grid-cols-2 lg:grid-cols-12" role="search">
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
          <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">بحث</button>
          {hasFilters && <Link href="/opportunities" className="inline-flex min-h-11 items-center px-2 text-sm font-extrabold text-ink-2 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ">مسح الفلاتر</Link>}
        </div>
      </form>

      <p aria-live="polite" className="mt-6 text-sm font-semibold text-ink-2">
        {visibleJobs.length ? `${visibleJobs.length} فرصة مفتوحة` : ""}
      </p>

      {error ? (
        <EmptyState tone="error" title="تعذر تحميل الفرص" description="حدث خطأ أثناء التحميل. تحقق من اتصالك ثم حاول مرة أخرى." ctaHref="/opportunities" ctaLabel="إعادة المحاولة" />
      ) : visibleJobs.length ? (
        <ul className="mt-5 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3">
          {visibleJobs.map((job) => {
            const poster = posters.get(job.poster_id)!;
            return (
              <li key={job.id}>
                <Link href={`/opportunities/${job.id}`} className="mihni-card flex h-full flex-col rounded-[18px] bg-surface p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  <span className="flex items-center gap-3">
                    {poster.avatar_url ? (
                      <Image src={poster.avatar_url} alt="" width={40} height={40} unoptimized className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black">{avatarInitial(poster.full_name || poster.username)}</span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{poster.full_name || poster.username}</span>
                      <time dateTime={job.created_at} className="block text-xs font-semibold text-ink-2">
                        {formatDate("ar", job.created_at)}
                      </time>
                    </span>
                  </span>
                  <span className="mt-3 block break-words text-lg font-bold leading-8">{job.title}</span>
                  {job.description && (
                    <span className="mt-1.5 line-clamp-2 block break-words text-sm leading-7 text-ink-2">{job.description}</span>
                  )}
                  <span className="mt-auto flex flex-wrap gap-1.5 pt-3">
                    <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">{jobTypeLabels[job.job_type]}</span>
                    <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line">{workModeLabels[job.work_mode]}</span>
                    {job.location && <span className="max-w-full break-words rounded-full bg-canvas px-2.5 py-1 text-xs font-medium text-ink-2">{job.location}</span>}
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

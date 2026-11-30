import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { jobTypeLabels, workModeLabels, type JobRow } from "@/lib/jobs";
import JobOwnerControls from "@/components/JobOwnerControls";
import StartConversationButton from "@/components/StartConversationButton";
import ReportButton from "@/components/ReportButton";

export const dynamic = "force-dynamic";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export default async function JobDetailPage({ params }: { params: { id: string } }) {
  const { data: job } = await supabase
    .from("jobs")
    .select("id,poster_id,title,description,job_type,work_mode,location,status,created_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!job) notFound();
  const row = job as JobRow;

  const { data: poster } = await supabase
    .from("profiles")
    .select("id,full_name,username,avatar_url,headline,location")
    .eq("id", row.poster_id)
    .not("username", "is", null)
    .maybeSingle();
  if (!poster) notFound();

  return (
    <main dir="rtl" className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/opportunities" className="text-sm font-semibold text-primary hover:underline">عودة إلى الفرص</Link>
      <article className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-night-raised">
        <div className="h-2 bg-gradient-to-l from-primary to-turquoise" />
        <div className="p-6 sm:p-10">
          <h1 className="text-2xl font-bold sm:text-3xl">{row.title}</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{jobTypeLabels[row.job_type]}</span>
            <span className="rounded-full bg-turquoise/15 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-turquoise">{workModeLabels[row.work_mode]}</span>
            {row.location && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night dark:text-gray-300">{row.location}</span>}
            {row.status === "closed" && <span className="rounded-full bg-coral/15 px-2.5 py-1 text-xs font-medium text-coral">مغلقة</span>}
          </div>
          <p className="mt-3 text-sm text-gray-500">
            نُشرت في <time dateTime={row.created_at}>{new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(row.created_at))}</time>
          </p>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">وصف الفرصة</h2>
            <p className="mt-3 whitespace-pre-wrap leading-8 text-gray-600 dark:text-gray-300">{row.description}</p>
          </section>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">صاحب الفرصة</h2>
            <Link href={`/pro/${poster.username}`} className="mt-3 flex items-center gap-3 rounded-xl bg-gray-50 p-4 transition hover:border-primary dark:bg-night">
              {poster.avatar_url ? (
                <Image src={poster.avatar_url} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-night-raised">م</span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-bold">{poster.full_name || poster.username}</span>
                {poster.headline && <span className="block truncate text-sm text-gray-500">{poster.headline}</span>}
                <span className="mt-1 block text-sm font-semibold text-primary">عرض الملف المهني</span>
              </span>
            </Link>
          </section>

          <div className="mt-6">
            <StartConversationButton otherUserId={row.poster_id} />
          </div>
          <div className="mt-4">
            <ReportButton targetType="job" targetId={row.id} />
          </div>

          <JobOwnerControls jobId={row.id} posterId={row.poster_id} status={row.status} />
        </div>
      </article>
    </main>
  );
}

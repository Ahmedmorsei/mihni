import Image from "next/image";
import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { jobTypeLabels, workModeLabels, type JobRow } from "@/lib/jobs";
import JobOwnerControls from "@/components/JobOwnerControls";
import StartConversationButton from "@/components/StartConversationButton";
import ReportButton from "@/components/ReportButton";

export const dynamic = "force-dynamic";

const supabase = createSupabaseServerClient();

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: job } = await supabase
    .from("jobs")
    .select("id,poster_id,title,description,job_type,work_mode,location,status,created_at")
    .eq("id", id)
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
      <Link href="/opportunities" className="text-sm font-semibold text-brand hover:underline">عودة إلى الفرص</Link>
      <article className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-card">
        <div aria-hidden="true" className="h-1 bg-brand-solid" />
        <div className="p-6 sm:p-10">
          <h1 className="text-[26px] font-extrabold leading-[1.4] text-ink">{row.title}</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">{jobTypeLabels[row.job_type]}</span>
            <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line">{workModeLabels[row.work_mode]}</span>
            {row.location && <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-medium text-ink-2">{row.location}</span>}
            {row.status === "closed" && <span className="rounded-full bg-coral-soft px-2.5 py-1 text-xs font-medium text-coral-text">مغلقة</span>}
          </div>
          <p className="mt-3 text-sm text-ink-2">
            نُشرت في <time dateTime={row.created_at}>{formatDate("ar", row.created_at)}</time>
          </p>

          <section className="mt-8 border-t border-line pt-6 ">
            <h2 className="text-base font-bold">وصف الفرصة</h2>
            <p className="mt-3 whitespace-pre-wrap leading-8 text-ink-2">{row.description}</p>
          </section>

          <section className="mt-8 border-t border-line pt-6 ">
            <h2 className="text-base font-bold">صاحب الفرصة</h2>
            <Link href={`/pro/${poster.username}`} className="mt-3 flex items-center gap-3 rounded-[14px] bg-canvas p-4 transition hover:border-brand">
              {poster.avatar_url ? (
                <Image src={poster.avatar_url} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black">{avatarInitial(poster.full_name || poster.username)}</span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-bold">{poster.full_name || poster.username}</span>
                {poster.headline && <span className="block truncate text-sm text-ink-2">{poster.headline}</span>}
                <span className="mt-1 block text-sm font-semibold text-brand">عرض الملف المهني</span>
              </span>
            </Link>
          </section>

          <div className="mt-6">
            <StartConversationButton otherUserId={row.poster_id} />
          </div>
          <div className="mt-4">
            <ReportButton targetType="job" targetId={row.id} ownerId={row.poster_id} />
          </div>

          <JobOwnerControls jobId={row.id} posterId={row.poster_id} status={row.status} />
        </div>
      </article>
    </main>
  );
}

import Image from "next/image";
import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { categoryLabels, type RequestRow } from "@/lib/market";
import ListingOwnerControls from "@/components/ListingOwnerControls";
import StartConversationButton from "@/components/StartConversationButton";
import ReportButton from "@/components/ReportButton";

export const dynamic = "force-dynamic";

const supabase = createSupabaseServerClient();

export default async function RequestsDetailPage({ params }: { params: { id: string } }) {
  const { data } = await supabase
    .from("requests")
    .select("id,requester_id,title,description,category,location,status,created_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();
  const row = data as RequestRow;

  const { data: owner } = await supabase
    .from("profiles")
    .select("id,full_name,username,avatar_url,headline,location")
    .eq("id", row.requester_id)
    .not("username", "is", null)
    .maybeSingle();
  if (!owner) notFound();

  return (
    <main dir="rtl" className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/requests" className="text-sm font-semibold text-brand hover:underline">عودة إلى الطلبات</Link>
      <article className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-card">
        <div aria-hidden="true" className="h-1 bg-brand-solid" />
        <div className="p-6 sm:p-10">
          <h1 className="text-2xl font-bold sm:text-3xl">{row.title}</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">{categoryLabels[row.category]}</span>
            {row.location && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-ink-2 dark:bg-night">{row.location}</span>}
            {row.status === "closed" && <span className="rounded-full bg-coral-soft px-2.5 py-1 text-xs font-medium text-coral-text">مغلق</span>}
          </div>
          <p className="mt-3 text-sm text-ink-2">
            نُشر في <time dateTime={row.created_at}>{formatDate("ar", row.created_at)}</time>
          </p>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">وصف الطلب</h2>
            <p className="mt-3 whitespace-pre-wrap leading-8 text-ink-2">{row.description}</p>
          </section>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">صاحب الطلب</h2>
            <Link href={`/pro/${owner.username}`} className="mt-3 flex items-center gap-3 rounded-xl bg-gray-50 p-4 dark:bg-night">
              {owner.avatar_url ? (
                <Image src={owner.avatar_url} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black">{avatarInitial(owner.full_name || owner.username)}</span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-bold">{owner.full_name || owner.username}</span>
                {owner.headline && <span className="block truncate text-sm text-ink-2">{owner.headline}</span>}
                <span className="mt-1 block text-sm font-semibold text-brand">عرض الملف المهني</span>
              </span>
            </Link>
            <div className="mt-4">
              <StartConversationButton otherUserId={row.requester_id} />
            </div>
            <div className="mt-4">
              <ReportButton targetType="request" targetId={row.id} />
            </div>
          </section>

          <ListingOwnerControls table="requests" listingId={row.id} ownerId={row.requester_id} status={row.status} listHref="/requests" closeLabel="إغلاق الطلب" />
        </div>
      </article>
    </main>
  );
}

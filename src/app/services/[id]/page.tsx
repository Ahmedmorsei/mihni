import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { categoryLabels, type ServiceRow } from "@/lib/market";
import ListingOwnerControls from "@/components/ListingOwnerControls";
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

export default async function ServicesDetailPage({ params }: { params: { id: string } }) {
  const { data } = await supabase
    .from("services")
    .select("id,provider_id,title,description,category,price_note,status,created_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();
  const row = data as ServiceRow;

  const { data: owner } = await supabase
    .from("profiles")
    .select("id,full_name,username,avatar_url,headline,location")
    .eq("id", row.provider_id)
    .not("username", "is", null)
    .maybeSingle();
  if (!owner) notFound();

  return (
    <main dir="rtl" className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/services" className="text-sm font-semibold text-primary hover:underline">عودة إلى الخدمات</Link>
      <article className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-night-raised">
        <div className="h-2 bg-gradient-to-l from-primary to-violet" />
        <div className="p-6 sm:p-10">
          <h1 className="text-2xl font-bold sm:text-3xl">{row.title}</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{categoryLabels[row.category]}</span>
            {row.price_note && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night dark:text-gray-300">{row.price_note}</span>}
            {row.status === "closed" && <span className="rounded-full bg-coral/15 px-2.5 py-1 text-xs font-medium text-coral">مغلق</span>}
          </div>
          <p className="mt-3 text-sm text-gray-500">
            نُشر في <time dateTime={row.created_at}>{new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(row.created_at))}</time>
          </p>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">وصف الخدمة</h2>
            <p className="mt-3 whitespace-pre-wrap leading-8 text-gray-600 dark:text-gray-300">{row.description}</p>
          </section>

          <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-800">
            <h2 className="text-base font-bold">مقدم الخدمة</h2>
            <Link href={`/pro/${owner.username}`} className="mt-3 flex items-center gap-3 rounded-xl bg-gray-50 p-4 dark:bg-night">
              {owner.avatar_url ? (
                <Image src={owner.avatar_url} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-night-raised">م</span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-bold">{owner.full_name || owner.username}</span>
                {owner.headline && <span className="block truncate text-sm text-gray-500">{owner.headline}</span>}
                <span className="mt-1 block text-sm font-semibold text-primary">عرض الملف المهني</span>
              </span>
            </Link>
            <div className="mt-4">
              <StartConversationButton otherUserId={row.provider_id} />
            </div>
            <div className="mt-4">
              <ReportButton targetType="service" targetId={row.id} />
            </div>
          </section>

          <ListingOwnerControls table="services" listingId={row.id} ownerId={row.provider_id} status={row.status} listHref="/services" closeLabel="إغلاق الخدمة" />
        </div>
      </article>
    </main>
  );
}

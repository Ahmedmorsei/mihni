import Image from "next/image";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { escapeIlikeTerm } from "@/lib/discover";
import { categoryLabels, listingCategories, parseListingParams, type RequestRow } from "@/lib/market";
import EmptyState from "@/components/EmptyState";
import { avatarInitial } from "@/lib/avatarInitial";
import ListPageHeader from "@/components/ListPageHeader";

export const dynamic = "force-dynamic";
export const metadata = { title: "طلبات العمل" };

const supabase = createSupabaseServerClient();

type Owner = { id: string; full_name: string | null; username: string; avatar_url: string | null };

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const params = parseListingParams(searchParams);
  const hasFilters = Boolean(params.q || params.category || params.location);

  let query = supabase
    .from("requests")
    .select("id,requester_id,title,description,category,location,status,created_at")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(50);
  if (params.q) {
    const term = escapeIlikeTerm(params.q);
    query = query.or(`title.ilike."%${term}%",description.ilike."%${term}%"`);
  }
  if (params.category) query = query.eq("category", params.category);
  if (params.location) query = query.ilike("location", `%${escapeIlikeTerm(params.location)}%`);

  const { data, error } = await query;
  const rows = (error ? [] : (data ?? [])) as RequestRow[];

  const owners = new Map<string, Owner>();
  if (rows.length) {
    const { data: ownerRows } = await supabase
      .from("profiles")
      .select("id,full_name,username,avatar_url")
      .in("id", Array.from(new Set(rows.map((row) => row.requester_id))))
      .not("username", "is", null);
    for (const owner of (ownerRows ?? []) as Owner[]) owners.set(owner.id, owner);
  }
  const visible = rows.filter((row) => owners.has(row.requester_id));

  const inputClasses = "min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700 dark:bg-night-raised";

  return (
    <main dir="rtl" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <ListPageHeader eyebrow="طلبات العمل" title="طلبات تحتاج محترفين" subtitle="انشر طلبك ليصل إلى المحترفين المناسبين، أو تصفح طلبات تحتاج مهاراتك." />
      <nav aria-label="روابط سريعة" className="mt-4 flex flex-wrap gap-2">
        <Link href="/create/request" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">انشر طلبك</Link>
        <Link href="/discover" className="inline-flex min-h-11 items-center rounded-full bg-ref-sky px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">اكتشف المحترفين</Link>
      </nav>

      <form method="get" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-12" role="search">
        <label className="grid gap-1 text-sm font-medium sm:col-span-2 lg:col-span-5">
          بحث
          <input name="q" defaultValue={params.q} placeholder="عنوان أو كلمة من الوصف" className={inputClasses} />
        </label>
        <label className="grid gap-1 text-sm font-medium lg:col-span-3">
          التصنيف
          <select name="category" defaultValue={params.category} className={inputClasses}>
            <option value="">كل التصنيفات</option>
            {listingCategories.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium lg:col-span-2">
          الموقع
          <input name="location" defaultValue={params.location} placeholder="القاهرة" className={inputClasses} />
        </label>
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-2">
          <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">بحث</button>
          {hasFilters && <Link href="/requests" className="inline-flex min-h-11 items-center px-2 text-sm font-extrabold text-gray-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-gray-200">مسح الفلاتر</Link>}
        </div>
      </form>

      <p aria-live="polite" className="mt-6 text-sm font-semibold text-gray-600 dark:text-gray-300">
        {visible.length ? `${visible.length} طلب مفتوح` : ""}
      </p>

      {error ? (
        <EmptyState tone="error" title="تعذر تحميل الطلبات" description="حدث خطأ أثناء التحميل. تحقق من اتصالك ثم حاول مرة أخرى." ctaHref="/requests" ctaLabel="إعادة المحاولة" />
      ) : visible.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {visible.map((row) => {
            const owner = owners.get(row.requester_id)!;
            return (
              <li key={row.id}>
                <Link href={`/requests/${row.id}`} className="block h-full rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-800 dark:bg-night-raised">
                  <span className="flex items-center gap-3">
                    {owner.avatar_url ? (
                      <Image src={owner.avatar_url} alt="" width={40} height={40} unoptimized className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender font-extrabold text-true-black">{avatarInitial(owner.full_name || owner.username)}</span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{owner.full_name || owner.username}</span>
                      <time dateTime={row.created_at} className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                        {formatDate("ar", row.created_at)}
                      </time>
                    </span>
                  </span>
                  <span className="mt-3 block text-lg font-bold">{row.title}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{categoryLabels[row.category]}</span>
                    {row.location && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night dark:text-gray-300">{row.location}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        hasFilters ? (
          <EmptyState title="لا توجد نتائج مطابقة" description="جرّب تعديل البحث أو إزالة بعض الفلاتر." ctaHref="/requests" ctaLabel="مسح الفلاتر" ctaVariant="secondary" />
        ) : (
          <EmptyState title="لا توجد طلبات مفتوحة بعد" description="عد قريباً، أو انشر طلبك ليصل إلى المحترفين." ctaHref="/create/request" ctaLabel="انشر طلبك" />
        )
      )}
    </main>
  );
}

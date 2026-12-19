"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import {
  notificationHref,
  notificationText,
  type NotificationRow,
} from "@/lib/notifications";

// Notifications list: latest 30, actor names batched, opening the page
// marks everything read.
export default function NotificationsPage() {
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [usernames, setUsernames] = useState(new Map<string, string>());
  const [ownUsername, setOwnUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      const me = data.user;
      if (!me) {
        setGuest(true);
        setRows([]);
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", me.id)
        .maybeSingle();
      if (active) setOwnUsername(profile?.username ?? null);

      const { data: list, error: listError } = await supabase
        .from("notifications")
        .select("id,user_id,actor_id,type,target_id,read_at,created_at")
        .eq("user_id", me.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (!active) return;
      if (listError) {
        setError("الإشعارات غير متاحة حالياً.");
        setRows([]);
        return;
      }
      const items = (list ?? []) as NotificationRow[];
      setRows(items);
      if (items.length) {
        const { data: actors } = await supabase
          .from("profiles")
          .select("id,full_name,username")
          .in("id", Array.from(new Set(items.map((item) => item.actor_id))));
        if (active) {
          const map = new Map<string, string>();
          for (const actor of actors ?? []) {
            map.set(actor.id, actor.full_name || actor.username || "مهني");
          }
          setNames(map);
          const usernameMap = new Map<string, string>();
          for (const actor of actors ?? []) if (actor.username) usernameMap.set(actor.id, actor.username);
          setUsernames(usernameMap);
        }
        await supabase
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("user_id", me.id)
          .is("read_at", null);
      }
    });
    return () => { active = false; };
  }, []);

  return (
    <main dir="rtl" className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-2xl font-bold">الإشعارات</h1>
      {error && (
        <div role="alert" className="mt-4 rounded-2xl bg-pastel-pink px-5 py-4 text-sm font-bold text-true-black dark:bg-coral/20 dark:text-soft-white">
          <p>{error}</p>
          <Link href="/notifications" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-true-black px-5 font-extrabold text-soft-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">إعادة المحاولة</Link>
        </div>
      )}
      {rows === null ? (
        <p role="status" className="mt-6 text-sm font-semibold text-gray-600 dark:text-gray-300">جارٍ تحميل إشعاراتك…</p>
      ) : guest ? (
        <div className="mt-6 rounded-[1.75rem] bg-ref-cream p-6 dark:bg-coral/10">
          <h2 className="font-extrabold">سجّل الدخول لعرض إشعاراتك</h2>
          <p className="mt-1 leading-7 text-gray-700 dark:text-gray-200">الإشعارات مرتبطة بحسابك، وتظهر هنا بعد تسجيل الدخول.</p>
          <Link href="/login?redirectTo=%2Fnotifications" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">تسجيل الدخول</Link>
        </div>
      ) : rows.length === 0 && !error ? (
        <p className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-center text-sm leading-7 text-gray-600 dark:border-gray-800 dark:bg-night-raised dark:text-gray-300">
          لا توجد إشعارات بعد. ستصلك هنا الرسائل والتقييمات الجديدة.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={notificationHref(row, ownUsername, usernames.get(row.actor_id))} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-800 dark:bg-night-raised">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {row.read_at === null && <span className="shrink-0 rounded-full bg-pastel-pink px-2 py-0.5 text-xs font-extrabold text-true-black">جديد<span className="sr-only"> — إشعار غير مقروء</span></span>}
                  {notificationText(row, names.get(row.actor_id) ?? "مهني")}
                </span>
                <time dateTime={row.created_at} className="shrink-0 text-xs font-semibold text-gray-600 dark:text-gray-300">
                  {formatDate("ar", row.created_at)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

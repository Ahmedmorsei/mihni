"use client";

import { useEffect, useState } from "react";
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
  const [ownUsername, setOwnUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      const me = data.user;
      if (!me) {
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
      {error && <p role="alert" className="mt-4 text-sm text-coral">{error}</p>}
      {rows === null ? (
        <p className="mt-6 text-sm text-gray-500">جارٍ التحميل…</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-night-raised">
          لا توجد إشعارات بعد. ستصلك هنا الرسائل والتقييمات الجديدة.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={notificationHref(row, ownUsername)} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 transition hover:border-primary dark:border-gray-800 dark:bg-night-raised">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {row.read_at === null && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-coral" />}
                  {notificationText(row, names.get(row.actor_id) ?? "مهني")}
                </span>
                <time dateTime={row.created_at} className="shrink-0 text-xs text-gray-500">
                  {new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(row.created_at))}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

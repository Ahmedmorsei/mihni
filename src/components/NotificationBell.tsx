"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

// Navbar notifications link with an unread badge. Renders nothing for
// signed-out visitors or when the notifications table is unavailable.
export default function NotificationBell() {
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active || !data.user) return;
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", data.user.id)
        .is("read_at", null);
      if (active && !error) setUnread(count ?? 0);
    });
    return () => { active = false; };
  }, []);

  if (unread === null) return null;

  return (
    <Link href="/notifications" className="relative rounded px-2 py-2 text-sm font-medium text-gray-700 hover:text-primary dark:text-gray-200">
      الإشعارات
      {unread > 0 && (
        <span aria-label={`${unread} إشعار غير مقروء`} className="ms-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-coral px-1 text-xs font-bold text-white">
          {unread}
        </span>
      )}
    </Link>
  );
}

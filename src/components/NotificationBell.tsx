"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { BellIcon } from "./icons";

// Icon bell with a real unread badge. Rendered only for signed-in users by
// the Navbar. On load/error it stays visible without a badge instead of
// disappearing and shifting the top bar layout.
export default function NotificationBell() {
  const { t } = useLanguage();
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
    return () => {
      active = false;
    };
  }, []);

  const label =
    unread !== null && unread > 0
      ? `${t("navbar.notifications")} — ${unread} ${t("navbar.unreadNotifications")}`
      : t("navbar.notifications");

  return (
    <Link
      href="/notifications"
      aria-label={label}
      className="relative flex min-h-12 min-w-12 items-center justify-center rounded-full text-gray-700 transition hover:bg-pastel-blue hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-gray-200 dark:hover:bg-night dark:hover:text-soft-white"
    >
      <BellIcon />
      {unread !== null && unread > 0 && (
        <span
          aria-hidden="true"
          dir="ltr"
          className="absolute end-1 top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-coral px-1 text-[11px] font-extrabold leading-5 text-white"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useAuth } from "@/lib/auth/AuthContext";
import { BellIcon } from "./icons";

// Icon bell with a real unread badge. Rendered only for signed-in users by
// the Navbar. On load/error it stays visible without a badge instead of
// disappearing and shifting the top bar layout.
export default function NotificationBell() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) return;
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null)
      .then(({ count, error }) => {
        if (active && !error) setUnread(count ?? 0);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const label =
    unread !== null && unread > 0
      ? `${t("navbar.notifications")} — ${unread} ${t("navbar.unreadNotifications")}`
      : t("navbar.notifications");

  return (
    <Link
      href="/notifications"
      aria-label={label}
      className="relative flex min-h-12 min-w-12 items-center justify-center rounded-full text-ink-2 transition hover:bg-canvas hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-night dark:hover:text-ink"
    >
      <BellIcon />
      {unread !== null && unread > 0 && (
        <span
          aria-hidden="true"
          dir="ltr"
          className="absolute -end-[5px] -top-[5px] inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-surface bg-[#E11D48] px-1 text-[10px] font-extrabold leading-none text-white"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

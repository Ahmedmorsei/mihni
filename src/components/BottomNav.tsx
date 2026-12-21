"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  BookIcon,
  CompassIcon,
  HomeIcon,
  MessageIcon,
  PlusIcon,
  UserIcon,
} from "./icons";

// Mobile bottom navigation: six familiar destinations (Home, Explore,
// Create, Learn, Messages, Profile) with a prominent Create plus and
// labels always visible. Guests keep the same slots; protected
// destinations route through login with a return path, while Home,
// Explore and Learn stay public.
// No badges or counters are invented here.
export default function BottomNav({ user }: { user: User | null | undefined }) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) {
      setAvatarUrl(null);
      setUsername(null);
      return;
    }
    supabase
      .from("profiles")
      .select("avatar_url,username")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        setAvatarUrl(data?.avatar_url ?? null);
        setUsername(data?.username ?? null);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const shellClasses =
    "fixed inset-x-2 bottom-2 z-40 rounded-[18px] border border-line bg-surface/95 shadow-panel backdrop-blur sm:inset-x-3 sm:bottom-3 lg:hidden";

  if (user === undefined) {
    return (
      <div
        aria-busy="true"
        className={shellClasses}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className="mx-auto flex h-[68px] max-w-xl items-center justify-around px-2"
          aria-hidden="true"
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className="h-9 w-9 animate-pulse rounded-full bg-line dark:bg-gray-700"
            />
          ))}
        </div>
      </div>
    );
  }

  const protectedHref = (href: string) =>
    user ? href : `/login?redirectTo=${encodeURIComponent(href)}`;

  const items = [
    {
      key: "home",
      label: t("navbar.home"),
      href: "/",
      icon: <HomeIcon />,
      active: pathname === "/",
    },
    {
      key: "discover",
      label: t("navbar.discoverShort"),
      href: "/explore",
      icon: <CompassIcon />,
      active:
        pathname === "/explore" ||
        pathname.startsWith("/explore/") ||
        pathname === "/discover" ||
        pathname.startsWith("/discover/"),
    },
    {
      key: "create",
      label: t("navbar.create"),
      href: protectedHref("/create"),
      icon: <PlusIcon className="h-7 w-7" />,
      active: pathname === "/create" || pathname.startsWith("/create/"),
      central: true,
    },
    {
      key: "learn",
      label: t("navbar.learn"),
      href: "/learn",
      icon: <BookIcon />,
      active: pathname === "/learn" || pathname.startsWith("/learn/"),
    },
    {
      key: "messages",
      label: t("navbar.messagesShort"),
      href: protectedHref("/messages"),
      icon: <MessageIcon />,
      active: pathname === "/messages" || pathname.startsWith("/messages/"),
    },
    {
      key: "profile",
      label: t("navbar.profileShort"),
      href: protectedHref("/profile"),
      icon:
        user && avatarUrl ? (
          <Image
            src={avatarUrl}
            alt=""
            width={28}
            height={28}
            unoptimized
            className="h-7 w-7 rounded-full object-cover"
          />
        ) : (
          <UserIcon />
        ),
      active:
        pathname === "/profile" ||
        pathname.startsWith("/profile/") ||
        pathname === "/saved" ||
        pathname === "/settings" ||
        (username !== null && pathname === `/pro/${username}`),
    },
  ] as const;

  return (
    <nav
      aria-label={t("navbar.bottomLabel")}
      className={shellClasses}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex h-[68px] max-w-xl items-stretch px-1">
        {items.map((item) => (
          <li key={item.key} className="min-w-0 flex-1">
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              aria-label={
                !user &&
                item.key !== "home" &&
                item.key !== "discover" &&
                item.key !== "learn"
                  ? `${item.label} — ${t("navbar.signInFirst")}`
                  : undefined
              }
              className={`flex h-full min-h-12 flex-col items-center justify-center gap-0.5 rounded-[18px] px-0.5 text-xs leading-tight sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                item.active
                  ? "font-extrabold text-ink"
                  : "font-semibold text-ink-3 hover:text-ink"
              }`}
            >
              {"central" in item && item.central ? (
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-[13px] transition duration-200 active:scale-95 ${
                    item.active
                      ? "bg-ink text-on-ink"
                      : "bg-lavender-soft text-lavender-text"
                  }`}
                >
                  {item.icon}
                </span>
              ) : (
                item.icon
              )}
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

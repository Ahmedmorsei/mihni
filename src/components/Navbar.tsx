"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import type { User } from "@supabase/supabase-js";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { avatarInitial } from "@/lib/avatarInitial";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import NotificationBell from "./NotificationBell";
import BottomNav from "./BottomNav";
import {
  BookIcon,
  BookmarkIcon,
  BriefcaseIcon,
  CloseIcon,
  CompassIcon,
  GridIcon,
  HomeIcon,
  InboxIcon,
  LayersIcon,
  MenuIcon,
  MessageIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  UserIcon,
} from "./icons";

type OwnProfile = {
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  headline: string | null;
};

// App shell inside the floating frame: 68px header with centered real
// search, a 243px grouped sidebar on desktop (profile block, black
// active item, lavender Create), and the six-destination bottom nav
// on mobile only. Guests see an honest join block, never fake data.
export default function Navbar({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [ownProfile, setOwnProfile] = useState<OwnProfile | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useLanguage();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setUser(session?.user ?? null),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    if (!user) {
      setOwnProfile(null);
      return;
    }
    supabase
      .from("profiles")
      .select("full_name,username,avatar_url,headline")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setOwnProfile((data as OwnProfile | null) ?? null);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const protectedHref = (href: string) =>
    user ? href : `/login?redirectTo=${encodeURIComponent(href)}`;

  const primaryLinks = [
    {
      label: t("navbar.home"),
      href: "/",
      icon: <HomeIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.discoverShort"),
      href: "/explore",
      icon: <CompassIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.learn"),
      href: "/learn",
      icon: <BookIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.messages"),
      href: protectedHref("/messages"),
      icon: <MessageIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.profile"),
      href: protectedHref("/profile"),
      icon: <UserIcon className="h-5 w-5" />,
    },
  ];

  const growthLinks = [
    {
      label: t("navbar.opportunities"),
      href: "/opportunities",
      icon: <BriefcaseIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.services"),
      href: "/services",
      icon: <LayersIcon className="h-5 w-5" />,
    },
    {
      label: t("navbar.requests"),
      href: "/requests",
      icon: <InboxIcon className="h-5 w-5" />,
    },
    ...(user
      ? [
          {
            label: t("navbar.saved"),
            href: "/saved",
            icon: <BookmarkIcon className="h-5 w-5" />,
          },
          {
            label: t("navbar.myWork"),
            href: "/dashboard",
            icon: <GridIcon className="h-5 w-5" />,
          },
          {
            label: t("navbar.settings"),
            href: "/settings",
            icon: <SettingsIcon className="h-5 w-5" />,
          },
        ]
      : []),
  ];

  const isActive = (href: string) => {
    const path = href.split("?")[0];
    if (path === "/login") return false;
    if (path === "/explore")
      return (
        pathname === "/explore" ||
        pathname.startsWith("/explore/") ||
        pathname === "/discover" ||
        pathname.startsWith("/discover/")
      );
    return path === "/"
      ? pathname === "/"
      : pathname === path || pathname.startsWith(`${path}/`);
  };

  const sideLinkClasses = (href: string) =>
    `flex min-h-11 items-center gap-2.5 rounded-[10px] px-3 text-[14.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
      isActive(href)
        ? "bg-ink font-extrabold text-on-ink shadow-sm"
        : "font-medium text-ink-2 hover:bg-canvas hover:text-ink"
    }`;

  const sheetLinkClasses = (href: string) =>
    `flex min-h-12 items-center gap-3 rounded-[10px] px-3 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
      isActive(href)
        ? "bg-ink font-extrabold text-on-ink"
        : "font-medium text-ink-2 hover:bg-canvas hover:text-ink"
    }`;

  const logout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  const iconButtonClasses =
    "flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-line bg-surface text-ink-2 transition hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

  const profileName =
    ownProfile?.full_name || ownProfile?.username || t("home.sidebarTitle");

  return (
    <>
      <header className="sticky top-2 z-40 rounded-t-[18px] border-b border-line bg-surface/95 backdrop-blur sm:top-3 lg:top-6">
        <div
          className="flex h-[68px] items-center gap-3 px-4 md:grid md:grid-cols-[1fr_minmax(0,440px)_1fr] lg:px-6"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <Link
            href="/"
            className="flex min-h-11 shrink-0 items-center gap-2.5 justify-self-start rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink text-lg font-extrabold text-on-ink"
            >
              م
            </span>
            <span className="text-xl font-extrabold text-ink">مِهني</span>
            <span className="hidden text-xs font-semibold text-ink-3 xl:inline">
              Mihni
            </span>
          </Link>

          <form
            action="/explore"
            method="get"
            role="search"
            className="hidden w-full md:block"
          >
            <label htmlFor="shell-search" className="sr-only">
              {t("home.searchLabel")}
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-ink-3"
              >
                <SearchIcon className="h-5 w-5" />
              </span>
              <input
                id="shell-search"
                name="q"
                type="search"
                enterKeyHint="search"
                placeholder={t("home.searchPlaceholder")}
                className="h-11 w-full rounded-[10px] bg-canvas ps-10 pe-4 text-sm text-ink outline-none ring-1 ring-transparent transition placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:ring-brand"
              />
              <button type="submit" className="sr-only">
                {t("home.searchButton")}
              </button>
            </div>
          </form>

          <div className="ms-auto flex shrink-0 items-center gap-2 justify-self-end md:ms-0">
            <Link
              href="/explore"
              aria-label={t("home.searchLabel")}
              className={`${iconButtonClasses} md:hidden`}
            >
              <SearchIcon className="h-5 w-5" />
            </Link>
            {user && (
              <>
                <NotificationBell />
                <Link
                  href="/messages"
                  aria-label={t("navbar.messages")}
                  className={`${iconButtonClasses} hidden sm:flex`}
                >
                  <MessageIcon className="h-5 w-5" />
                </Link>
              </>
            )}
            <span className="hidden items-center gap-2 lg:flex">
              <LanguageSwitcher />
              <ThemeToggle />
            </span>
            {user === null && (
              <>
                <Link
                  href="/login"
                  className="hidden min-h-11 items-center rounded-[10px] px-3 text-sm font-bold text-ink-2 transition hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:flex"
                >
                  {t("navbar.login")}
                </Link>
                <Link
                  href="/signup"
                  className="flex min-h-11 items-center rounded-[10px] bg-ink px-4 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {t("navbar.start")}
                </Link>
              </>
            )}
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="site-navigation"
              aria-label={menuOpen ? t("navbar.close") : t("navbar.menu")}
              onClick={() => setMenuOpen((open) => !open)}
              className={`${iconButtonClasses} lg:hidden`}
            >
              {menuOpen ? (
                <CloseIcon className="h-5 w-5" />
              ) : (
                <MenuIcon className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu sheet: grouped destinations and settings */}
        <div
          id="site-navigation"
          className={`${menuOpen ? "flex" : "hidden"} flex-col gap-1 border-t border-line bg-surface px-3 py-3 lg:hidden`}
        >
          {[...primaryLinks, ...growthLinks].map((link) => (
            <Link
              key={link.label}
              href={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={sheetLinkClasses(link.href)}
            >
              {link.icon}
              {link.label}
            </Link>
          ))}
          {user ? (
            <button
              type="button"
              onClick={logout}
              className="flex min-h-12 items-center rounded-[10px] px-3 text-start text-sm font-medium text-ink-2 transition hover:bg-coral-soft hover:text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("navbar.logout")}
            </button>
          ) : user === null ? (
            <Link href="/login" className={sheetLinkClasses("/login")}>
              {t("navbar.login")}
            </Link>
          ) : null}
          <div className="mt-2 flex items-center gap-2 border-t border-line pt-3">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="flex items-stretch">
        {/* Desktop sidebar: profile block + grouped navigation */}
        <aside className="sticky top-[calc(68px+1.5rem)] hidden h-[calc(100vh-68px-3rem)] w-[243px] shrink-0 flex-col overflow-y-auto border-e border-line px-4 py-5 lg:flex">
          <div className="text-center">
            {user === undefined ? (
              <p role="status" className="py-6 text-sm text-ink-3">
                {t("home.availableLoading")}
              </p>
            ) : user ? (
              <Link
                href={
                  ownProfile?.username
                    ? `/pro/${ownProfile.username}`
                    : "/profile"
                }
                className="block rounded-[14px] px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {ownProfile?.avatar_url ? (
                  <Image
                    src={ownProfile.avatar_url}
                    alt=""
                    width={56}
                    height={56}
                    unoptimized
                    className="mx-auto h-14 w-14 rounded-full object-cover ring-4 ring-brand-soft"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-xl font-extrabold text-brand ring-4 ring-canvas"
                  >
                    {avatarInitial(profileName)}
                  </span>
                )}
                <span className="mt-2.5 block truncate text-[15px] font-extrabold text-ink">
                  {profileName}
                </span>
                {ownProfile?.username && (
                  <span
                    dir="ltr"
                    className="block truncate text-xs font-semibold text-ink-3"
                  >
                    @{ownProfile.username}
                  </span>
                )}
                {ownProfile?.headline && (
                  <span className="mt-1 block truncate text-xs font-medium text-ink-2">
                    {ownProfile.headline}
                  </span>
                )}
              </Link>
            ) : (
              <>
                <span
                  aria-hidden="true"
                  className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-xl font-extrabold text-brand ring-4 ring-canvas"
                >
                  م
                </span>
                <p className="mt-2.5 text-[15px] font-extrabold text-ink">
                  {t("home.sidebarTitle")}
                </p>
                <p className="mx-auto mt-1 max-w-[190px] text-xs leading-6 text-ink-2">
                  {t("home.sidebarText")}
                </p>
              </>
            )}
          </div>

          <nav aria-label={t("navbar.sidebarLabel")} className="mt-5 space-y-1">
            {primaryLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={sideLinkClasses(link.href)}
              >
                {link.icon}
                {link.label}
              </Link>
            ))}
          </nav>

          <Link
            href={protectedHref("/create")}
            aria-current={isActive("/create") ? "page" : undefined}
            className={`mt-3 flex min-h-11 items-center justify-center gap-2 rounded-[12px] px-3 text-[14.5px] font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
              isActive("/create")
                ? "bg-ink text-on-ink"
                : "bg-lavender-soft text-lavender-text hover:bg-info-soft hover:text-info-text"
            }`}
          >
            <PlusIcon className="h-5 w-5" />
            {t("navbar.create")}
          </Link>

          <p className="mt-6 px-3 text-xs font-extrabold text-ink-3">
            {t("navbar.growthSpaces")}
          </p>
          <nav aria-label={t("navbar.growthSpaces")} className="mt-2 space-y-1">
            {growthLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={sideLinkClasses(link.href)}
              >
                {link.icon}
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="mt-auto pt-6">
            {user ? (
              <button
                type="button"
                onClick={logout}
                className="flex min-h-11 w-full items-center rounded-[10px] px-3 text-[14.5px] font-medium text-ink-2 transition hover:bg-coral-soft hover:text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("navbar.logout")}
              </button>
            ) : user === null ? (
              <Link
                href="/signup"
                className="flex min-h-11 items-center justify-center rounded-[10px] bg-ink px-4 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("navbar.start")}
              </Link>
            ) : null}
          </div>
        </aside>

        <div className="min-w-0 flex-1 pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
        </div>
      </div>

      <BottomNav user={user} />
    </>
  );
}

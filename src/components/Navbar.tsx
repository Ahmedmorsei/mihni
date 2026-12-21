"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import type { User } from "@supabase/supabase-js";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import NotificationBell from "./NotificationBell";
import BottomNav from "./BottomNav";
import { BookIcon, CloseIcon, CompassIcon, HomeIcon, MenuIcon, MessageIcon, PlusIcon, SearchIcon, UserIcon } from "./icons";

// App shell: mobile top bar + six-destination bottom nav (Home, Explore,
// Create, Learn, Messages, Profile); desktop keeps a full top bar with
// the same primary destinations. Secondary surfaces
// (opportunities/services/requests/dashboard, language, theme, logout)
// live in the menu sheet so the primary destinations stay uncrowded.
export default function Navbar() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useLanguage();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const protectedHref = (href: string) => (user ? href : `/login?redirectTo=${encodeURIComponent(href)}`);

  const primaryLinks = [
    { label: t("navbar.home"), href: "/", icon: <HomeIcon className="h-5 w-5" /> },
    { label: t("navbar.discoverShort"), href: "/explore", icon: <CompassIcon className="h-5 w-5" /> },
    { label: t("navbar.create"), href: protectedHref("/create"), icon: <PlusIcon className="h-5 w-5" /> },
    { label: t("navbar.learn"), href: "/learn", icon: <BookIcon className="h-5 w-5" /> },
    { label: t("navbar.messages"), href: protectedHref("/messages"), icon: <MessageIcon className="h-5 w-5" /> },
    { label: t("navbar.profile"), href: protectedHref("/profile"), icon: <UserIcon className="h-5 w-5" /> },
  ];

  const secondaryLinks = user
    ? [
        [t("navbar.opportunities"), "/opportunities"],
        [t("navbar.services"), "/services"],
        [t("navbar.requests"), "/requests"],
        [t("navbar.myWork"), "/dashboard"],
        [t("navbar.saved"), "/saved"],
        [t("navbar.onboarding"), "/onboarding"],
        [t("navbar.settings"), "/settings"],
      ]
    : [
        [t("navbar.opportunities"), "/opportunities"],
        [t("navbar.services"), "/services"],
        [t("navbar.requests"), "/requests"],
      ];

  const isActive = (href: string) => {
    const path = href.split("?")[0];
    if (path === "/login") return false;
    return path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
  };

  const linkClasses = (href: string) =>
    `flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-3 py-2.5 xl:px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
      isActive(href)
        ? "bg-true-black text-soft-white shadow-sm"
        : "text-gray-700 hover:bg-canvas hover:text-true-black dark:text-gray-200 dark:hover:bg-night-raised dark:hover:text-ink"
    }`;

  const sheetLinkClasses = (href: string) =>
    `flex min-h-12 items-center whitespace-nowrap rounded-soft px-4 py-3 text-sm font-medium hover:bg-gray-100 hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-night-raised ${
      isActive(href) ? "font-semibold text-true-black dark:text-ink" : "text-gray-700 dark:text-gray-200"
    }`;

  const logout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  const iconButtonClasses =
    "flex min-h-12 min-w-12 items-center justify-center rounded-full text-gray-700 transition hover:bg-canvas hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-gray-200 dark:hover:bg-night dark:hover:text-ink";

  return (
    <>
      <header className="sticky top-0 z-40 bg-canvas/95 backdrop-blur lg:px-5 lg:pt-3">
        {/* Mobile top bar */}
        <nav
          aria-label={t("navbar.label")}
          className="flex min-h-14 items-center justify-between gap-2 border-b border-line bg-surface px-3 dark:border-line dark:bg-night-raised/95 lg:hidden"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <Link href="/" className="flex min-h-12 shrink-0 items-center whitespace-nowrap text-xl font-extrabold tracking-tight text-gray-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-ink">
            <span className="text-true-black dark:text-ink">مِهني</span><span aria-hidden="true" className="ms-1.5 inline-block h-2 w-2 rounded-full bg-brand-solid align-middle" />
            <span className="ms-2 hidden text-xs font-medium text-ink-2 sm:inline">mihni.work</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/explore" aria-label={t("home.searchLabel")} className={iconButtonClasses}>
              <SearchIcon />
            </Link>
            {user ? (
              <NotificationBell />
            ) : user === null ? (
              <Link href="/login" className="flex min-h-12 items-center whitespace-nowrap rounded-full px-3 text-sm font-extrabold text-true-black hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-ink dark:hover:bg-night">
                {t("navbar.login")}
              </Link>
            ) : null}
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="site-navigation"
              aria-label={menuOpen ? t("navbar.close") : t("navbar.menu")}
              onClick={() => setMenuOpen((open) => !open)}
              className={iconButtonClasses}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </nav>

        {/* Desktop top bar */}
        <nav aria-label={t("navbar.desktopLabel")} className="mx-auto hidden min-h-16 max-w-[1500px] items-center justify-between gap-2 rounded-full border border-line bg-surface px-4 shadow-card xl:gap-3 xl:px-6 lg:flex">
          <Link href="/" className="shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tight text-gray-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-ink">
            <span className="text-true-black dark:text-ink">مِهني</span><span aria-hidden="true" className="ms-1.5 inline-block h-2 w-2 rounded-full bg-brand-solid align-middle" />
            <span className="ms-2 hidden text-xs font-medium text-ink-2 xl:inline">mihni.work</span>
          </Link>
          <div className="flex items-center gap-1 xl:gap-2">
            {pathname !== "/" && primaryLinks.map((link) => (
              <Link key={link.label} href={link.href} aria-label={link.label} aria-current={isActive(link.href) ? "page" : undefined} className={linkClasses(link.href)}>
                {link.icon}
                <span className="hidden xl:inline">{link.label}</span>
              </Link>
            ))}
            {user && <NotificationBell />}
            {user ? (
              <button type="button" onClick={logout} className="min-h-11 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-coral-soft hover:text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {t("navbar.logout")}
              </button>
            ) : user === null ? (
              <>
                <Link href="/login" className={linkClasses("/login")}>{t("navbar.login")}</Link>
                <Link href="/signup" className="flex min-h-11 items-center whitespace-nowrap rounded-full bg-true-black px-5 py-2.5 text-center text-sm font-bold text-soft-white shadow-sm hover:bg-brand-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t("navbar.start")}</Link>
              </>
            ) : null}
            <div className="ms-1 flex shrink-0 items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          </div>
        </nav>

        {/* Menu sheet: secondary destinations and settings */}
        <div
          id="site-navigation"
          className={`${menuOpen ? "flex" : "hidden"} mx-3 mt-2 max-w-7xl flex-col gap-1 rounded-panel border border-border-light bg-surface p-4 shadow-card dark:border-line dark:bg-night-raised sm:mx-5 lg:hidden`}
        >
          {secondaryLinks.map(([label, href]) => (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={sheetLinkClasses(href)}>
              {label}
            </Link>
          ))}
          {user ? (
            <button type="button" onClick={logout} className="flex min-h-12 items-center whitespace-nowrap rounded-soft px-4 py-3 text-start text-sm font-medium text-ink-2 hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
              {t("navbar.logout")}
            </button>
          ) : user === null ? (
            <>
              <Link href="/login" className={sheetLinkClasses("/login")}>{t("navbar.login")}</Link>
              <Link href="/signup" className="flex min-h-12 items-center justify-center whitespace-nowrap rounded-full bg-true-black px-4 py-3 text-center text-sm font-bold text-soft-white hover:bg-brand-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {t("navbar.start")}
              </Link>
            </>
          ) : null}
          <div className="mt-2 flex items-center gap-2 border-t border-gray-200 pt-3 dark:border-gray-800">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <BottomNav user={user} />
    </>
  );
}

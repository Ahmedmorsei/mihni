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

export default function Navbar() {
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const { t, locale } = useLanguage();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Signed-in primary navigation follows the five product destinations
  // (Home, Discover, Create, Messages, Profile). Listing surfaces and the
  // dashboard workspace stay reachable from the mobile menu and footer so
  // the desktop bar stays uncrowded and Dashboard does not compete as a
  // primary destination.
  const primaryLinks = user
    ? [[t("navbar.home"), "/"], [t("navbar.discover"), "/discover"], [t("navbar.create"), "/create"], [t("navbar.messages"), "/messages"], [t("navbar.profile"), "/profile"]]
    : [[t("navbar.home"), "/"], [t("navbar.discover"), "/discover"], [t("navbar.opportunities"), "/opportunities"], [t("navbar.services"), "/services"], [t("navbar.requests"), "/requests"]];
  const secondaryLinks = user
    ? [[t("navbar.opportunities"), "/opportunities"], [t("navbar.services"), "/services"], [t("navbar.requests"), "/requests"], [t("navbar.myWork"), "/dashboard"]]
    : [];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const linkClasses = (href: string) =>
    `whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition ${
      isActive(href)
        ? "bg-true-black text-soft-white shadow-sm dark:bg-soft-white dark:text-true-black"
        : "text-gray-700 hover:bg-pastel-blue hover:text-true-black dark:text-gray-200 dark:hover:bg-night-raised dark:hover:text-soft-white"
    }`;

  const mobileLinkClasses = (href: string) =>
    `flex min-h-11 items-center whitespace-nowrap rounded-soft px-4 py-3 text-sm font-medium hover:bg-gray-100 hover:text-primary dark:hover:bg-night-raised ${
      isActive(href) ? "font-semibold text-primary" : "text-gray-700 dark:text-gray-200"
    }`;

  const logout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  return (
    <header dir={locale === "ar" ? "rtl" : "ltr"} className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <nav aria-label={t("navbar.label")} className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 rounded-full border border-white/70 bg-white/90 px-4 shadow-[0_12px_40px_rgba(37,60,70,0.10)] backdrop-blur sm:px-6 dark:border-white/10 dark:bg-night-raised/95">
        <Link href="/" className="shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tight text-gray-950 dark:text-white">
          <span className="text-primary">مِهني</span><span className="ms-2 text-xs font-medium text-gray-500">mihni.work</span>
        </Link>
        <button type="button" aria-expanded={menuOpen} aria-controls="site-navigation" onClick={() => setMenuOpen((open) => !open)} className="min-h-11 min-w-11 shrink-0 rounded-full border border-border-light bg-pastel-yellow px-4 py-2 text-sm font-bold text-true-black dark:border-gray-700 dark:bg-night lg:hidden">
          {menuOpen ? t("navbar.close") : t("navbar.menu")}
        </button>
        <div className="hidden items-center gap-1 lg:flex xl:gap-2">
          {primaryLinks.map(([label, href]) => (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={linkClasses(href)}>{label}</Link>
          ))}
          {user && <NotificationBell />}
          {user ? (
            <button type="button" onClick={logout} className="whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold text-gray-500 hover:bg-pastel-pink hover:text-true-black">{t("navbar.logout")}</button>
          ) : (
            <>
              <Link href="/login" className={linkClasses("/login")}>{t("navbar.login")}</Link>
              <Link href="/signup" className="whitespace-nowrap rounded-full bg-true-black px-5 py-2.5 text-center text-sm font-bold text-soft-white shadow-sm hover:bg-primary">{t("navbar.start")}</Link>
            </>
          )}
          <div className="ms-1 flex shrink-0 items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </nav>
      <div id="site-navigation" className={`${menuOpen ? "flex" : "hidden"} mx-auto mt-2 max-w-7xl flex-col gap-1 rounded-panel border border-white/70 bg-white/95 p-4 shadow-[0_12px_40px_rgba(37,60,70,0.10)] dark:border-white/10 dark:bg-night-raised lg:hidden`}>
        {primaryLinks.map(([label, href]) => (
          <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={mobileLinkClasses(href)}>{label}</Link>
        ))}
        {secondaryLinks.length > 0 && (
          <div className="mt-2 border-t border-gray-200 pt-2 dark:border-gray-800">
            {secondaryLinks.map(([label, href]) => (
              <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={mobileLinkClasses(href)}>{label}</Link>
            ))}
          </div>
        )}
        {user && <NotificationBell />}
        {user ? (
          <button type="button" onClick={logout} className="flex min-h-11 items-center whitespace-nowrap rounded-soft px-4 py-3 text-start text-sm font-medium text-gray-500 hover:text-primary">{t("navbar.logout")}</button>
        ) : (
          <>
            <Link href="/login" className={mobileLinkClasses("/login")}>{t("navbar.login")}</Link>
            <Link href="/signup" className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-true-black px-4 py-3 text-center text-sm font-bold text-soft-white hover:bg-primary">{t("navbar.start")}</Link>
          </>
        )}
        <div className="mt-2 flex items-center gap-2 border-t border-gray-200 pt-3 dark:border-gray-800">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const linkClasses =
  "inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

export default function Footer() {
  const { t } = useLanguage();
  const links = [
    { href: "/explore", label: t("navbar.explore") },
    { href: "/discover", label: t("navbar.discover") },
    { href: "/learn", label: t("navbar.learn") },
    { href: "/opportunities", label: t("navbar.opportunities") },
    { href: "/services", label: t("navbar.services") },
    { href: "/requests", label: t("navbar.requests") },
    { href: "/login", label: t("navbar.login") },
  ];
  return (
    <footer className="rounded-b-[18px] border-t border-line bg-surface">
      {/* Stack until lg: at tablet widths a single row squeezed the
          brand, seven links and the copyright into each other. */}
      <div className="mx-auto flex max-w-[1180px] flex-col gap-4 px-4 py-8 text-sm sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:px-7">
        <div className="min-w-0 shrink-0">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-extrabold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            مِهني
            <span
              aria-hidden="true"
              className="ms-1.5 inline-block h-2 w-2 rounded-full bg-brand-solid"
            />
          </Link>
          <p className="mt-1 text-ink-2">{t("footer.tagline")}</p>
        </div>
        <nav
          aria-label={t("navbar.label")}
          className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-ink-2"
        >
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={linkClasses}>
              {link.label}
            </Link>
          ))}
        </nav>
        <p dir="ltr" className="shrink-0 text-xs font-semibold text-ink-2">
          © {new Date().getFullYear()} Mihni
        </p>
      </div>
    </footer>
  );
}

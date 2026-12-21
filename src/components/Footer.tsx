"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="rounded-b-[18px] border-t border-line bg-surface">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-5 px-4 py-8 lg:px-7 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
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
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-ink-2">
          <Link
            href="/discover"
            className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("navbar.discover")}
          </Link>
          <Link
            href="/opportunities"
            className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("navbar.opportunities")}
          </Link>
          <Link
            href="/services"
            className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("navbar.services")}
          </Link>
          <Link
            href="/requests"
            className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("navbar.requests")}
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("navbar.login")}
          </Link>
        </div>
        <p dir="ltr" className="text-xs font-semibold text-ink-2">
          © {new Date().getFullYear()} Mihni
        </p>
      </div>
    </footer>
  );
}

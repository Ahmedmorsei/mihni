"use client";

import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

// Lets server-rendered pages (public profile) localize their static
// headings and direction from the client language choice without
// giving up server rendering of the data itself.

export function LocalizedText({ k }: { k: string }) {
  const { t } = useLanguage();
  return <>{t(k)}</>;
}

export function LocaleShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { locale } = useLanguage();
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className={className}>
      {children}
    </div>
  );
}

"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import arSA from "@astryxdesign/core/locales/ar-SA.json";
import { LanguageProvider, useLanguage } from "@/lib/i18n/LanguageContext";
import { AuthProvider } from "@/lib/auth/AuthContext";
import { ToastProvider } from "@/components/Toast";

/**
 * Astryx (Meta design system, pinned 0.7.32) provides the component layer
 * for new surfaces; Mihni tokens in globals.css keep the prototype's exact
 * semantic tones. Theme mode mirrors the existing `.dark` class strategy
 * (ThemeToggle + pre-hydration script) so both halves flip together, and
 * the Astryx locale follows the same source as Mihni's own i18n.
 */
function AstryxProviders({ children }: { children: ReactNode }) {
  const { locale } = useLanguage();
  const [mode, setMode] = useState<"light" | "dark">("light");

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setMode(root.classList.contains("dark") ? "dark" : "light");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return (
    <Theme theme={neutralTheme} mode={mode}>
      <InternationalizationProvider
        locale={locale === "ar" ? "ar-SA" : "en"}
        messages={locale === "ar" ? { "ar-SA": arSA } : undefined}
      >
        <LinkProvider component={Link}>{children}</LinkProvider>
      </InternationalizationProvider>
    </Theme>
  );
}

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <LanguageProvider>
      <AstryxProviders>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </AstryxProviders>
    </LanguageProvider>
  );
}

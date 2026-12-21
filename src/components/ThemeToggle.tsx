"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const STORAGE_KEY = "theme";

function getInitialTheme(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "dark") return true;
    if (stored === "light") return false;
  } catch {
    // localStorage can be unavailable (privacy mode, SSR, etc.) - ignore.
  }

  // Owner visual reference is a light cream canvas: without a stored
  // choice, default to light, matching the layout theme script.
  return false;
}

export default function ThemeToggle() {
  const { t } = useLanguage();
  const [dark, setDark] = useState<boolean>(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);

    try {
      window.localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
    } catch {
      // Ignore write errors (e.g. storage disabled/full).
    }
  }, [dark]);

  return (
    <button
      onClick={() => setDark((prev) => !prev)}
      className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold text-ink-2 transition hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      aria-label={t("theme.toggleLabel")}
    >
      {dark ? t("theme.light") : t("theme.dark")}
    </button>
  );
}

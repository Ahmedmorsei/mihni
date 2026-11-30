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

  // Electric Social is dark-first: without a stored choice, default to
  // dark so this matches the pre-hydration theme script in the layout.
  return true;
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
      className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg border border-gray-300 px-3 text-sm dark:border-gray-700"
      aria-label={t("theme.toggleLabel")}
    >
      {dark ? t("theme.light") : t("theme.dark")}
    </button>
  );
}

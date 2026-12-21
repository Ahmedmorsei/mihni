"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";

// Edit / Saved / Settings shortcuts, rendered only on your own public
// profile. Other visitors see Follow / Message / Block instead.

export default function OwnProfileActions({ profileId }: { profileId: string }) {
  const { t } = useLanguage();
  const [isSelf, setIsSelf] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setIsSelf(data.user?.id === profileId);
    });
    return () => {
      active = false;
    };
  }, [profileId]);

  if (!isSelf) return null;

  const primary =
    "inline-flex min-h-11 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
  const secondary =
    "inline-flex min-h-11 items-center rounded-full bg-surface px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-night dark:text-ink dark:ring-line";

  return (
    <>
      <Link href="/profile" className={primary}>
        {t("profileSocial.editProfile")}
      </Link>
      <Link href="/saved" className={secondary}>
        {t("profileSocial.saved")}
      </Link>
      <Link href="/settings" className={secondary}>
        {t("profileSocial.settings")}
      </Link>
    </>
  );
}

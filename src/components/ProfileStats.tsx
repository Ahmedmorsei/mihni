"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { parseFollowCounts, type FollowCounts } from "@/lib/social";

// Familiar profile counters: posts (real server count passed in),
// followers / following (aggregate RPC over real follow rows, loaded
// with the viewer's session). If the social migration is not applied
// yet, follower counters are omitted rather than shown as zero.

export default function ProfileStats({
  profileId,
  username,
  postCount,
}: {
  profileId: string;
  username: string;
  postCount: number | null;
}) {
  const { t } = useLanguage();
  const [counts, setCounts] = useState<FollowCounts | null>(null);

  useEffect(() => {
    let active = true;
    supabase
      .rpc("profile_follow_counts", { p_profile_id: profileId })
      .then(({ data, error }) => {
        if (active) setCounts(error ? null : parseFollowCounts(data));
      });
    return () => {
      active = false;
    };
  }, [profileId]);

  const cell =
    "flex min-h-11 flex-col items-center justify-center rounded-2xl px-3 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
  const number = "text-lg font-extrabold tabular-nums";
  const label = "text-xs font-semibold text-gray-600 dark:text-gray-300";

  return (
    <div className="mt-5 grid grid-cols-3 gap-2 rounded-[1.5rem] bg-pastel-yellow/70 p-2 text-true-black ring-1 ring-border-light dark:bg-night dark:text-soft-white dark:ring-white/10">
      <a href="#profile-posts" className={cell}>
        <span className={number}>{postCount ?? "—"}</span>
        <span className={label}>{t("profileSocial.posts")}</span>
      </a>
      {counts ? (
        <>
          <Link href={`/pro/${encodeURIComponent(username)}/followers`} className={cell}>
            <span className={number}>{counts.followers}</span>
            <span className={label}>{t("profileSocial.followers")}</span>
          </Link>
          <Link href={`/pro/${encodeURIComponent(username)}/following`} className={cell}>
            <span className={number}>{counts.following}</span>
            <span className={label}>{t("profileSocial.following")}</span>
          </Link>
        </>
      ) : (
        <>
          <span className={cell} aria-hidden="true">
            <span className={number}>—</span>
            <span className={label}>{t("profileSocial.followers")}</span>
          </span>
          <span className={cell} aria-hidden="true">
            <span className={number}>—</span>
            <span className={label}>{t("profileSocial.following")}</span>
          </span>
        </>
      )}
    </div>
  );
}

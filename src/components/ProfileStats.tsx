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
    "flex min-h-11 flex-col items-center justify-center rounded-[12px] px-3 py-2 text-center transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
  const number = "text-lg font-extrabold tabular-nums text-ink";
  const label = "text-xs font-semibold text-ink-3";

  return (
    <div className="mt-5 grid max-w-md grid-cols-3 gap-1 rounded-[14px] bg-canvas p-1.5 ring-1 ring-line">
      <a href="#profile-posts" className={cell}>
        <span className={number}>{postCount ?? "—"}</span>
        <span className={label}>{t("profileSocial.posts")}</span>
      </a>
      {counts ? (
        <>
          <Link
            href={`/pro/${encodeURIComponent(username)}/followers`}
            className={cell}
          >
            <span className={number}>{counts.followers}</span>
            <span className={label}>{t("profileSocial.followers")}</span>
          </Link>
          <Link
            href={`/pro/${encodeURIComponent(username)}/following`}
            className={cell}
          >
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

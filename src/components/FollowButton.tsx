"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import Link from "next/link";
import { parseFollowCounts, type FollowCounts } from "@/lib/social";

// Follow/unfollow + real follower/following aggregates for one profile.
// Counts come from profile_follow_counts() over real follow rows and
// are reloaded after every write. If the social migration is not
// applied yet, the RPC errors and this renders nothing.

export default function FollowButton({
  profileId,
  showCounts = true,
}: {
  profileId: string;
  showCounts?: boolean;
}) {
  const { t } = useLanguage();
  const [counts, setCounts] = useState<FollowCounts | null>(null);
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("profile_follow_counts", {
      p_profile_id: profileId,
    });
    setCounts(rpcError ? null : parseFollowCounts(data));
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) setMe(data.user?.id ?? null);
    });
    load().catch(() => {
      if (!cancelled) setCounts(null);
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (counts === null || me === undefined) return null;
  const isSelf = me !== null && me === profileId;

  async function toggle() {
    if (!me || !counts) return;
    setBusy(true);
    setError(null);
    const { error: writeError } = counts.myFollowing
      ? await supabase
          .from("follows")
          .delete()
          .eq("follower_id", me)
          .eq("followee_id", profileId)
      : await supabase
          .from("follows")
          .insert({ follower_id: me, followee_id: profileId });
    setBusy(false);
    if (writeError) {
      setError(t("social.followError"));
      return;
    }
    await load();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      {showCounts && (
        <span className="text-sm font-bold text-gray-600 dark:text-gray-300">
          {counts.followers} {t("social.followers")} · {counts.following}{" "}
          {t("social.followingCount")}
        </span>
      )}
      {me === null && (
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-full bg-black px-5 py-2.5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:bg-white dark:text-black"
        >
          {t("social.follow")}
        </Link>
      )}
      {me && !isSelf && (
        <button
          type="button"
          disabled={busy}
          aria-pressed={counts.myFollowing}
          onClick={toggle}
          className={`inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-extrabold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${
            counts.myFollowing
              ? "bg-gray-100 text-true-black ring-2 ring-black dark:bg-night dark:text-soft-white dark:ring-white"
              : "bg-black text-white dark:bg-white dark:text-black"
          }`}
        >
          {counts.myFollowing ? t("social.following") : t("social.follow")}
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm font-bold text-coral">
          {error}
        </span>
      )}
    </span>
  );
}

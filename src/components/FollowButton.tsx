"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useAuth } from "@/lib/auth/AuthContext";
import Link from "next/link";
import { parseFollowCounts, type FollowCounts } from "@/lib/social";

// Follow/unfollow + real follower/following aggregates for one profile.
// Counts come from profile_follow_counts() over real follow rows.
// Toggling flips immediately (optimistic, follower count adjusted by
// the one real row being added/removed) and rolls back if the write
// fails, then reconciles with the server aggregate. If the social
// migration is not applied yet, the RPC errors and this renders nothing.

export default function FollowButton({
  profileId,
  showCounts = true,
}: {
  profileId: string;
  showCounts?: boolean;
}) {
  const { t } = useLanguage();
  const [counts, setCounts] = useState<FollowCounts | null>(null);
  const { user } = useAuth();
  const me = user === undefined ? undefined : (user?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("profile_follow_counts", {
      p_profile_id: profileId,
    });
    // Keep the last known counts if a reconcile read fails (e.g.
    // right after an optimistic toggle) instead of vanishing.
    setCounts((previous) =>
      rpcError ? previous : (parseFollowCounts(data) ?? previous),
    );
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;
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
    if (!me || !counts || busy) return;
    const previous = counts;
    const nextFollowing = !previous.myFollowing;
    setBusy(true);
    setError(null);
    setCounts({
      ...previous,
      myFollowing: nextFollowing,
      followers: Math.max(
        0,
        previous.followers + (nextFollowing ? 1 : -1),
      ),
    });
    const { error: writeError } = previous.myFollowing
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
      setCounts(previous);
      setError(t("social.followError"));
      return;
    }
    await load();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      {showCounts && (
        <span className="text-sm font-bold text-ink-2">
          {counts.followers} {t("social.followers")} · {counts.following}{" "}
          {t("social.followingCount")}
        </span>
      )}
      {me === null && (
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 py-2.5 text-sm font-extrabold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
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
          className={`inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-extrabold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            counts.myFollowing
              ? "bg-brand-soft text-brand ring-1 ring-line"
              : "bg-ink text-on-ink"
          }`}
        >
          {counts.myFollowing ? t("social.following") : t("social.follow")}
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm font-bold text-coral-text">
          {error}
        </span>
      )}
    </span>
  );
}

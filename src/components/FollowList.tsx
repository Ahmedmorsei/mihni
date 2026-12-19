"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { parseFollowList, type FollowListEntry } from "@/lib/social";
import PersonCard from "@/components/PersonCard";
import Spinner from "@/components/Spinner";

// Followers / following list for one published profile. Loaded with
// the viewer's session through profile_follow_list(), so blocked
// pairs are excluded by the database. Before that migration lands on
// an environment the RPC errors and we say the list is unavailable —
// never an invented empty list.

const PAGE_SIZE = 30;

export default function FollowList({
  profileId,
  kind,
}: {
  profileId: string;
  kind: "followers" | "following";
}) {
  const { t } = useLanguage();
  const [entries, setEntries] = useState<FollowListEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const loadPage = useCallback(
    async (offset: number) => {
      const { data, error: rpcError } = await supabase.rpc("profile_follow_list", {
        p_profile_id: profileId,
        p_kind: kind,
        p_limit: PAGE_SIZE,
        p_offset: offset,
      });
      if (rpcError) return null;
      return parseFollowList(data);
    },
    [profileId, kind],
  );

  useEffect(() => {
    let active = true;
    loadPage(0).then((page) => {
      if (!active) return;
      if (page === null) setError(true);
      else {
        setEntries(page);
        setHasMore(page.length === PAGE_SIZE);
      }
    });
    return () => {
      active = false;
    };
  }, [loadPage]);

  async function loadMore() {
    if (!entries) return;
    setLoadingMore(true);
    const page = await loadPage(entries.length);
    setLoadingMore(false);
    if (page === null) {
      setError(true);
      return;
    }
    setEntries([...entries, ...page]);
    setHasMore(page.length === PAGE_SIZE);
  }

  if (error && !entries) {
    return (
      <p role="alert" className="mt-8 rounded-[1.5rem] bg-pastel-pink p-6 text-center font-semibold text-true-black dark:bg-coral/20 dark:text-soft-white">
        {t("profileSocial.listUnavailable")}
      </p>
    );
  }
  if (!entries) {
    return (
      <div className="flex min-h-40 items-center justify-center" aria-busy="true">
        <Spinner className="h-6 w-6 text-primary" />
      </div>
    );
  }
  if (!entries.length) {
    return (
      <p className="mt-8 rounded-[1.5rem] bg-pastel-lavender p-6 text-center font-semibold text-true-black dark:bg-night-raised dark:text-soft-white">
        {kind === "followers"
          ? t("profileSocial.noFollowers")
          : t("profileSocial.noFollowing")}
      </p>
    );
  }

  return (
    <>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {entries.map((entry) => (
          <PersonCard key={entry.id} person={entry} />
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-4 text-sm font-bold text-coral">
          {t("profileSocial.listError")}
        </p>
      )}
      {hasMore && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="mt-6 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t("profileSocial.loadMore")}
        </button>
      )}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { avatarInitial } from "@/lib/avatarInitial";
import { formatDate } from "@/lib/format";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import { pastelToneFor, type PersonSummary } from "@/components/PersonCard";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import EmptyState from "@/components/EmptyState";
import Spinner from "@/components/Spinner";

// Private saved posts. post_saves RLS only ever returns the saver's
// own rows; posts whose author unpublished/blocked/deleted are
// counted and explained instead of silently vanishing.

type SavedPost = {
  id: string;
  body: string;
  created_at: string;
  saved_at: string;
  author: PersonSummary;
  media: PostMediaItem[];
};

export default function SavedPage() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [posts, setPosts] = useState<SavedPost[]>([]);
  const [unavailable, setUnavailable] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.replace("/login?redirectTo=%2Fsaved");
        return;
      }
      try {
        const { data: saves, error: savesError } = await supabase
          .from("post_saves")
          .select("post_id,created_at")
          .eq("user_id", userData.user.id)
          .order("created_at", { ascending: false })
          .limit(50);
        if (savesError) throw savesError;
        const saveRows = saves ?? [];
        if (!saveRows.length) {
          if (active) setLoading(false);
          return;
        }
        const { data: postRows, error: postsError } = await supabase
          .from("posts")
          .select("id,author_id,body,created_at")
          .in(
            "id",
            saveRows.map((row) => row.post_id),
          );
        if (postsError) throw postsError;
        const postsById = new Map((postRows ?? []).map((row) => [row.id, row]));

        const authorIds = Array.from(
          new Set((postRows ?? []).map((row) => row.author_id)),
        );
        const authorsById = new Map<string, PersonSummary>();
        if (authorIds.length) {
          const { data: authors, error: authorsError } = await supabase
            .from("profiles")
            .select("id,full_name,username,avatar_url,headline")
            .in("id", authorIds)
            .not("username", "is", null);
          if (authorsError) throw authorsError;
          for (const author of authors ?? []) {
            if (!author.username) continue;
            authorsById.set(author.id, {
              id: author.id,
              fullName: author.full_name,
              username: author.username,
              avatarUrl: author.avatar_url,
              headline: author.headline,
            });
          }
        }

        const visible: SavedPost[] = [];
        for (const save of saveRows) {
          const post = postsById.get(save.post_id);
          const author = post ? authorsById.get(post.author_id) : undefined;
          if (!post || !author) continue;
          visible.push({
            id: post.id,
            body: post.body,
            created_at: post.created_at,
            saved_at: save.created_at,
            author,
            media: [],
          });
        }
        const { byPost } = await fetchPostMedia(
          supabase,
          visible.map((post) => post.id),
        );
        if (!active) return;
        setPosts(visible.map((post) => ({ ...post, media: byPost.get(post.id) ?? [] })));
        setUnavailable(saveRows.length - visible.length);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mihni-rise mx-auto my-4 max-w-3xl rounded-[2.5rem] bg-white px-4 py-8 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-12 dark:bg-night-raised"
    >
      <h1 className="text-3xl font-extrabold">{t("savedPage.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
        {t("savedPage.subtitle")}
      </p>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-primary" />
        </div>
      ) : loadError ? (
        <EmptyState tone="error" title={t("savedPage.loadError")} />
      ) : !posts.length && !unavailable ? (
        <EmptyState
          title={t("savedPage.emptyTitle")}
          description={t("savedPage.emptyHint")}
          ctaHref="/explore?tab=posts"
          ctaLabel={t("savedPage.exploreCta")}
        />
      ) : (
        <>
          {unavailable > 0 && (
            <p role="status" className="mt-6 rounded-[1.5rem] bg-pastel-yellow p-4 text-sm font-bold text-true-black dark:bg-night dark:text-soft-white">
              {unavailable} {t("savedPage.unavailableNote")}
            </p>
          )}
          <ul className="mt-6 space-y-4">
            {posts.map((post) => (
              <li
                key={post.id}
                className={`rounded-[1.75rem] ${pastelToneFor(post.id)} p-5 text-true-black ring-1 ring-border-light dark:text-soft-white dark:ring-white/10 dark:[background:rgba(255,255,255,0.06)]`}
              >
                <Link
                  href={`/pro/${encodeURIComponent(post.author.username)}`}
                  className="flex items-center gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {post.author.avatarUrl ? (
                    <Image
                      src={post.author.avatarUrl}
                      alt=""
                      width={44}
                      height={44}
                      unoptimized
                      className="h-11 w-11 rounded-full object-cover ring-2 ring-white"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-white/80 font-extrabold text-true-black ring-2 ring-white"
                    >
                      {avatarInitial(post.author.fullName || post.author.username)}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-extrabold">
                      {post.author.fullName || post.author.username}
                    </span>
                    <span dir="ltr" className="block truncate text-start text-sm font-semibold opacity-70">
                      @{post.author.username}
                    </span>
                  </span>
                </Link>
                <p className="mt-4 whitespace-pre-wrap text-[15px] leading-8">{post.body}</p>
                <PostMediaCarousel items={post.media} />
                <PostSocialBar postId={post.id} authorId={post.author.id} />
                <p className="mt-3 text-xs font-bold opacity-60">
                  {t("savedPage.savedOn")} {formatDate(locale, post.saved_at)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

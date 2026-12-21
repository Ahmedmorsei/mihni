"use client";

import { use, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { formatDate } from "@/lib/format";
import { avatarInitial } from "@/lib/avatarInitial";
import { isPostEdited, isPostId } from "@/lib/posts";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import PostMediaCarousel from "@/components/PostMediaCarousel";
import PostSocialBar from "@/components/PostSocialBar";
import PostOwnerControls from "@/components/PostOwnerControls";
import ReportButton from "@/components/ReportButton";

// Standalone post page: the shareable destination behind every feed
// card and shared link. Public read through the anonymous client and
// existing RLS; only approved public columns are selected. A missing
// or deleted post shows a guiding empty state, never fake content.

type PostDetail = {
  id: string;
  body: string;
  created_at: string;
  updated_at: string | null;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  authorHeadline: string | null;
  media: PostMediaItem[];
};

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "missing" }
  | { status: "ready"; post: PostDetail };

export default function PostPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = use(paramsPromise);
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!isPostId(params.id)) {
      setState({ status: "missing" });
      return;
    }
    setState({ status: "loading" });
    try {
      // updated_at arrives with the owner-edit migration; before it is
      // applied on Test the column does not exist, so fall back to the
      // original column set instead of failing the whole page.
      let row: {
        id: string;
        author_id: string;
        body: string;
        created_at: string;
        updated_at?: string | null;
      } | null = null;
      const withUpdated = await supabase
        .from("posts")
        .select("id,author_id,body,created_at,updated_at")
        .eq("id", params.id)
        .maybeSingle();
      if (!withUpdated.error) {
        row = withUpdated.data;
      } else {
        const fallback = await supabase
          .from("posts")
          .select("id,author_id,body,created_at")
          .eq("id", params.id)
          .maybeSingle();
        if (fallback.error) throw fallback.error;
        row = fallback.data;
      }
      if (!row) {
        setState({ status: "missing" });
        return;
      }
      const { data: author, error: authorError } = await supabase
        .from("profiles")
        .select("id,full_name,username,avatar_url,headline")
        .eq("id", row.author_id)
        .not("username", "is", null)
        .maybeSingle();
      if (authorError) throw authorError;
      if (!author?.username) {
        // Author is not a published profile: do not render the post
        // without a real, attributable author.
        setState({ status: "missing" });
        return;
      }
      const { byPost } = await fetchPostMedia(supabase, [row.id]);
      setState({
        status: "ready",
        post: {
          id: row.id,
          body: row.body,
          created_at: row.created_at,
          updated_at: row.updated_at ?? null,
          authorId: row.author_id,
          authorName: author.full_name || author.username,
          authorUsername: author.username,
          authorAvatar: author.avatar_url,
          authorHeadline: author.headline,
          media: byPost.get(row.id) ?? [],
        },
      });
    } catch {
      setState({ status: "error" });
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const ctaPrimary =
    "inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
  const ctaSecondary =
    "inline-flex min-h-11 items-center rounded-full bg-surface px-6 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-ink";

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center text-sm font-extrabold text-ink-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand "
      >
        {t("post.backToFeed")}
      </Link>

      {state.status === "loading" && (
        <p role="status" className="mt-6 rounded-[18px] bg-surface px-7 py-8 text-ink-2 ring-1 ring-line">
          {t("post.loading")}
        </p>
      )}

      {state.status === "error" && (
        <div role="alert" className="mt-6 rounded-[18px] bg-coral-soft px-8 py-10 text-center">
          <p className="leading-8 text-coral-text">{t("post.loadError")}</p>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className={`mt-4 ${ctaPrimary}`}>
            {t("post.retry")}
          </button>
        </div>
      )}

      {state.status === "missing" && (
        <div className="mt-6 rounded-[18px] bg-surface px-8 py-10 text-center shadow-card ring-1 ring-line">
          <h1 className="text-2xl font-extrabold">{t("post.notFoundTitle")}</h1>
          <p className="mx-auto mt-3 max-w-md leading-8 text-ink-2">
            {t("post.notFoundText")}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/" className={ctaPrimary}>
              {t("post.backToFeed")}
            </Link>
            <Link href="/discover" className={ctaSecondary}>
              {t("post.discoverCta")}
            </Link>
            <Link href="/create" className={ctaSecondary}>
              {t("post.createCta")}
            </Link>
          </div>
        </div>
      )}

      {state.status === "ready" && (
        <article className="mihni-card mihni-rise mt-6 rounded-[18px] bg-surface p-7 sm:p-9">
          <Link
            href={`/pro/${state.post.authorUsername}`}
            className="flex items-center gap-3 rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {state.post.authorAvatar ? (
              <Image
                src={state.post.authorAvatar}
                alt=""
                width={56}
                height={56}
                unoptimized
                className="h-14 w-14 shrink-0 rounded-full object-cover ring-4 ring-surface dark:ring-night-raised"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black ring-4 ring-surface dark:ring-night-raised"
              >
                {avatarInitial(state.post.authorName)}
              </span>
            )}
            <span className="min-w-0">
              <span dir="auto" className="block truncate font-extrabold">{state.post.authorName}</span>
              {state.post.authorHeadline && (
                <span className="block truncate text-sm font-semibold text-ink-2">
                  {state.post.authorHeadline}
                </span>
              )}
              <time dateTime={state.post.created_at} className="block text-xs font-semibold text-ink-2">
                {formatDate(locale, state.post.created_at)}
                {isPostEdited(state.post.created_at, state.post.updated_at) && (
                  <> · {t("post.edited")}</>
                )}
              </time>
            </span>
            <span className="ms-auto shrink-0 rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-true-black dark:bg-canvas dark:text-ink">
              {t("home.postBadge")}
            </span>
          </Link>

          <h1 className="sr-only">{state.post.authorName}</h1>
          <p dir="auto" className="mt-6 whitespace-pre-wrap text-lg leading-9 text-ink ">
            {state.post.body}
          </p>
          <PostMediaCarousel items={state.post.media} showReport />

          <PostOwnerControls
            postId={state.post.id}
            authorId={state.post.authorId}
            body={state.post.body}
            onEdited={(nextBody) =>
              setState((current) =>
                current.status === "ready"
                  ? { status: "ready", post: { ...current.post, body: nextBody, updated_at: new Date().toISOString() } }
                  : current
              )
            }
            onDeleted={() => router.push("/")}
          />

          <PostSocialBar
            postId={state.post.id}
            authorId={state.post.authorId}
            defaultCommentsOpen
            showOpenPost={false}
          />

          <div className="mt-4">
            <ReportButton targetType="post" targetId={state.post.id} ownerId={state.post.authorId} />
          </div>
        </article>
      )}
    </main>
  );
}

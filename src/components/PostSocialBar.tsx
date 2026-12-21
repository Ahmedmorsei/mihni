"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useAuth } from "@/lib/auth/AuthContext";
import { formatDate } from "@/lib/format";
import ReportButton from "@/components/ReportButton";
import SharePostButton from "@/components/SharePostButton";
import { postPath } from "@/lib/posts";
import {
  BookmarkIcon,
  CommentIcon,
  HeartIcon,
  LightbulbIcon,
  SupportIcon,
} from "./icons";
import {
  COMMENT_MAX_LENGTH,
  REACTION_KINDS,
  nextReaction,
  parsePostSocialCounts,
  validateCommentBody,
  type PostSocialCounts,
  type ReactionKind,
} from "@/lib/social";

// Reactions / saves / comments for one post. Counts are server
// aggregates over real rows and are reloaded after every write.
// Saving flips immediately (optimistic) and rolls back if the write
// fails, then reconciles with the server aggregate. If the social
// migration is not applied yet the counts RPC errors and the bar
// renders nothing, so post cards keep working exactly as before.

type CommentRow = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  authorName: string;
  authorUsername: string | null;
};

const chipBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface/80 px-4 py-2 text-sm font-extrabold text-true-black disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-surface/80 dark:text-ink";
const chipActive = "ring-2 ring-brand";

const REACTION_ICONS = {
  like: <HeartIcon className="h-5 w-5" />,
  insightful: <LightbulbIcon className="h-5 w-5" />,
  support: <SupportIcon className="h-5 w-5" />,
} as const;

export default function PostSocialBar({
  postId,
  authorId,
  defaultCommentsOpen = false,
  showOpenPost = true,
  onSavedChange,
}: {
  postId: string;
  authorId: string;
  defaultCommentsOpen?: boolean;
  showOpenPost?: boolean;
  /** Fired optimistically on save/unsave and again with the previous
   * value if the write fails and the flip is rolled back. */
  onSavedChange?: (saved: boolean) => void;
}) {
  const { t, locale } = useLanguage();
  const [counts, setCounts] = useState<PostSocialCounts | null>(null);
  const { user } = useAuth();
  const me = user === undefined ? undefined : (user?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(defaultCommentsOpen);
  const [comments, setComments] = useState<CommentRow[] | null>(null);
  const [commentsError, setCommentsError] = useState(false);
  const [draft, setDraft] = useState("");

  const loadCounts = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("post_social_counts", {
      p_post_id: postId,
    });
    // Keep the last known counts if a reconcile read fails (e.g.
    // right after an optimistic save) instead of blanking the bar.
    setCounts((previous) =>
      rpcError ? previous : (parsePostSocialCounts(data) ?? previous),
    );
  }, [postId]);

  useEffect(() => {
    let cancelled = false;
    loadCounts().catch(() => {
      if (!cancelled) setCounts(null);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCounts]);

  const loadComments = useCallback(async () => {
    setCommentsError(false);
    const { data, error: queryError } = await supabase
      .from("post_comments")
      .select("id, author_id, body, created_at")
      .eq("post_id", postId)
      .eq("status", "published")
      .order("created_at", { ascending: true })
      .limit(100);
    if (queryError || !data) {
      setCommentsError(true);
      setComments(null);
      return;
    }
    const authorIds = Array.from(new Set(data.map((c) => c.author_id)));
    const { data: authors } = authorIds.length
      ? await supabase
          .from("profiles")
          .select("id, full_name, username")
          .in("id", authorIds)
          .not("username", "is", null)
      : { data: [] };
    const byId = new Map((authors ?? []).map((a) => [a.id, a]));
    setComments(
      data.flatMap((c) => {
        const author = byId.get(c.author_id);
        if (!author?.username) return [];
        return [
          {
            ...c,
            authorName: author.full_name || author.username,
            authorUsername: author.username,
          },
        ];
      }),
    );
  }, [postId]);

  useEffect(() => {
    if (defaultCommentsOpen) void loadComments();
    // Only on mount: opening the post page shows its comments directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (me === undefined) return null;
  if (counts === null) {
    // Social counts unavailable (e.g. migration not applied yet):
    // sharing and opening the post still work, nothing is invented.
    return (
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <SharePostButton postId={postId} className={chipBtn} />
        {showOpenPost && (
          <Link href={postPath(postId)} className={chipBtn}>
            {t("post.viewPost")}
          </Link>
        )}
      </div>
    );
  }
  const isAuthor = me !== null && me === authorId;

  async function act(fn: () => Promise<{ error: unknown }>) {
    setBusy(true);
    setError(null);
    const { error: actionError } = await fn();
    setBusy(false);
    if (actionError) {
      setError(t("social.actionError"));
      return false;
    }
    await loadCounts();
    return true;
  }

  async function tapReaction(kind: ReactionKind) {
    if (!me || !counts) return;
    const next = nextReaction(counts.myReaction, kind);
    await act(async () => {
      if (next === null) {
        return supabase
          .from("post_reactions")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", me);
      }
      if (counts.myReaction === null) {
        return supabase
          .from("post_reactions")
          .insert({ post_id: postId, user_id: me, kind: next });
      }
      return supabase
        .from("post_reactions")
        .update({ kind: next })
        .eq("post_id", postId)
        .eq("user_id", me);
    });
  }

  async function tapSave() {
    if (!me || !counts || busy) return;
    const previous = counts;
    const nextSaved = !previous.mySaved;
    // Optimistic flip (button + any parent list) before the write.
    setBusy(true);
    setError(null);
    setCounts({ ...previous, mySaved: nextSaved });
    onSavedChange?.(nextSaved);
    const { error: writeError } = previous.mySaved
      ? await supabase
          .from("post_saves")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", me)
      : await supabase
          .from("post_saves")
          .insert({ post_id: postId, user_id: me });
    setBusy(false);
    if (writeError) {
      // Roll back the flip everywhere it was applied.
      setCounts(previous);
      onSavedChange?.(previous.mySaved);
      setError(t("social.actionError"));
      return;
    }
    await loadCounts();
  }

  async function submitComment() {
    if (!me) return;
    if (validateCommentBody(draft)) {
      setError(t("social.commentError"));
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insertError } = await supabase.from("post_comments").insert({
      post_id: postId,
      author_id: me,
      body: draft.trim(),
    });
    setBusy(false);
    if (insertError) {
      setError(
        insertError.message?.includes("rate_limited")
          ? t("social.commentRateLimited")
          : t("social.commentError"),
      );
      return;
    }
    setDraft("");
    await Promise.all([loadCounts(), loadComments()]);
  }

  async function deleteComment(commentId: string) {
    const ok = await act(async () =>
      supabase.from("post_comments").delete().eq("id", commentId),
    );
    if (ok) await loadComments();
  }

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        {!isAuthor &&
          REACTION_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              disabled={busy || !me}
              aria-pressed={counts.myReaction === kind}
              onClick={() => tapReaction(kind)}
              className={`${chipBtn} ${counts.myReaction === kind ? chipActive : ""}`}
            >
              {REACTION_ICONS[kind]}
              {t(`social.${kind}`)}
              {counts.reactions[kind] > 0 && (
                <span>{counts.reactions[kind]}</span>
              )}
            </button>
          ))}
        <button
          type="button"
          disabled={busy}
          aria-expanded={commentsOpen}
          onClick={() => {
            const next = !commentsOpen;
            setCommentsOpen(next);
            if (next && comments === null) void loadComments();
          }}
          className={chipBtn}
        >
          <CommentIcon className="h-5 w-5" />
          {t("social.comments")}
          {counts.commentCount > 0 && <span>{counts.commentCount}</span>}
        </button>
        {me && (
          <button
            type="button"
            disabled={busy}
            aria-pressed={counts.mySaved}
            onClick={tapSave}
            className={`${chipBtn} ${counts.mySaved ? chipActive : ""}`}
          >
            <BookmarkIcon className="h-5 w-5" />
            {counts.mySaved ? t("social.saved") : t("social.save")}
          </button>
        )}
        <SharePostButton postId={postId} className={chipBtn} />
        {showOpenPost && (
          <Link href={postPath(postId)} className={chipBtn}>
            {t("post.viewPost")}
          </Link>
        )}
        {!me && (
          <Link href="/login" className="text-sm font-extrabold underline">
            {t("social.loginToInteract")}
          </Link>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm font-bold text-coral-text">
          {error}
        </p>
      )}

      {commentsOpen && (
        <div className="mt-4 rounded-panel bg-surface/80 p-4 /60">
          {commentsError ? (
            <p role="alert" className="text-sm font-bold text-coral-text">
              {t("social.commentsError")}
            </p>
          ) : comments === null ? (
            <p className="text-sm text-ink-3" role="status">
              …
            </p>
          ) : comments.length === 0 ? (
            <p className="text-sm text-ink-3">
              {t("social.commentEmpty")}{" "}
              {me
                ? t("social.commentPlaceholder")
                : t("social.loginToInteract")}
            </p>
          ) : (
            <ul className="space-y-3">
              {comments.map((comment) => (
                <li key={comment.id} className="text-sm leading-7">
                  <span className="font-extrabold">{comment.authorName}</span>{" "}
                  <time
                    dateTime={comment.created_at}
                    className="text-xs text-ink-3"
                  >
                    {formatDate(locale, comment.created_at)}
                  </time>
                  <p className="whitespace-pre-wrap">{comment.body}</p>
                  <span className="flex items-center gap-3">
                    {me && me !== comment.author_id && (
                      <ReportButton
                        targetType="comment"
                        targetId={comment.id}
                        ownerId={comment.author_id}
                      />
                    )}
                    {me && (me === comment.author_id || isAuthor) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => deleteComment(comment.id)}
                        className="text-sm font-semibold text-ink-3 hover:text-coral-text disabled:opacity-50"
                      >
                        {t("social.commentDelete")}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {me && (
            <div className="mt-4">
              <label className="sr-only" htmlFor={`comment-${postId}`}>
                {t("social.commentPlaceholder")}
              </label>
              <textarea
                id={`comment-${postId}`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t("social.commentPlaceholder")}
                rows={2}
                maxLength={COMMENT_MAX_LENGTH}
                className="w-full rounded-[18px] border border-line px-4 py-3 text-sm "
              />
              <button
                type="button"
                disabled={busy || draft.trim().length === 0}
                onClick={submitComment}
                className="mt-2 inline-flex min-h-11 items-center rounded-full bg-ink px-5 py-2.5 text-sm font-extrabold text-on-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {busy ? t("social.commentPosting") : t("social.commentSubmit")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { MAX_POST_LENGTH, validatePostBody } from "@/lib/posts";
import { removePostMediaObjects } from "@/lib/postMedia";

// Edit/delete controls for a post's author. Rendering is gated on the
// signed-in user being the author, and RLS enforces the same rule
// server-side: UPDATE is granted on body only, DELETE only on own rows
// (see 20261219212000_posts_owner_edit.sql). Until that migration is
// applied on Test, saving an edit fails honestly with an error message
// instead of pretending to succeed.
export default function PostOwnerControls({
  postId,
  authorId,
  body,
  onEdited,
  onDeleted,
}: {
  postId: string;
  authorId: string;
  body: string;
  onEdited?: (nextBody: string) => void;
  onDeleted?: () => void;
}) {
  const { t } = useLanguage();
  const [isAuthor, setIsAuthor] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(body);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setIsAuthor(data.user?.id === authorId);
    });
    return () => {
      active = false;
    };
  }, [authorId]);

  if (!isAuthor) return null;

  async function saveEdit() {
    const validation = validatePostBody(draft);
    if (!validation.ok) {
      setError(t(validation.error === "empty" ? "post.editEmpty" : "post.editTooLong"));
      return;
    }
    setBusy(true);
    setError(null);
    // Belt and braces: author_id filter mirrors the RLS rule so a
    // stale session can never touch someone else's row from here.
    const { data, error: updateError } = await supabase
      .from("posts")
      .update({ body: validation.value })
      .eq("id", postId)
      .eq("author_id", authorId)
      .select("id,body")
      .maybeSingle();
    setBusy(false);
    if (updateError || !data) {
      setError(t("post.editError"));
      return;
    }
    setEditing(false);
    onEdited?.(data.body);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    // Storage objects first: deleting the post cascades post_media rows
    // but cannot delete files from the private post-media bucket.
    await removePostMediaObjects(supabase, postId);
    const { data, error: deleteError } = await supabase
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("author_id", authorId)
      .select("id")
      .maybeSingle();
    setBusy(false);
    if (deleteError || !data) {
      setConfirmingDelete(false);
      setError(t("post.deleteError"));
      return;
    }
    onDeleted?.();
  }

  const textBtn =
    "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-extrabold text-gray-700 hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 dark:text-gray-200 dark:hover:bg-true-black/40";

  if (editing) {
    return (
      <div className="mt-4 rounded-3xl bg-white/70 p-4 dark:bg-night/60">
        <label htmlFor={`edit-post-${postId}`} className="text-sm font-extrabold">
          {t("post.editLabel")}
        </label>
        <textarea
          id={`edit-post-${postId}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={4}
          maxLength={MAX_POST_LENGTH}
          className="mt-2 w-full rounded-2xl border border-gray-200 px-4 py-3 leading-7 dark:border-gray-700 dark:bg-night"
        />
        <p className="mt-1 text-end text-xs font-semibold text-gray-500">
          {draft.trim().length}/{MAX_POST_LENGTH}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm font-bold text-coral">
            {error}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={saveEdit}
            className="inline-flex min-h-11 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-soft-white dark:text-true-black"
          >
            {busy ? t("post.saving") : t("post.saveEdit")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(body);
              setError(null);
              setEditing(false);
            }}
            className={textBtn}
          >
            {t("post.cancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div aria-label={t("post.ownerActions")} className="mt-3">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setDraft(body);
            setError(null);
            setEditing(true);
          }}
          className={textBtn}
        >
          {t("post.edit")}
        </button>
        {confirmingDelete ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-extrabold text-coral hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 dark:hover:bg-true-black/40"
            >
              {busy ? t("post.deleting") : t("post.confirmDelete")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmingDelete(false)}
              className={textBtn}
            >
              {t("post.cancel")}
            </button>
            <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">
              {t("post.deleteHint")}
            </span>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
            className={`${textBtn} hover:text-coral`}
          >
            {t("post.delete")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-bold text-coral">
          {error}
        </p>
      )}
    </div>
  );
}

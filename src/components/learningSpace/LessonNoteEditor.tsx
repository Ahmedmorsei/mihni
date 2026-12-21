"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  LESSON_NOTE_SELECT,
  isMissingTableError,
  validateNote,
  type LessonNoteRow,
} from "@/lib/learningSpace";

/**
 * The learner's ONE private note on a lesson (unique user_id+lesson_id
 * in the schema; RLS returns only the owner's row). The parent batch-
 * loads every note for the series in a single query and passes the row
 * down; this editor only writes: insert when none exists, update the
 * body when one does, delete on request. Remount it with a key that
 * includes the note id so the textarea always starts from the saved
 * body. When the learning-space migration is missing the editor says
 * so honestly instead of offering a form that cannot save.
 */
export default function LessonNoteEditor({
  lessonId,
  userId,
  note,
  unavailable = false,
  loadError = false,
  onChange,
  onUnavailable,
}: {
  lessonId: string;
  userId: string;
  note: LessonNoteRow | null;
  unavailable?: boolean;
  loadError?: boolean;
  onChange?: (note: LessonNoteRow | null) => void;
  onUnavailable?: () => void;
}) {
  const { t } = useLanguage();
  const [body, setBody] = useState(note?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [locallyUnavailable, setLocallyUnavailable] = useState(false);
  const isUnavailable = unavailable || locallyUnavailable;

  if (isUnavailable || loadError) {
    return (
      <section
        aria-label={t("learningSpace.noteTitle")}
        className="mt-5 rounded-[14px] bg-canvas p-4"
      >
        <p className="text-sm font-extrabold text-ink">
          {t("learningSpace.noteTitle")}
        </p>
        <p
          role="status"
          className="mt-1 text-sm font-semibold leading-6 text-ink-2"
        >
          {isUnavailable
            ? t("learningSpace.noteUnavailable")
            : t("learningSpace.noteError")}
        </p>
      </section>
    );
  }

  const trimmed = body.trim();
  const dirty = trimmed !== (note?.body ?? "");
  const valid = validateNote(body).ok;
  const inputId = `lesson-note-${lessonId}`;

  const fail = (code?: string) => {
    console.error("lesson note write failed", code);
    setFailed(true);
  };

  const save = async () => {
    const checked = validateNote(body);
    if (!checked.ok || busy) return;
    setBusy(true);
    setFailed(false);
    let result = note
      ? await supabase
          .from("lesson_notes")
          .update({ body: checked.value })
          .eq("id", note.id)
          .eq("user_id", userId)
          .select(LESSON_NOTE_SELECT)
          .single()
      : await supabase
          .from("lesson_notes")
          .insert({ user_id: userId, lesson_id: lessonId, body: checked.value })
          .select(LESSON_NOTE_SELECT)
          .single();
    // A note appeared meanwhile (another tab/device): one note per
    // lesson still holds -- edit that row instead of erroring.
    if (!note && result.error?.code === "23505") {
      const existing = await supabase
        .from("lesson_notes")
        .select(LESSON_NOTE_SELECT)
        .eq("user_id", userId)
        .eq("lesson_id", lessonId)
        .maybeSingle();
      if (existing.data) {
        result = await supabase
          .from("lesson_notes")
          .update({ body: checked.value })
          .eq("id", (existing.data as LessonNoteRow).id)
          .eq("user_id", userId)
          .select(LESSON_NOTE_SELECT)
          .single();
      }
    }
    setBusy(false);
    if (result.error || !result.data) {
      if (isMissingTableError(result.error)) {
        setLocallyUnavailable(true);
        onUnavailable?.();
        return;
      }
      fail(result.error?.code);
      return;
    }
    onChange?.(result.data as LessonNoteRow);
  };

  const remove = async () => {
    if (!note || busy) return;
    if (!window.confirm(t("learningSpace.noteDelete"))) return;
    setBusy(true);
    setFailed(false);
    const { error } = await supabase
      .from("lesson_notes")
      .delete()
      .eq("id", note.id)
      .eq("user_id", userId);
    setBusy(false);
    if (error) {
      if (isMissingTableError(error)) {
        setLocallyUnavailable(true);
        onUnavailable?.();
        return;
      }
      fail(error.code);
      return;
    }
    onChange?.(null);
  };

  return (
    <section
      aria-label={t("learningSpace.noteTitle")}
      className="mt-5 rounded-[14px] bg-canvas p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="text-sm font-extrabold text-ink">
          {t("learningSpace.noteTitle")}
        </label>
        <span className="mihni-chip bg-surface text-ink-2">
          {t("learningSpace.notePrivate")}
        </span>
      </div>
      <textarea
        id={inputId}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={t("learningSpace.notePlaceholder")}
        rows={3}
        dir="auto"
        className="mt-3 w-full rounded-[11px] bg-surface px-4 py-3 text-base leading-7 text-ink ring-1 ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !valid || !dirty}
          aria-busy={busy}
          onClick={() => void save()}
          className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-extrabold text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? t("learn.saving") : t("learningSpace.noteSave")}
        </button>
        {note && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="inline-flex min-h-11 items-center rounded-full bg-surface px-5 text-sm font-extrabold text-coral-text ring-1 ring-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("learningSpace.noteDelete")}
          </button>
        )}
        <span
          dir="ltr"
          className={`ms-auto text-xs font-bold ${
            trimmed.length > 2000 ? "text-coral-text" : "text-ink-3"
          }`}
        >
          {trimmed.length}/2000
        </span>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-sm font-bold text-coral-text">
          {t("learningSpace.noteError")}
        </p>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  validateLessonInput,
  type EditableStatus,
  type LessonInput,
  type LessonRow,
} from "@/lib/learning";
import { inputClasses, primaryButtonClasses, secondaryButtonClasses } from "./formStyles";

/**
 * Create/edit form for one lessons row (live columns only). media_url
 * accepts a YouTube/Vimeo public link and is stored canonicalised by
 * validateLessonInput; anything else (files, iframes, other providers)
 * is rejected before it reaches the database, where RLS re-checks it.
 */
export default function LessonForm({
  initial,
  sortOrder,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: LessonRow | null;
  sortOrder: number;
  busy: boolean;
  onSubmit: (input: LessonInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [mediaUrl, setMediaUrl] = useState(initial?.media_url ?? "");
  const [status, setStatus] = useState<EditableStatus>(
    initial?.status === "published" ? "published" : "draft"
  );
  const [error, setError] = useState<string | null>(null);

  async function submit(nextStatus: EditableStatus) {
    const validation = validateLessonInput({
      title,
      summary,
      body,
      mediaUrl,
      sortOrder,
      status: nextStatus,
    });
    if (!validation.ok) {
      setError(t("learn.invalidLesson"));
      return;
    }
    setError(null);
    setStatus(nextStatus);
    await onSubmit(validation.value);
    if (!initial) {
      setTitle("");
      setSummary("");
      setBody("");
      setMediaUrl("");
      setStatus("draft");
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit(status);
      }}
      className="grid gap-4"
    >
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.lessonTitleLabel")}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={180}
          required
          className={inputClasses}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.lessonSummaryLabel")}
        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={2}
          maxLength={600}
          className={inputClasses}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.mediaUrlLabel")}
        <input
          value={mediaUrl}
          onChange={(e) => setMediaUrl(e.target.value)}
          inputMode="url"
          dir="ltr"
          placeholder="https://www.youtube.com/watch?v=…"
          aria-describedby="lesson-media-hint"
          className={inputClasses}
        />
        <span id="lesson-media-hint" className="text-xs font-semibold leading-5 text-gray-600 dark:text-gray-300">
          {t("learn.mediaUrlHint")}
        </span>
      </label>
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.lessonBodyLabel")}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={5}
          maxLength={11000}
          className={inputClasses}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-bold sm:max-w-xs">
        {t("learn.statusLabel")}
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as EditableStatus)}
          className={inputClasses}
        >
          <option value="draft">{t("learn.statusDraft")}</option>
          <option value="published">{t("learn.statusPublished")}</option>
        </select>
      </label>
      {error && (
        <p role="alert" className="rounded-2xl bg-pastel-pink px-4 py-3 text-sm font-bold text-black">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClasses}>
          {busy ? t("learn.saving") : initial ? t("learn.saveChanges") : t("learn.addLesson")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit("draft")}
          className={secondaryButtonClasses}
        >
          {t("learn.saveDraft")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit("published")}
          className={secondaryButtonClasses}
        >
          {t("learn.publishLesson")}
        </button>
        {onCancel && (
          <button type="button" disabled={busy} onClick={onCancel} className={secondaryButtonClasses}>
            {t("learn.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

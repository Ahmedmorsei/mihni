"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  COVER_URL_MAX,
  SERIES_CATEGORY_MAX,
  SERIES_DESCRIPTION_MAX,
  SERIES_TITLE_MAX,
  validateSeriesInput,
  type EditableStatus,
  type SeriesInput,
  type SeriesRow,
} from "@/lib/learning";
import { inputClasses, primaryButtonClasses, secondaryButtonClasses } from "./formStyles";

/**
 * Create/edit form for one content_series row (live columns only:
 * title/description/cover_url/category/status). lessons_count and
 * author_id are never form fields -- the count is database-maintained
 * and the author is the signed-in user, enforced again by RLS.
 */
export default function SeriesForm({
  initial,
  busy,
  onSubmit,
}: {
  initial?: SeriesRow | null;
  busy: boolean;
  onSubmit: (input: SeriesInput) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [coverUrl, setCoverUrl] = useState(initial?.cover_url ?? "");
  const [status, setStatus] = useState<EditableStatus>(
    initial?.status === "published" ? "published" : "draft"
  );
  const [error, setError] = useState<string | null>(null);

  async function submit(nextStatus: EditableStatus) {
    const validation = validateSeriesInput({
      title,
      description,
      category,
      coverUrl,
      status: nextStatus,
    });
    if (!validation.ok) {
      setError(t("learn.invalidSeries"));
      return;
    }
    setError(null);
    setStatus(nextStatus);
    await onSubmit(validation.value);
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
        {t("learn.seriesTitleLabel")}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={SERIES_TITLE_MAX}
          required
          className={inputClasses}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.seriesDescriptionLabel")}
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={SERIES_DESCRIPTION_MAX}
          className={inputClasses}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-bold">
          {t("learn.categoryLabel")}
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            maxLength={SERIES_CATEGORY_MAX}
            placeholder={t("learn.categoryPlaceholder")}
            className={inputClasses}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-bold">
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
      </div>
      <label className="grid gap-1.5 text-sm font-bold">
        {t("learn.coverUrlLabel")}
        <input
          value={coverUrl}
          onChange={(e) => setCoverUrl(e.target.value)}
          maxLength={COVER_URL_MAX}
          inputMode="url"
          dir="ltr"
          placeholder="https://…"
          className={inputClasses}
        />
      </label>
      {error && (
        <p role="alert" className="rounded-[18px] bg-surface px-4 py-3 text-sm font-bold text-ink">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClasses}>
          {busy ? t("learn.saving") : initial ? t("learn.saveChanges") : t("learn.createSeries")}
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
          {t("learn.publishSeries")}
        </button>
      </div>
    </form>
  );
}

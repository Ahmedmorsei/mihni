// Learning series/lessons domain logic (Phase 1B/1C).
//
// Pure functions only: input validation mirroring the database checks,
// visibility rules mirroring RLS (for honest UI states -- RLS remains the
// enforcement layer), and progress maths from real rows only. Nothing here
// invents counters: percentages are null when there is nothing real to
// divide by, and completion is a viewing state, never a skill claim.

import { parseEmbedUrl, type EmbedProvider } from "./embeds";

export type ContentStatus = "draft" | "published" | "removed";
export type RightsBasis = "own" | "licensed" | "official_embed";
export const RIGHTS_BASES: RightsBasis[] = ["own", "licensed", "official_embed"];

export type SeriesRow = {
  id: string;
  author_id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  category: string;
  status: ContentStatus;
  lessons_count: number;
  created_at: string;
  updated_at: string;
};

export type LessonRow = {
  id: string;
  series_id: string;
  author_id: string;
  post_id: string | null;
  title: string;
  summary: string | null;
  body: string | null;
  media_url: string | null;
  sort_order: number;
  status: ContentStatus;
  created_at: string;
  updated_at: string;
};

export type LessonProgressRow = {
  user_id: string;
  lesson_id: string;
  status: string;
  progress_percent: number;
  last_position_seconds: number | null;
  started_at: string;
  completed_at: string | null;
};

// ------------------------------------------------------------- validation
export const SERIES_TITLE_MAX = 120;
export const SERIES_DESCRIPTION_MAX = 1000;
export const LESSON_TITLE_MAX = 160;
export const LESSON_SUMMARY_MAX = 500;
export const ATTRIBUTION_MAX = 200;
export const LESSON_POSITION_MAX = 500;

export type SeriesInput = {
  title: string;
  description: string | null;
  language: "ar" | "en";
  status: "draft" | "published";
};

export type Validation<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function validateSeriesInput(input: {
  title: string;
  description?: string | null;
  language?: string;
  status?: string;
}): Validation<SeriesInput> {
  const title = input.title.trim();
  if (title.length < 1 || title.length > SERIES_TITLE_MAX) {
    return { ok: false, error: "title" };
  }
  const description = input.description?.trim() ? input.description.trim() : null;
  if (description && description.length > SERIES_DESCRIPTION_MAX) {
    return { ok: false, error: "description" };
  }
  const language = input.language ?? "ar";
  if (language !== "ar" && language !== "en") {
    return { ok: false, error: "language" };
  }
  const status = input.status ?? "draft";
  // Clients can never set 'removed'; that is a moderation state.
  if (status !== "draft" && status !== "published") {
    return { ok: false, error: "status" };
  }
  return { ok: true, value: { title, description, language, status } };
}

export type LessonInput = {
  position: number;
  title: string;
  summary: string | null;
  provider: EmbedProvider;
  externalId: string;
  sourceUrl: string;
  attributionText: string;
  rightsBasis: RightsBasis;
  durationSeconds: number | null;
  status: "draft" | "published";
};

export function validateLessonInput(input: {
  position: number;
  title: string;
  summary?: string | null;
  sourceUrl: string;
  attributionText: string;
  rightsBasis: string;
  durationSeconds?: number | null;
  status?: string;
}): Validation<LessonInput> {
  if (
    !Number.isInteger(input.position) ||
    input.position < 1 ||
    input.position > LESSON_POSITION_MAX
  ) {
    return { ok: false, error: "position" };
  }
  const title = input.title.trim();
  if (title.length < 1 || title.length > LESSON_TITLE_MAX) {
    return { ok: false, error: "title" };
  }
  const summary = input.summary?.trim() ? input.summary.trim() : null;
  if (summary && summary.length > LESSON_SUMMARY_MAX) {
    return { ok: false, error: "summary" };
  }
  // Attribution is mandatory for every lesson, including the publisher's
  // own work, so the source creator is always named next to the embed.
  const attributionText = input.attributionText.trim();
  if (attributionText.length < 1 || attributionText.length > ATTRIBUTION_MAX) {
    return { ok: false, error: "attribution" };
  }
  if (!RIGHTS_BASES.includes(input.rightsBasis as RightsBasis)) {
    return { ok: false, error: "rights_basis" };
  }
  const embed = parseEmbedUrl(input.sourceUrl);
  if (!embed.ok) return { ok: false, error: `embed_${embed.error}` };

  const durationSeconds = input.durationSeconds ?? null;
  if (
    durationSeconds !== null &&
    (!Number.isInteger(durationSeconds) ||
      durationSeconds < 1 ||
      durationSeconds > 86400)
  ) {
    return { ok: false, error: "duration" };
  }
  const status = input.status ?? "draft";
  if (status !== "draft" && status !== "published") {
    return { ok: false, error: "status" };
  }
  return {
    ok: true,
    value: {
      position: input.position,
      title,
      summary,
      provider: embed.value.provider,
      externalId: embed.value.externalId,
      sourceUrl: embed.value.sourceUrl,
      attributionText,
      rightsBasis: input.rightsBasis as RightsBasis,
      durationSeconds,
      status,
    },
  };
}

// -------------------------------------------------------- post media input
export const POST_MEDIA_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const POST_MEDIA_MAX_BYTES = 5242880; // 5 MiB, matches bucket limit
export const POST_MEDIA_MAX_SLIDES = 10;
export const ALT_TEXT_MAX = 300;

export function validatePostMediaInput(input: {
  altText: string;
  mimeType: string;
  byteSize: number;
  position: number;
  width?: number | null;
  height?: number | null;
}): Validation<{ altText: string }> {
  const altText = input.altText.trim();
  if (altText.length < 1 || altText.length > ALT_TEXT_MAX) {
    return { ok: false, error: "alt_text" };
  }
  // No SVG (script risk) and no GIF/video in this slice.
  if (!(POST_MEDIA_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
    return { ok: false, error: "mime_type" };
  }
  if (
    !Number.isInteger(input.byteSize) ||
    input.byteSize < 1 ||
    input.byteSize > POST_MEDIA_MAX_BYTES
  ) {
    return { ok: false, error: "byte_size" };
  }
  if (
    !Number.isInteger(input.position) ||
    input.position < 0 ||
    input.position >= POST_MEDIA_MAX_SLIDES
  ) {
    return { ok: false, error: "position" };
  }
  for (const dim of [input.width, input.height]) {
    if (dim != null && (!Number.isInteger(dim) || dim < 1 || dim > 8000)) {
      return { ok: false, error: "dimensions" };
    }
  }
  return { ok: true, value: { altText } };
}

// ------------------------------------------------------------- visibility
// Mirrors RLS for UI decisions only. `viewerId` null = anonymous.
// `blockedPair` must come from a real blocks lookup for the signed-in
// viewer; anonymous readers see published content (blocks are per-account).
export function canViewSeries(
  series: Pick<SeriesRow, "author_id" | "status">,
  viewerId: string | null,
  blockedPair: boolean
): boolean {
  if (viewerId && viewerId === series.author_id) return true;
  return series.status === "published" && !blockedPair;
}

export function canViewLesson(
  lesson: Pick<LessonRow, "author_id" | "status">,
  series: Pick<SeriesRow, "status">,
  viewerId: string | null,
  blockedPair: boolean
): boolean {
  if (viewerId && viewerId === lesson.author_id) return true;
  return (
    lesson.status === "published" &&
    series.status === "published" &&
    !blockedPair
  );
}

export function canEditContent(
  row: Pick<SeriesRow, "author_id" | "status">,
  viewerId: string | null
): boolean {
  // Removed content cannot be edited or re-published by its owner.
  return !!viewerId && viewerId === row.author_id && row.status !== "removed";
}

// ---------------------------------------------------------------- ordering
export function sortLessons<T extends Pick<LessonRow, "sort_order">>(
  lessons: T[]
): T[] {
  return [...lessons].sort((a, b) => a.sort_order - b.sort_order);
}

/** First published lesson (in order) the learner has not completed. */
export function nextLesson(
  lessons: LessonRow[],
  progress: LessonProgressRow[]
): LessonRow | null {
  const completed = new Set(
    progress.filter((p) => p.status === "completed").map((p) => p.lesson_id)
  );
  return (
    sortLessons(lessons.filter((l) => l.status === "published")).find(
      (l) => !completed.has(l.id)
    ) ?? null
  );
}

/**
 * Real completion percentage, or null when the series has no published
 * lessons -- the UI must show an empty state, never a fabricated 0%/100%.
 */
export function completionPercent(
  lessons: LessonRow[],
  progress: LessonProgressRow[]
): number | null {
  const published = lessons.filter((l) => l.status === "published");
  if (published.length === 0) return null;
  const publishedIds = new Set(published.map((l) => l.id));
  const done = progress.filter(
    (p) => p.status === "completed" && publishedIds.has(p.lesson_id)
  ).length;
  return Math.round((done / published.length) * 100);
}

/** Clamp a client-reported playback position to the stored range. */
export function clampProgressSeconds(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(86400, Math.floor(value));
}

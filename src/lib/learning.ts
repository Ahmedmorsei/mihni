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

export const SERIES_SELECT =
  "id, author_id, title, description, cover_url, category, status, lessons_count, created_at, updated_at";
export const LESSON_SELECT =
  "id, series_id, author_id, post_id, title, summary, body, media_url, sort_order, status, created_at, updated_at";
export const PROGRESS_SELECT =
  "lesson_id, user_id, status, progress_percent, last_position_seconds, started_at, completed_at";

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
// Live schema (Mihni Test, verified 2026-12-19):
//   content_series: author_id/title/description/cover_url/category/status/
//                   lessons_count (lessons_count is never client-written)
//   lessons:        series_id/author_id/post_id/title/summary/body/
//                   media_url/sort_order/status
//   lesson_progress: lesson_id/user_id/status/progress_percent/
//                    last_position_seconds/started_at/completed_at
// media_url holds a canonical YouTube/Vimeo source URL only; the embed URL
// is rebuilt by src/lib/embeds.ts. started_at/completed_at are stamped by
// the database trigger in 20261219190000, never sent by the client.
export const SERIES_TITLE_MAX = 120;
export const SERIES_DESCRIPTION_MAX = 1000;
export const SERIES_CATEGORY_MAX = 60;
export const COVER_URL_MAX = 500;
export const LESSON_TITLE_MAX = 160;
export const LESSON_SUMMARY_MAX = 500;
export const LESSON_BODY_MAX = 10000;
export const LESSON_SORT_ORDER_MAX = 20000;

export type EditableStatus = "draft" | "published";

/** Translation key for a learning write rejection, by database error code. */
export function learningWriteErrorKey(code?: string | null): string {
  switch (code) {
    case "42501":
      return "learn.savePermissionError";
    case "23502":
    case "23514":
    case "22P02":
      return "learn.saveInvalidError";
    case "23503":
      return "learn.saveProfileError";
    case "54000":
      return "learn.saveRateLimitError";
    case "PGRST204":
    case "42703":
    case "42P01":
      return "learn.saveSchemaError";
    default:
      return "learn.saveError";
  }
}

export type SeriesInput = {
  title: string;
  description: string | null;
  cover_url: string | null;
  category: string;
  status: EditableStatus;
};

export type Validation<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** Trimmed optional text: blank/whitespace-only becomes NULL, never ''. */
function optionalText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Final write payload for content_series, normalised at the send
 * boundary so no caller can ship '' where the database requires NULL
 * (cover_url/description) or a non-blank category: blank category
 * becomes 'general', matching the column default. Mihni Test logs
 * (2026-12-22) showed blank/professional categories failing the live
 * check constraint; the UI must never send '' for these fields.
 */
export function seriesWritePayload(input: SeriesInput): SeriesInput {
  return {
    title: input.title.trim(),
    description: optionalText(input.description),
    cover_url: optionalText(input.cover_url),
    category: optionalText(input.category) ?? "general",
    status: input.status,
  };
}

/**
 * Final write payload for lessons, normalised the same way: blank
 * summary/body/media_url become NULL instead of ''.
 */
export function lessonWritePayload(input: LessonInput): LessonInput {
  return {
    title: input.title.trim(),
    summary: optionalText(input.summary),
    body: optionalText(input.body),
    media_url: optionalText(input.media_url),
    sort_order: input.sort_order,
    status: input.status,
  };
}

function editableStatus(status: string | undefined): EditableStatus | null {
  const value = status ?? "draft";
  // Clients can never set 'removed'; that is a moderation state.
  return value === "draft" || value === "published" ? value : null;
}

export function validateSeriesInput(input: {
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  category?: string | null;
  status?: string;
}): Validation<SeriesInput> {
  const title = input.title.trim();
  if (title.length < 1 || title.length > SERIES_TITLE_MAX) {
    return { ok: false, error: "title" };
  }
  const description = optionalText(input.description);
  if (description && description.length > SERIES_DESCRIPTION_MAX) {
    return { ok: false, error: "description" };
  }
  const category = optionalText(input.category) ?? "general";
  if (category.length > SERIES_CATEGORY_MAX) {
    return { ok: false, error: "category" };
  }
  const coverRaw = optionalText(input.coverUrl);
  let cover_url: string | null = null;
  if (coverRaw) {
    if (coverRaw.length > COVER_URL_MAX) return { ok: false, error: "cover_url" };
    let url: URL;
    try {
      url = new URL(coverRaw);
    } catch {
      return { ok: false, error: "cover_url" };
    }
    if (url.protocol !== "https:" || url.username || url.password) {
      return { ok: false, error: "cover_url" };
    }
    cover_url = url.toString();
  }
  const status = editableStatus(input.status);
  if (!status) return { ok: false, error: "status" };
  return { ok: true, value: { title, description, cover_url, category, status } };
}

export type LessonInput = {
  title: string;
  summary: string | null;
  body: string | null;
  /** Canonical YouTube/Vimeo source URL, or null for a text-only lesson. */
  media_url: string | null;
  sort_order: number;
  status: EditableStatus;
};

export function validateLessonInput(input: {
  title: string;
  summary?: string | null;
  body?: string | null;
  mediaUrl?: string | null;
  sortOrder: number;
  status?: string;
}): Validation<LessonInput> {
  if (
    !Number.isInteger(input.sortOrder) ||
    input.sortOrder < 0 ||
    input.sortOrder > LESSON_SORT_ORDER_MAX
  ) {
    return { ok: false, error: "sort_order" };
  }
  const title = input.title.trim();
  if (title.length < 1 || title.length > LESSON_TITLE_MAX) {
    return { ok: false, error: "title" };
  }
  const summary = optionalText(input.summary);
  if (summary && summary.length > LESSON_SUMMARY_MAX) {
    return { ok: false, error: "summary" };
  }
  const body = optionalText(input.body);
  if (body && body.length > LESSON_BODY_MAX) {
    return { ok: false, error: "body" };
  }
  // Official embeds only: any media URL must parse as a YouTube/Vimeo
  // public video; it is stored in canonical form, never as supplied HTML
  // or an arbitrary iframe/file URL.
  let media_url: string | null = null;
  if (input.mediaUrl?.trim()) {
    const embed = parseEmbedUrl(input.mediaUrl);
    if (!embed.ok) return { ok: false, error: `embed_${embed.error}` };
    media_url = embed.value.sourceUrl;
  }
  if (!media_url && !body) {
    return { ok: false, error: "content" };
  }
  const status = editableStatus(input.status);
  if (!status) return { ok: false, error: "status" };
  return {
    ok: true,
    value: { title, summary, body, media_url, sort_order: input.sortOrder, status },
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

export function clampProgressPercent(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(100, Math.round(value));
}

export type ProgressAction = "start" | "save" | "complete" | "reset";

/**
 * Fields the client may write on lesson_progress. started_at/completed_at
 * are deliberately absent: the database trigger stamps them from the
 * server clock, so a client cannot back-date a completion.
 * Completion is a self-reported viewing state only -- no skill claim.
 */
export type ProgressPatch = {
  status: "started" | "completed";
  progress_percent: number;
  last_position_seconds: number;
};

export function progressPatch(
  action: ProgressAction,
  input: { percent?: number; positionSeconds?: number } = {}
): ProgressPatch {
  const position = clampProgressSeconds(input.positionSeconds ?? 0);
  if (action === "complete") {
    return { status: "completed", progress_percent: 100, last_position_seconds: position };
  }
  if (action === "reset") {
    return { status: "started", progress_percent: 0, last_position_seconds: 0 };
  }
  if (action === "start") {
    return { status: "started", progress_percent: 0, last_position_seconds: 0 };
  }
  const percent = clampProgressPercent(input.percent ?? 0);
  // Saving 100% is a completion; anything below re-opens the lesson.
  return percent >= 100
    ? { status: "completed", progress_percent: 100, last_position_seconds: position }
    : { status: "started", progress_percent: percent, last_position_seconds: position };
}

/**
 * New lesson order after moving one lesson up/down, renumbered 1..n.
 * Returns null when the move is impossible (already first/last/unknown).
 */
export function movedLessonOrder<T extends { id: string }>(
  ordered: T[],
  lessonId: string,
  direction: "up" | "down"
): { id: string; sort_order: number }[] | null {
  const index = ordered.findIndex((l) => l.id === lessonId);
  if (index < 0) return null;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= ordered.length) return null;
  const next = [...ordered];
  [next[index], next[target]] = [next[target], next[index]];
  return next.map((l, i) => ({ id: l.id, sort_order: i + 1 }));
}

/** Next sort_order for an appended lesson (gaps from deletes are fine). */
export function nextSortOrder(lessons: Pick<LessonRow, "sort_order">[]): number {
  return lessons.reduce((max, l) => Math.max(max, l.sort_order), 0) + 1;
}

// ------------------------------------------------- continue learning (home)
// Pure builders for the /learn "continue learning" rail and catalogue
// filtering. Inputs are real rows only (the caller's own lesson_progress,
// published lessons, published series); nothing is invented when a learner
// has no progress -- the rail is simply empty.

/**
 * Semantic card tones, rotating in the prototype's five-hue order:
 * fjord (info), jade (brand), coral, lavender, sand. The UI maps each tone
 * to its soft background + text tokens from globals.css.
 */
export const SERIES_TONES = ["info", "brand", "coral", "lavender", "sand"] as const;
export type SeriesTone = (typeof SERIES_TONES)[number];

export function seriesTone(index: number): SeriesTone {
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  return SERIES_TONES[((safe % SERIES_TONES.length) + SERIES_TONES.length) % SERIES_TONES.length];
}

/**
 * Lesson count to display: the stored lessons_count when it is present
 * (positive), otherwise the count of real lesson rows just loaded.
 */
export function displayLessonCount(
  series: Pick<SeriesRow, "lessons_count">,
  countedLessons: number
): number {
  return series.lessons_count > 0 ? series.lessons_count : Math.max(0, countedLessons);
}

/** Latest real activity timestamp on a progress row (ms), 0 when unknown. */
export function progressActivityAt(
  row: Pick<LessonProgressRow, "started_at" | "completed_at">
): number {
  const times = [row.completed_at, row.started_at]
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter((value) => Number.isFinite(value));
  return times.length > 0 ? Math.max(...times) : 0;
}

/**
 * The learner's real completion percent for one series, or null when they
 * have not started it (no progress row on a published lesson) or it has no
 * published lessons -- the UI shows no badge instead of a fabricated 0%.
 */
export function startedSeriesPercent(
  lessons: LessonRow[],
  progress: LessonProgressRow[]
): number | null {
  const publishedIds = new Set(
    lessons.filter((l) => l.status === "published").map((l) => l.id)
  );
  if (!progress.some((p) => publishedIds.has(p.lesson_id))) return null;
  return completionPercent(lessons, progress);
}

export type ContinueLearningEntry = {
  series: SeriesRow;
  /** Real completion percent (never null: entries require published lessons). */
  percent: number;
  completedCount: number;
  totalLessons: number;
  /** First published lesson not yet completed, or null when all are done. */
  next: LessonRow | null;
  /** Latest completed_at/started_at across the series' progress (ms). */
  lastActivityAt: number;
};

/**
 * "Continue learning" entries from the learner's own progress rows joined
 * to published lessons of published series, most recently active first.
 * Series the learner never started, unpublished series/lessons, and
 * progress on lessons that are no longer published never appear.
 */
export function continueLearningEntries(
  series: SeriesRow[],
  lessons: LessonRow[],
  progress: LessonProgressRow[]
): ContinueLearningEntry[] {
  const lessonsBySeries = new Map<string, LessonRow[]>();
  for (const lesson of lessons) {
    if (lesson.status !== "published") continue;
    const list = lessonsBySeries.get(lesson.series_id) ?? [];
    list.push(lesson);
    lessonsBySeries.set(lesson.series_id, list);
  }
  const entries: ContinueLearningEntry[] = [];
  for (const item of series) {
    if (item.status !== "published") continue;
    const seriesLessons = lessonsBySeries.get(item.id) ?? [];
    if (seriesLessons.length === 0) continue;
    const lessonIds = new Set(seriesLessons.map((l) => l.id));
    const own = progress.filter((p) => lessonIds.has(p.lesson_id));
    if (own.length === 0) continue;
    const percent = completionPercent(seriesLessons, own);
    if (percent === null) continue;
    entries.push({
      series: item,
      percent,
      completedCount: own.filter((p) => p.status === "completed").length,
      totalLessons: seriesLessons.length,
      next: nextLesson(seriesLessons, own),
      lastActivityAt: Math.max(...own.map(progressActivityAt)),
    });
  }
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
}

// ------------------------------------------------------ catalogue filtering
/** Distinct real categories present in the loaded series, sorted for chips. */
export function seriesCategories(
  series: Pick<SeriesRow, "category">[]
): string[] {
  const seen = new Set<string>();
  for (const item of series) {
    const category = item.category?.trim();
    if (category) seen.add(category);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

/**
 * Search normalisation: case-fold, strip Arabic diacritics/tatweel, and
 * fold alef/ya variants so "النجاره" still finds "النجارة"-style titles
 * typed without hamza. Applied to both the query and the haystack.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim();
}

/**
 * Client-side catalogue filter over already-loaded published series:
 * free-text query across title/description/category plus an exact
 * category chip (null/empty = all categories).
 */
export function filterSeries<T extends Pick<SeriesRow, "title" | "description" | "category">>(
  series: T[],
  filter: { query?: string; category?: string | null }
): T[] {
  const query = normalizeSearchText(filter.query ?? "");
  const category = filter.category?.trim() ? filter.category.trim() : null;
  return series.filter((item) => {
    if (category && item.category?.trim() !== category) return false;
    if (!query) return true;
    const haystack = normalizeSearchText(
      [item.title, item.description ?? "", item.category ?? ""].join(" ")
    );
    return query.split(/\s+/).every((word) => haystack.includes(word));
  });
}

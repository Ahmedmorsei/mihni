import { describe, it, expect } from "vitest";
import {
  validateSeriesInput,
  validateLessonInput,
  validatePostMediaInput,
  canViewSeries,
  canViewLesson,
  canEditContent,
  nextLesson,
  completionPercent,
  clampProgressSeconds,
  clampProgressPercent,
  progressPatch,
  movedLessonOrder,
  nextSortOrder,
  type LessonRow,
  type LessonProgressRow,
} from "./learning";

const lesson = (over: Partial<LessonRow>): LessonRow => ({
  id: "l1",
  series_id: "s1",
  author_id: "owner",
  post_id: null,
  title: "Lesson",
  summary: null,
  body: null,
  media_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  sort_order: 1,
  status: "published",
  created_at: "2026-12-19T00:00:00Z",
  updated_at: "2026-12-19T00:00:00Z",
  ...over,
});

const progress = (over: Partial<LessonProgressRow>): LessonProgressRow => ({
  user_id: "learner",
  lesson_id: "l1",
  status: "started",
  progress_percent: 0,
  last_position_seconds: 0,
  started_at: "2026-12-19T00:00:00Z",
  completed_at: null,
  ...over,
});

describe("validateSeriesInput (live schema)", () => {
  it("accepts a minimal Arabic series as draft with default category", () => {
    const r = validateSeriesInput({ title: "  أساسيات النجارة  " });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.title).toBe("أساسيات النجارة");
      expect(r.value.category).toBe("general");
      expect(r.value.cover_url).toBeNull();
      expect(r.value.status).toBe("draft");
      // lessons_count/author_id are never client-written.
      expect(r.value).not.toHaveProperty("lessons_count");
      expect(r.value).not.toHaveProperty("author_id");
    }
  });

  it("keeps category/cover and published status when valid", () => {
    const r = validateSeriesInput({
      title: "نجارة",
      category: "حرف",
      coverUrl: "https://example.com/cover.jpg",
      status: "published",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.category).toBe("حرف");
      expect(r.value.cover_url).toBe("https://example.com/cover.jpg");
      expect(r.value.status).toBe("published");
    }
  });

  it("rejects empty/overlong titles, removed status, and non-https covers", () => {
    expect(validateSeriesInput({ title: " " }).ok).toBe(false);
    expect(validateSeriesInput({ title: "x".repeat(121) }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", status: "removed" }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", coverUrl: "http://example.com/x.jpg" }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", coverUrl: "javascript:alert(1)" }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", category: "x".repeat(61) }).ok).toBe(false);
  });
});

describe("validateLessonInput (live schema)", () => {
  const base = {
    sortOrder: 1,
    title: "Intro",
    mediaUrl: "https://youtu.be/dQw4w9WgXcQ",
  };

  it("canonicalises an official embed into media_url", () => {
    const r = validateLessonInput(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.media_url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      expect(r.value.sort_order).toBe(1);
      expect(r.value.status).toBe("draft");
    }
    const vimeo = validateLessonInput({ ...base, mediaUrl: "https://player.vimeo.com/video/76979871" });
    expect(vimeo.ok && vimeo.value.media_url).toBe("https://vimeo.com/76979871");
  });

  it("accepts a text-only lesson and rejects an empty one", () => {
    const text = validateLessonInput({ sortOrder: 2, title: "نص", body: "شرح الدرس" });
    expect(text.ok).toBe(true);
    if (text.ok) expect(text.value.media_url).toBeNull();
    expect(validateLessonInput({ sortOrder: 2, title: "نص" }).ok).toBe(false);
  });

  it("rejects non-official media, bad sort order, and removed status", () => {
    expect(validateLessonInput({ ...base, mediaUrl: "https://www.tiktok.com/@u/video/1" }).ok).toBe(false);
    expect(validateLessonInput({ ...base, mediaUrl: "https://example.com/video.mp4" }).ok).toBe(false);
    expect(validateLessonInput({ ...base, mediaUrl: "<iframe src=x></iframe>" }).ok).toBe(false);
    expect(validateLessonInput({ ...base, sortOrder: -1 }).ok).toBe(false);
    expect(validateLessonInput({ ...base, sortOrder: 1.5 }).ok).toBe(false);
    expect(validateLessonInput({ ...base, status: "removed" }).ok).toBe(false);
  });
});

describe("validatePostMediaInput", () => {
  const base = {
    altText: "خطوات تركيب المفصلة",
    mimeType: "image/webp",
    byteSize: 1024,
    position: 0,
  };
  it("accepts a valid slide", () => {
    expect(validatePostMediaInput(base).ok).toBe(true);
  });
  it("requires alt text and rejects SVG/GIF/oversize/extra slides", () => {
    expect(validatePostMediaInput({ ...base, altText: "" }).ok).toBe(false);
    expect(validatePostMediaInput({ ...base, mimeType: "image/svg+xml" }).ok).toBe(false);
    expect(validatePostMediaInput({ ...base, mimeType: "image/gif" }).ok).toBe(false);
    expect(validatePostMediaInput({ ...base, byteSize: 5242881 }).ok).toBe(false);
    expect(validatePostMediaInput({ ...base, position: 10 }).ok).toBe(false);
  });
});

describe("visibility mirrors RLS", () => {
  const published = { author_id: "owner", status: "published" as const };
  const draft = { author_id: "owner", status: "draft" as const };
  const removed = { author_id: "owner", status: "removed" as const };

  it("published series: public unless blocked pair; owner always", () => {
    expect(canViewSeries(published, null, false)).toBe(true);
    expect(canViewSeries(published, "other", true)).toBe(false);
    expect(canViewSeries(published, "owner", true)).toBe(true);
  });

  it("draft/removed series are owner-only", () => {
    expect(canViewSeries(draft, "other", false)).toBe(false);
    expect(canViewSeries(draft, null, false)).toBe(false);
    expect(canViewSeries(removed, "other", false)).toBe(false);
    expect(canViewSeries(removed, "owner", false)).toBe(true);
  });

  it("lesson needs both lesson and series published", () => {
    expect(canViewLesson(published, published, null, false)).toBe(true);
    expect(canViewLesson(published, draft, null, false)).toBe(false);
    expect(canViewLesson(draft, published, "other", false)).toBe(false);
    expect(canViewLesson(published, published, "other", true)).toBe(false);
  });

  it("removed content cannot be edited even by its owner", () => {
    expect(canEditContent(published, "owner")).toBe(true);
    expect(canEditContent(removed, "owner")).toBe(false);
    expect(canEditContent(published, "other")).toBe(false);
    expect(canEditContent(published, null)).toBe(false);
  });
});

describe("progress maths uses real rows only", () => {
  const lessons = [
    lesson({ id: "l2", sort_order: 2 }),
    lesson({ id: "l1", sort_order: 1 }),
    lesson({ id: "l3", sort_order: 3, status: "draft" }),
  ];

  it("nextLesson skips completed and draft lessons, in position order", () => {
    expect(nextLesson(lessons, [])?.id).toBe("l1");
    expect(
      nextLesson(lessons, [progress({ lesson_id: "l1", status: "completed" })])?.id
    ).toBe("l2");
    expect(
      nextLesson(lessons, [
        progress({ lesson_id: "l1", status: "completed" }),
        progress({ lesson_id: "l2", status: "completed" }),
      ])
    ).toBeNull();
  });

  it("completionPercent is null with no published lessons (no fake 0%)", () => {
    expect(completionPercent([], [])).toBeNull();
    expect(completionPercent([lesson({ status: "draft" })], [])).toBeNull();
    expect(completionPercent(lessons, [])).toBe(0);
    expect(
      completionPercent(lessons, [progress({ lesson_id: "l1", status: "completed" })])
    ).toBe(50);
    // Progress on a draft lesson does not inflate the percentage.
    expect(
      completionPercent(lessons, [progress({ lesson_id: "l3", status: "completed" })])
    ).toBe(0);
  });

  it("clampProgressSeconds bounds client-reported positions", () => {
    expect(clampProgressSeconds(-5)).toBe(0);
    expect(clampProgressSeconds(12.9)).toBe(12);
    expect(clampProgressSeconds(999999)).toBe(86400);
    expect(clampProgressSeconds(Number.NaN)).toBe(0);
  });
});

describe("progressPatch (private learner progress)", () => {
  it("start/save/complete/reset produce consistent client-writable fields only", () => {
    expect(progressPatch("start")).toEqual({
      status: "started", progress_percent: 0, last_position_seconds: 0,
    });
    expect(progressPatch("save", { percent: 40, positionSeconds: 95 })).toEqual({
      status: "started", progress_percent: 40, last_position_seconds: 95,
    });
    expect(progressPatch("save", { percent: 100, positionSeconds: 300 })).toEqual({
      status: "completed", progress_percent: 100, last_position_seconds: 300,
    });
    expect(progressPatch("complete", { positionSeconds: 300 })).toEqual({
      status: "completed", progress_percent: 100, last_position_seconds: 300,
    });
    expect(progressPatch("reset")).toEqual({
      status: "started", progress_percent: 0, last_position_seconds: 0,
    });
    // Timestamps are trigger-stamped in the database, never client-sent.
    expect(progressPatch("complete")).not.toHaveProperty("completed_at");
    expect(progressPatch("start")).not.toHaveProperty("started_at");
  });

  it("clamps percent and position", () => {
    expect(clampProgressPercent(150)).toBe(100);
    expect(clampProgressPercent(-1)).toBe(0);
    expect(progressPatch("save", { percent: 40, positionSeconds: 999999 }).last_position_seconds).toBe(86400);
  });
});

describe("lesson ordering", () => {
  const ordered = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("moves a lesson and renumbers 1..n", () => {
    expect(movedLessonOrder(ordered, "b", "up")).toEqual([
      { id: "b", sort_order: 1 }, { id: "a", sort_order: 2 }, { id: "c", sort_order: 3 },
    ]);
    expect(movedLessonOrder(ordered, "b", "down")).toEqual([
      { id: "a", sort_order: 1 }, { id: "c", sort_order: 2 }, { id: "b", sort_order: 3 },
    ]);
  });
  it("returns null at the edges or for unknown lessons", () => {
    expect(movedLessonOrder(ordered, "a", "up")).toBeNull();
    expect(movedLessonOrder(ordered, "c", "down")).toBeNull();
    expect(movedLessonOrder(ordered, "x", "up")).toBeNull();
  });
  it("nextSortOrder appends after the current maximum", () => {
    expect(nextSortOrder([])).toBe(1);
    expect(nextSortOrder([lesson({ sort_order: 3 }), lesson({ sort_order: 7 })])).toBe(8);
  });
});

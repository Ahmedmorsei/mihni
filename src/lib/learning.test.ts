import { describe, it, expect } from "vitest";
import {
  learningWriteErrorKey,
  lessonWritePayload,
  seriesWritePayload,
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

  it("normalises blank optional fields: category general, cover/description null", () => {
    // Regression (Mihni Test, 2026-12-22): '' cover/category values
    // violated the live https-or-NULL and category checks (23514).
    const r = validateSeriesInput({
      title: "  Web Development Basics  ",
      description: "   ",
      category: "  ",
      coverUrl: " ",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual({
        title: "Web Development Basics",
        description: null,
        cover_url: null,
        category: "general",
        status: "draft",
      });
    }
  });

  it("accepts free professional categories beyond any fixed list", () => {
    for (const category of ["Web Development", "تطوير الويب", "نجارة", "تسويق"]) {
      const r = validateSeriesInput({ title: "سلسلة", category: ` ${category} ` });
      expect(r.ok && r.value.category).toBe(category);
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

  it("normalises blank optional lesson fields to null, never ''", () => {
    const r = validateLessonInput({
      sortOrder: 1,
      title: "  درس نصي  ",
      summary: "  ",
      body: "  شرح الدرس  ",
      mediaUrl: " ",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.title).toBe("درس نصي");
      expect(r.value.summary).toBeNull();
      expect(r.value.body).toBe("شرح الدرس");
      expect(r.value.media_url).toBeNull();
    }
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

describe("write payload normalisation at the send boundary", () => {
  it("seriesWritePayload never ships '' for category/cover/description", () => {
    expect(
      seriesWritePayload({
        title: "  سلسلة  ",
        description: "",
        cover_url: "  ",
        category: "",
        status: "published",
      })
    ).toEqual({
      title: "سلسلة",
      description: null,
      cover_url: null,
      category: "general",
      status: "published",
    });
    expect(
      seriesWritePayload({
        title: "سلسلة",
        description: " وصف ",
        cover_url: " https://example.com/c.jpg ",
        category: " Web Development ",
        status: "draft",
      })
    ).toEqual({
      title: "سلسلة",
      description: "وصف",
      cover_url: "https://example.com/c.jpg",
      category: "Web Development",
      status: "draft",
    });
  });

  it("lessonWritePayload never ships '' for summary/body/media_url", () => {
    expect(
      lessonWritePayload({
        title: "  درس  ",
        summary: "",
        body: " نص ",
        media_url: " ",
        sort_order: 2,
        status: "draft",
      })
    ).toEqual({
      title: "درس",
      summary: null,
      body: "نص",
      media_url: null,
      sort_order: 2,
      status: "draft",
    });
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

import {
  seriesTone,
  SERIES_TONES,
  displayLessonCount,
  progressActivityAt,
  startedSeriesPercent,
  continueLearningEntries,
  seriesCategories,
  normalizeSearchText,
  filterSeries,
  type SeriesRow,
} from "./learning";

const seriesRow = (over: Partial<SeriesRow>): SeriesRow => ({
  id: "s1",
  author_id: "owner",
  title: "أساسيات النجارة",
  description: "دروس عملية",
  cover_url: null,
  category: "حرف",
  status: "published",
  lessons_count: 0,
  created_at: "2026-12-19T00:00:00Z",
  updated_at: "2026-12-19T00:00:00Z",
  ...over,
});

describe("continue learning rail (real progress only)", () => {
  const s1 = seriesRow({ id: "s1" });
  const s2 = seriesRow({ id: "s2", title: "برمجة" });
  const draft = seriesRow({ id: "s3", status: "draft" });
  const lessons = [
    lesson({ id: "a1", series_id: "s1", sort_order: 1 }),
    lesson({ id: "a2", series_id: "s1", sort_order: 2 }),
    lesson({ id: "b1", series_id: "s2", sort_order: 1 }),
    lesson({ id: "c1", series_id: "s3", sort_order: 1 }),
    lesson({ id: "a3", series_id: "s1", sort_order: 3, status: "draft" }),
  ];

  it("is empty with no progress (no fabricated entries)", () => {
    expect(continueLearningEntries([s1, s2], lessons, [])).toEqual([]);
  });

  it("builds percent/next lesson and sorts by latest activity", () => {
    const entries = continueLearningEntries(
      [s1, s2, draft],
      lessons,
      [
        progress({ lesson_id: "a1", status: "completed", completed_at: "2026-12-20T10:00:00Z" }),
        progress({ lesson_id: "b1", status: "started", started_at: "2026-12-21T09:00:00Z" }),
        // Progress on a draft series / draft lesson never surfaces.
        progress({ lesson_id: "c1", status: "completed", completed_at: "2026-12-21T12:00:00Z" }),
        progress({ lesson_id: "a3", status: "completed", completed_at: "2026-12-21T13:00:00Z" }),
      ]
    );
    expect(entries.map((e) => e.series.id)).toEqual(["s2", "s1"]);
    expect(entries[1].percent).toBe(50);
    expect(entries[1].completedCount).toBe(1);
    expect(entries[1].totalLessons).toBe(2);
    expect(entries[1].next?.id).toBe("a2");
    expect(entries[0].percent).toBe(0);
    expect(entries[0].next?.id).toBe("b1");
  });

  it("fully completed series has no next lesson", () => {
    const entries = continueLearningEntries([s1], lessons, [
      progress({ lesson_id: "a1", status: "completed" }),
      progress({ lesson_id: "a2", status: "completed" }),
    ]);
    expect(entries[0].percent).toBe(100);
    expect(entries[0].next).toBeNull();
  });

  it("progressActivityAt takes the latest real timestamp", () => {
    expect(
      progressActivityAt({ started_at: "2026-12-20T00:00:00Z", completed_at: "2026-12-21T00:00:00Z" })
    ).toBe(Date.parse("2026-12-21T00:00:00Z"));
    expect(progressActivityAt({ started_at: "not-a-date", completed_at: null })).toBe(0);
  });

  it("startedSeriesPercent is null until the learner actually starts", () => {
    const s1Lessons = lessons.filter((l) => l.series_id === "s1");
    expect(startedSeriesPercent(s1Lessons, [])).toBeNull();
    expect(
      startedSeriesPercent(s1Lessons, [progress({ lesson_id: "a3", status: "completed" })])
    ).toBeNull();
    expect(
      startedSeriesPercent(s1Lessons, [progress({ lesson_id: "a1", status: "completed" })])
    ).toBe(50);
  });
});

describe("catalogue tones, counts, search and category filter", () => {
  it("seriesTone rotates the five prototype hues", () => {
    expect([0, 1, 2, 3, 4, 5].map(seriesTone)).toEqual([...SERIES_TONES, "info"]);
    expect(seriesTone(-1)).toBe("sand");
  });

  it("displayLessonCount prefers stored lessons_count, else the real count", () => {
    expect(displayLessonCount({ lessons_count: 7 }, 3)).toBe(7);
    expect(displayLessonCount({ lessons_count: 0 }, 3)).toBe(3);
    expect(displayLessonCount({ lessons_count: 0 }, 0)).toBe(0);
  });

  it("seriesCategories derives distinct real categories only", () => {
    expect(
      seriesCategories([
        { category: "حرف" },
        { category: " برمجة " },
        { category: "حرف" },
        { category: "" },
        { category: "   " },
      ])
    ).toEqual(["برمجة", "حرف"].sort((a, b) => a.localeCompare(b)));
  });

  it("filterSeries matches query words and exact category", () => {
    const rows = [
      seriesRow({ id: "1", title: "أساسيات النِّجارة", category: "حرف" }),
      seriesRow({ id: "2", title: "React Basics", description: "Frontend", category: "برمجة" }),
      seriesRow({ id: "3", title: "طبخ شرقي", category: "طبخ" }),
    ];
    expect(filterSeries(rows, {}).map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(filterSeries(rows, { query: "النجارة" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterSeries(rows, { query: "react frontend" }).map((r) => r.id)).toEqual(["2"]);
    expect(filterSeries(rows, { category: "حرف" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterSeries(rows, { query: "react", category: "حرف" })).toEqual([]);
    expect(normalizeSearchText("الإتقان")).toBe("الاتقان");
  });
});


describe("learningWriteErrorKey", () => {
  it("distinguishes permission, invalid, profile, rate-limit, and schema failures", () => {
    expect(learningWriteErrorKey("42501")).toBe("learn.savePermissionError");
    expect(learningWriteErrorKey("23502")).toBe("learn.saveInvalidError");
    expect(learningWriteErrorKey("23514")).toBe("learn.saveInvalidError");
    expect(learningWriteErrorKey("23503")).toBe("learn.saveProfileError");
    expect(learningWriteErrorKey("54000")).toBe("learn.saveRateLimitError");
    expect(learningWriteErrorKey("PGRST204")).toBe("learn.saveSchemaError");
    expect(learningWriteErrorKey("XX000")).toBe("learn.saveError");
    expect(learningWriteErrorKey(null)).toBe("learn.saveError");
  });
});

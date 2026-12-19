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
  type LessonRow,
  type LessonProgressRow,
} from "./learning";

const lesson = (over: Partial<LessonRow>): LessonRow => ({
  id: "l1",
  series_id: "s1",
  owner_id: "owner",
  position: 1,
  title: "Lesson",
  summary: null,
  provider: "youtube",
  external_id: "dQw4w9WgXcQ",
  source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  attribution_text: "Creator",
  rights_basis: "official_embed",
  duration_seconds: null,
  status: "published",
  created_at: "2026-12-19T00:00:00Z",
  updated_at: "2026-12-19T00:00:00Z",
  ...over,
});

const progress = (over: Partial<LessonProgressRow>): LessonProgressRow => ({
  user_id: "learner",
  lesson_id: "l1",
  position_seconds: 0,
  completed: false,
  completed_at: null,
  updated_at: "2026-12-19T00:00:00Z",
  ...over,
});

describe("validateSeriesInput", () => {
  it("accepts a minimal Arabic series as draft by default", () => {
    const r = validateSeriesInput({ title: "  أساسيات النجارة  " });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.title).toBe("أساسيات النجارة");
      expect(r.value.language).toBe("ar");
      expect(r.value.status).toBe("draft");
    }
  });

  it("rejects empty/overlong titles and client-set removed status", () => {
    expect(validateSeriesInput({ title: " " }).ok).toBe(false);
    expect(validateSeriesInput({ title: "x".repeat(121) }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", status: "removed" }).ok).toBe(false);
    expect(validateSeriesInput({ title: "ok", language: "fr" }).ok).toBe(false);
  });
});

describe("validateLessonInput", () => {
  const base = {
    position: 1,
    title: "Intro",
    sourceUrl: "https://youtu.be/dQw4w9WgXcQ",
    attributionText: "Channel name",
    rightsBasis: "official_embed",
  };

  it("normalises the embed and keeps attribution + rights basis", () => {
    const r = validateLessonInput(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.provider).toBe("youtube");
      expect(r.value.sourceUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    }
  });

  it("requires attribution and a known rights basis", () => {
    expect(validateLessonInput({ ...base, attributionText: " " }).ok).toBe(false);
    expect(validateLessonInput({ ...base, rightsBasis: "found_it_online" }).ok).toBe(false);
  });

  it("rejects unsupported embeds, bad positions, and removed status", () => {
    expect(
      validateLessonInput({ ...base, sourceUrl: "https://www.tiktok.com/@u/video/1" }).ok
    ).toBe(false);
    expect(validateLessonInput({ ...base, position: 0 }).ok).toBe(false);
    expect(validateLessonInput({ ...base, position: 1.5 }).ok).toBe(false);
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
  const published = { owner_id: "owner", status: "published" as const };
  const draft = { owner_id: "owner", status: "draft" as const };
  const removed = { owner_id: "owner", status: "removed" as const };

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
    lesson({ id: "l2", position: 2 }),
    lesson({ id: "l1", position: 1 }),
    lesson({ id: "l3", position: 3, status: "draft" }),
  ];

  it("nextLesson skips completed and draft lessons, in position order", () => {
    expect(nextLesson(lessons, [])?.id).toBe("l1");
    expect(
      nextLesson(lessons, [progress({ lesson_id: "l1", completed: true })])?.id
    ).toBe("l2");
    expect(
      nextLesson(lessons, [
        progress({ lesson_id: "l1", completed: true }),
        progress({ lesson_id: "l2", completed: true }),
      ])
    ).toBeNull();
  });

  it("completionPercent is null with no published lessons (no fake 0%)", () => {
    expect(completionPercent([], [])).toBeNull();
    expect(completionPercent([lesson({ status: "draft" })], [])).toBeNull();
    expect(completionPercent(lessons, [])).toBe(0);
    expect(
      completionPercent(lessons, [progress({ lesson_id: "l1", completed: true })])
    ).toBe(50);
    // Progress on a draft lesson does not inflate the percentage.
    expect(
      completionPercent(lessons, [progress({ lesson_id: "l3", completed: true })])
    ).toBe(0);
  });

  it("clampProgressSeconds bounds client-reported positions", () => {
    expect(clampProgressSeconds(-5)).toBe(0);
    expect(clampProgressSeconds(12.9)).toBe(12);
    expect(clampProgressSeconds(999999)).toBe(86400);
    expect(clampProgressSeconds(Number.NaN)).toBe(0);
  });
});

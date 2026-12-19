import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the forward write-alignment migration. These do not
// prove RLS behaviour (that needs the two-account harness on Mihni Test
// after applying it there); they pin the live-schema surface so a rename
// or grant widening cannot slip in silently.
const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261219190000_series_lessons_progress_write.sql"
  ),
  "utf8"
);

describe("20261219190000 series/lessons/progress write alignment", () => {
  it("guards the live author_id schema and fails closed on mismatch", () => {
    expect(sql).toContain("series/lessons write schema mismatch");
    for (const col of [
      "content_series.author_id",
      "content_series.cover_url",
      "content_series.category",
      "content_series.lessons_count",
      "lessons.post_id",
      "lessons.media_url",
      "lessons.sort_order",
      "lesson_progress.progress_percent",
      "lesson_progress.last_position_seconds",
      "lesson_progress.started_at",
      "lesson_progress.completed_at",
    ]) {
      expect(sql).toContain(col);
    }
    expect(sql).not.toContain("owner_id");
    expect(sql).not.toContain("pair_blocked(uuid, uuid)");
    // Live Mihni Test lacks lesson_progress.started_at (guard proved it
    // 2026-12-19): the migration must add it before the guard runs.
    expect(sql).toContain(
      "add column if not exists started_at timestamptz"
    );
    expect(
      sql.indexOf("add column if not exists started_at")
    ).toBeLessThan(sql.indexOf("series/lessons write schema mismatch"));
  });

  it("replaces all policies on the three tables and enables RLS", () => {
    expect(sql).toContain("from pg_policies");
    expect(sql).toContain("alter table public.content_series enable row level security");
    expect(sql).toContain("alter table public.lessons enable row level security");
    expect(sql).toContain("alter table public.lesson_progress enable row level security");
    expect(sql.indexOf("create or replace function public.pair_blocked(other_id uuid)")).toBeLessThan(
      sql.indexOf('create policy "published series are readable')
    );
  });

  it("never grants client writes to lessons_count or progress timestamps", () => {
    expect(sql).not.toMatch(/grant (insert|update) \([^)]*lessons_count/);
    expect(sql).not.toMatch(/grant (insert|update) \([^)]*(started_at|completed_at)/);
    // A lesson cannot be moved/re-attributed: no series_id in update grant.
    const lessonUpdate = sql.match(/grant update \(\s*(post_id[\s\S]*?)\) on public\.lessons/);
    expect(lessonUpdate?.[1]).not.toContain("series_id");
    expect(lessonUpdate?.[1]).not.toContain("author_id");
  });

  it("clients cannot set removed; publishing needs a published profile", () => {
    expect(sql).toContain("status in ('draft', 'published')");
    expect(sql).toContain("status <> 'removed'");
    expect(sql).toContain("p.username is not null");
    expect(sql).not.toMatch(/status in \([^)]*'removed'/);
  });

  it("media_url is official YouTube/Vimeo embed only", () => {
    expect(sql).toContain("youtube");
    expect(sql).toContain("vimeo");
    expect(sql).not.toContain("instagram");
    expect(sql).not.toContain("tiktok");
  });

  it("progress is private to the learner and trigger-stamped", () => {
    expect(sql).toContain('create policy "learners read only their own progress"');
    // Legacy permissive SELECT policies without pair_blocked must go.
    expect(sql).toContain('drop policy if exists "content_series_select_published_or_own"');
    expect(sql).toContain('drop policy if exists "lessons_select_published_or_own"');
    expect(sql).toContain("user_id = (select auth.uid())");
    expect(sql).not.toMatch(/on public\.lesson_progress to anon/);
    expect(sql).toContain("create trigger lesson_progress_stamp");
    expect(sql).toContain("new.started_at := pg_catalog.now()");
    expect(sql).toContain("new.completed_at := pg_catalog.now()");
    expect(sql).toContain("notify pgrst, 'reload schema';");
  });
});

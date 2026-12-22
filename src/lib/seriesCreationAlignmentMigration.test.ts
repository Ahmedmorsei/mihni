import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261222010000_series_creation_schema_alignment.sql"
  ),
  "utf8"
);

describe("20261222010000 series creation schema alignment", () => {
  it("pins server-owned defaults so valid inserts cannot depend on manual DDL", () => {
    expect(sql).toContain("alter column lessons_count set default 0");
    expect(sql).toContain("alter column category set default 'general'");
    expect(sql).toContain("alter column status set default 'draft'");
    expect(sql).toContain("alter column id set default gen_random_uuid()");
    expect(sql).toContain("alter column created_at set default pg_catalog.now()");
    expect(sql).toContain("alter column lessons_count set not null");
  });

  it("backfills and maintains lessons_count from real lesson rows", () => {
    expect(sql).toContain("set lessons_count = (");
    expect(sql).toContain("create or replace function public.maintain_series_lessons_count()");
    expect(sql).toContain("after insert or delete or update of series_id on public.lessons");
    expect(sql).not.toMatch(/grant (insert|update) \([^)]*lessons_count/);
  });

  it("re-applies exact grants and block-aware policies without widening access", () => {
    expect(sql).toContain(
      "grant insert (author_id, title, description, cover_url, category, status)"
    );
    expect(sql).toContain('create policy "published profiles can create series"');
    expect(sql).toContain("author_id = (select auth.uid())");
    expect(sql).toContain("p.username is not null");
    expect(sql).toContain("not public.pair_blocked(author_id)");
    const policies = sql.slice(sql.indexOf('create policy "published series'));
    expect(policies).not.toMatch(/status in \([^)]*'removed'/);
    expect(sql).toContain("notify pgrst, 'reload schema';");
  });

  it("pins client-matching field limits as database checks", () => {
    expect(sql).toContain("content_series_title_length_check");
    expect(sql).toContain("char_length(btrim(title)) between 1 and 120");
    expect(sql).toContain("char_length(btrim(category)) between 1 and 60");
    expect(sql).toContain("content_series_lessons_count_check");
    expect(sql).toContain("lessons_media_url_check");
  });
});

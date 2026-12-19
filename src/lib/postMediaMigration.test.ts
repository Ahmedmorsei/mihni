import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the post-media alignment migration. These pin the
// security shape; real RLS/storage behavior still needs the two-account
// harness against Mihni Test after applying it there.
const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261219191000_post_media_alt_text_alignment.sql"
  ),
  "utf8"
);

describe("post media alt_text alignment migration", () => {
  it("targets the live sort_order shape and adds alt_text safely", () => {
    expect(sql).toContain("add column if not exists alt_text text");
    expect(sql).toContain("post_media_alt_text_required_1919");
    expect(sql).toContain("not valid");
    expect(sql).toContain("sort_order between 0 and 9");
    // The repo-only draft name must not leak into grants/policies.
    expect(sql).not.toMatch(/grant[^;]*\bposition\b/);
    expect(sql).toContain("duplicate storage_path or (post_id, sort_order)");
    expect(sql).toContain("unfillable NOT NULL columns");
  });

  it("keeps the bucket private with the 5 MiB image-only limits", () => {
    expect(sql).toContain("'post-media', 'post-media', false, 5242880");
    expect(sql).toContain("array['image/jpeg', 'image/png', 'image/webp']");
    expect(sql).toContain("set public = false");
  });

  it("grants least-privilege columns and never duration_seconds writes", () => {
    expect(sql).toContain("revoke all on public.post_media from public, anon, authenticated");
    expect(sql).toContain("grant update (alt_text, sort_order)");
    expect(sql).not.toMatch(/grant (insert|update) \([^)]*duration_seconds/);
    expect(sql).toContain("alter column duration_seconds drop not null");
    // Live Mihni Test lacks duration_seconds (guard proved it
    // 2026-12-19): the migration must add it before the guard runs.
    expect(sql).toContain(
      "add column if not exists duration_seconds integer"
    );
    expect(
      sql.indexOf("add column if not exists duration_seconds")
    ).toBeLessThan(sql.indexOf("live columns missing"));
  });

  it("enforces owner, published author, and blocked-pair rules in RLS + storage", () => {
    expect(sql).toContain("create or replace function public.pair_blocked(other_id uuid)");
    expect(sql).not.toContain("pair_blocked(uuid, uuid)");
    expect(sql).toContain("not public.pair_blocked(owner_id)");
    expect(sql).toContain("not public.pair_blocked(m.owner_id)");
    expect(sql).toContain("author.username is not null");
    expect(sql).toContain("(select auth.uid())::text || '/' || post_id::text || '/%'");
    expect(sql).toContain('create policy "owners can upload post media"');
    expect(sql).toContain('create policy "linked post media is readable"');
    expect(sql).toContain('create policy "owners can delete post media objects"');
    // Immutable objects: no storage update policy is created.
    expect(sql).not.toMatch(/on storage\.objects for update/);
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(sql).toContain("foreign key (post_id) references public.posts (id) on delete cascade");
    expect(sql).toContain("foreign key (owner_id) references public.profiles (id) on delete cascade");
    expect(sql).toContain("orphan rows reference missing post/owner");
  });
});

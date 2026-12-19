import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the post owner-edit migration. These pin the
// security surface; real RLS behavior must still be verified on Mihni
// Test with two accounts before any Production consideration.
const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261219212000_posts_owner_edit.sql"
  ),
  "utf8"
);

describe("posts owner-edit migration", () => {
  it("grants UPDATE on body only, never ownership/history columns", () => {
    expect(sql).toContain("grant update (body) on public.posts to authenticated;");
    expect(sql).not.toMatch(/grant update \([^)]*(author_id|created_at|id)/);
    expect(sql).not.toMatch(/grant update on public\.posts/);
  });

  it("restricts the update policy to the author in USING and WITH CHECK", () => {
    expect(sql).toContain('create policy "authors can edit their posts"');
    expect(sql).toContain("for update");
    expect(sql).toContain("using (auth.uid() = author_id)");
    expect(sql).toContain("with check (auth.uid() = author_id)");
    expect(sql).not.toMatch(/to anon[^;]*for update|for update[^;]*to anon/);
  });

  it("maintains updated_at server-side and backfills unedited rows", () => {
    expect(sql).toContain("add column if not exists updated_at");
    expect(sql).toContain("set updated_at = created_at");
    expect(sql).toContain("execute function public.set_profile_updated_at()");
    expect(sql).toContain("grant select (updated_at) on public.posts to anon, authenticated;");
    // Clients must not be able to set updated_at themselves.
    expect(sql).not.toMatch(/grant update \([^)]*updated_at/);
  });
});

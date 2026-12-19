import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the cover/follow-list migration. These pin the
// security surface; they do not prove RLS behavior, which needs the
// two-account harness on Mihni Test after the migration is applied.

const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261219210000_profile_cover_follow_lists.sql",
  ),
  "utf8",
);

describe("profile cover + follow lists migration", () => {
  it("cover is additive, https-only, and column-granted", () => {
    expect(sql).toContain("add column if not exists cover_url text");
    expect(sql).toContain("cover_url ~ '^https://'");
    expect(sql).toContain("grant select (cover_url) on public.profiles to anon, authenticated");
    expect(sql).toContain("grant update (cover_url) on public.profiles to authenticated");
    // No new bucket/storage surface: the avatars bucket is reused.
    expect(sql).not.toContain("insert into storage.buckets");
    expect(sql).not.toContain("on storage.objects");
  });

  it("follow list is definer, search_path-locked, published-only, block-aware", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("other.username is not null");
    expect(sql).toContain("not public.pair_blocked(other.id)");
    expect(sql).toContain("least(greatest(coalesce(p_limit, 30), 1), 50)");
    expect(sql).toContain(
      "revoke all on function public.profile_follow_list(uuid, text, integer, integer)",
    );
    // Only public profile fields leave the RPC.
    expect(sql).not.toContain("'phone'");
    expect(sql).not.toContain("'email'");
  });

  it("posts select is tightened and legacy permissive policies are swept", () => {
    expect(sql).toContain("cmd in ('SELECT', 'ALL')");
    expect(sql).toContain("create policy \"published authors' posts are readable\"");
    expect(sql).toContain("author.username is not null");
    expect(sql).toContain("not public.pair_blocked(author_id)");
    expect(sql).not.toContain("using (true)");
  });

  it("profiles are mutually hidden across a blocked pair", () => {
    expect(sql).toContain("tablename = 'profiles' and cmd in ('SELECT', 'ALL')");
    expect(sql).toContain(
      'create policy "own or published unblocked profiles are readable"',
    );
    expect(sql).toContain("username is not null and not public.pair_blocked(id)");
    expect(sql).toContain("id = (select auth.uid())");
    // Reporting a blocker survives the hide via the definer helper.
    expect(sql).toContain("create or replace function public.profile_is_published");
    // Follow lists refuse blocked-pair targets, not just blocked rows.
    expect(sql).toContain("or public.pair_blocked(p_profile_id)");
  });

  it("guards prerequisites instead of failing obscurely", () => {
    expect(sql).toContain("to_regprocedure('public.pair_blocked(uuid)')");
    expect(sql).toContain("raise exception 'profile cover/follow-list schema mismatch");
  });
});

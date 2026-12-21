import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the learning-space + portfolio migration. These
// pin the security surface; they do not prove RLS behavior, which
// needs the two-account harness on Mihni Test after the migration is
// applied there (it is not applied by this change).

const sql = readFileSync(
  path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261221210000_learning_space_portfolio.sql",
  ),
  "utf8",
);

describe("learning space + portfolio migration", () => {
  it("guards prerequisites and stays transactional/idempotent", () => {
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
    expect(sql).toContain("to_regprocedure('public.pair_blocked(uuid)')");
    expect(sql).toContain("to_regprocedure('public.post_is_visible(uuid)')");
    expect(sql).toContain(
      "raise exception 'learning space/portfolio schema mismatch",
    );
    expect(sql).toContain("create table if not exists public.projects");
    expect(sql).toContain("create table if not exists public.skill_evidence");
    expect(sql).not.toContain("service_role");
  });

  it("lesson_progress.updated_at is trigger-stamped, never client-set", () => {
    expect(sql).toContain(
      "add column if not exists updated_at timestamptz",
    );
    expect(sql).toContain("revoke all on public.lesson_progress");
    expect(sql).toContain("create trigger lesson_progress_updated_at");
    expect(sql).not.toMatch(/grant (insert|update) \([^)]*updated_at/);
  });

  it("interests, series saves, and lesson notes are owner-private", () => {
    for (const table of ["user_interests", "series_saves", "lesson_notes"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(
        `revoke all on public.${table} from public, anon, authenticated`,
      );
    }
    // No anon grant on any private table.
    expect(sql).not.toMatch(/on public\.(user_interests|series_saves|lesson_notes) to anon/);
    expect(sql).toContain("users read only their own interests");
    expect(sql).toContain("users save only visible series");
    expect(sql).toContain("not public.pair_blocked(s.author_id)");
    expect(sql).toContain("users note only visible lessons");
    expect(sql).toContain("unique (user_id, lesson_id)");
  });

  it("projects are published-only in public, owner-written, https-only", () => {
    expect(sql).toContain("is_published boolean not null default false");
    expect(sql).toContain("url ~ '^https://[A-Za-z0-9.-]+");
    expect(sql).toContain("image_url ~ '^https://[A-Za-z0-9.-]+");
    expect(sql).toContain(
      "published projects of published profiles are readable",
    );
    expect(sql).toContain("not public.pair_blocked(owner_id)");
    expect(sql).toContain("p.username is not null");
    expect(sql).toContain("grant update (title, description, url, image_url, is_published)");
    expect(sql).not.toContain("using (true)");
  });

  it("skill evidence is a self-claim with no trust column", () => {
    expect(sql).toContain("skill_id uuid not null references public.skills (id)");
    expect(sql).toContain("project_id uuid references public.projects (id) on delete cascade");
    expect(sql).toContain("post_id uuid references public.posts (id) on delete cascade");
    expect(sql).toContain("owners claim evidence from their own work");
    expect(sql).toContain("pr.owner_id = (select auth.uid())");
    expect(sql).toContain("p.author_id = (select auth.uid())");
    expect(sql).not.toContain("is_verified");
    expect(sql).not.toContain("verified_at");
    expect(sql).not.toContain("badge");
    expect(sql).not.toContain("approved_by");
  });

  it("evidence requires a target, is draft by default, and is rate limited", () => {
    expect(sql).toContain("constraint skill_evidence_has_target");
    expect(sql).toContain("is_published boolean not null default false");
    expect(sql).toContain("skill_evidence_owner_skill_project_uidx");
    expect(sql).toContain("projects_rate_limit");
    expect(sql).toContain("'project', 'skill_evidence'");
  });

  it("batch counts mirror the single-post RPC rules safely", () => {
    expect(sql).toContain(
      "create or replace function public.post_social_counts_batch(p_post_ids uuid[])",
    );
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("public.post_is_visible(v.post_id)");
    expect(sql).toContain("not public.pair_blocked(user_id)");
    expect(sql).toContain("not public.pair_blocked(cm.author_id)");
    expect(sql).toContain("cm.status = 'published'");
    expect(sql).toContain("cardinality(p_post_ids), 0) > 100");
    expect(sql).toContain(
      "revoke all on function public.post_social_counts_batch(uuid[]) from public",
    );
    expect(sql).toContain(
      "grant execute on function public.post_social_counts_batch(uuid[])",
    );
  });
});

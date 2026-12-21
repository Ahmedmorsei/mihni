import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the reports-visibility + 12-interest-cap
// migration. These pin the security surface; they do not prove RLS
// or trigger behavior, which needs the two-account harness and a
// concurrent-insert check on Mihni Test after the migration is
// applied there (it is not applied by this change).

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const name = "20261221220000_reports_visibility_user_interests_limit.sql";
const sql = readFileSync(path.join(migrationsDir, name), "utf8");

// Assertions run against the policy/function bodies, not the header
// comments, so prose cannot satisfy (or trip) a guard.
const policy = sql.slice(
  sql.indexOf('create policy "users can report visible targets as themselves"'),
  sql.indexOf("-- --------------------------------------------------------- user_interests"),
);
const interests = sql.slice(sql.indexOf("-- --------------------------------------------------------- user_interests"));

const TARGETS = [
  "profile",
  "post",
  "job",
  "service",
  "request",
  "series",
  "lesson",
  "post_media",
  "comment",
  "quiz",
  "poll",
  "story",
  "project",
  "skill_evidence",
] as const;

describe("reports visibility + interests limit migration", () => {
  it("is ordered after the learning-space migration and stays transactional", () => {
    const files = readdirSync(migrationsDir).sort();
    expect(files.indexOf(name)).toBeGreaterThan(
      files.indexOf("20261221210000_learning_space_portfolio.sql"),
    );
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
    expect(sql).toContain(
      "raise exception 'reports/interests hardening schema mismatch",
    );
    expect(sql).not.toContain("service_role");
  });

  it("keeps the exact report target list and fails closed on unknown types", () => {
    for (const target of TARGETS) {
      expect(sql).toContain(`'${target}'`);
      expect(policy).toContain(`when '${target}' then exists (`);
    }
    expect(policy).toContain("else false");
    expect(policy).not.toContain("else true");
    // The blocked-pair profile exception is gone: no definer helper
    // bypassing the block check for any target.
    expect(policy).not.toContain("profile_is_published");
  });

  it("sweeps legacy report insert policies before recreating one", () => {
    expect(sql).toContain("tablename = 'reports'");
    expect(sql).toContain("cmd in ('INSERT', 'ALL')");
    expect(sql).toContain("alter table public.reports enable row level security");
    expect(policy).toContain("reporter_id = (select auth.uid())");
    expect(policy).toContain("to authenticated");
  });

  it("draft/removed series, lessons, projects, and evidence are not reportable", () => {
    // Series: published, not own, not blocked.
    expect(policy).toContain("s.author_id <> (select auth.uid())");
    expect(policy).toContain("s.status = 'published'");
    expect(policy).toContain("not public.pair_blocked(s.author_id)");
    // Lesson: published inside a published series, neither author blocked.
    expect(policy).toContain("l.author_id <> (select auth.uid())");
    expect(policy).toContain("l.status = 'published'");
    expect(policy).toContain("not public.pair_blocked(l.author_id)");
    // Project: published project of a published, unblocked, other owner.
    expect(policy).toContain("pr.owner_id <> (select auth.uid())");
    expect(policy).toContain("pr.is_published");
    expect(policy).toContain("not public.pair_blocked(pr.owner_id)");
    // Evidence: published, and its linked project/post publicly visible.
    expect(policy).toContain("ev.owner_id <> (select auth.uid())");
    expect(policy).toContain("ev.is_published");
    expect(policy).toContain("pr.owner_id = ev.owner_id");
    expect(policy).toContain("public.post_is_visible(ev.post_id)");
    expect(policy).toContain("not public.pair_blocked(ev.owner_id)");
  });

  it("every other target is public, unblocked, and not the reporter's own", () => {
    // Profile and post: published profile, not own, not blocked.
    expect(policy).toContain("p.id <> (select auth.uid())");
    expect(policy).toContain("p.username is not null");
    expect(policy).toContain("not public.pair_blocked(p.id)");
    expect(policy).toContain("p.author_id <> (select auth.uid())");
    expect(policy).toContain("not public.pair_blocked(p.author_id)");
    // Job/service/request: open listings only, not own, not blocked.
    expect(policy).toContain("j.poster_id <> (select auth.uid())");
    expect(policy).toContain("s.provider_id <> (select auth.uid())");
    expect(policy).toContain("r.requester_id <> (select auth.uid())");
    expect(policy.match(/status = 'open'/g)).toHaveLength(3);
    expect(policy).toContain("not public.pair_blocked(j.poster_id)");
    expect(policy).toContain("not public.pair_blocked(s.provider_id)");
    expect(policy).toContain("not public.pair_blocked(r.requester_id)");
    // Post media follows its published author's post.
    expect(policy).toContain("m.owner_id <> (select auth.uid())");
    expect(policy).toContain("p.author_id = m.owner_id");
    expect(policy).toContain("not public.pair_blocked(m.owner_id)");
    // Comment: published, published author, on a visible post.
    expect(policy).toContain("c.author_id <> (select auth.uid())");
    expect(policy).toContain("c.status = 'published'");
    expect(policy).toContain("public.post_is_visible(c.post_id)");
    expect(policy).toContain("not public.pair_blocked(c.author_id)");
    // Quiz/poll: published, and any attached lesson publicly visible.
    expect(policy).toContain("q.owner_id <> (select auth.uid())");
    expect(policy).toContain("q.status = 'published'");
    expect(policy).toContain("q.lesson_id is null");
    expect(policy).toContain("not public.pair_blocked(q.owner_id)");
    expect(policy).toContain("p.owner_id <> (select auth.uid())");
    expect(policy).toContain("p.status = 'published'");
    expect(policy).toContain("p.lesson_id is null");
    expect(policy).toContain("not public.pair_blocked(p.owner_id)");
    // Story: still active, published author, not own, not blocked.
    expect(policy).toContain("s.expires_at > now()");
    expect(policy).toContain("author.username is not null");
  });

  it("caps interests at 12 under a per-user advisory lock", () => {
    expect(interests).toContain(
      "create or replace function public.enforce_user_interests_limit()",
    );
    expect(interests).toContain("security definer");
    expect(interests).toContain("set search_path = ''");
    expect(interests).toContain("pg_catalog.pg_advisory_xact_lock(");
    expect(interests).toContain("pg_catalog.hashtextextended(");
    expect(interests).toContain("'mihni:user_interests:' || new.user_id::text");
    expect(interests).toContain(") >= 12 then");
    expect(interests).toContain("raise exception 'user_interests_limit_exceeded'");
    expect(interests).toContain(
      "create trigger user_interests_limit_before_insert\n  before insert on public.user_interests",
    );
    expect(interests).toContain(
      "revoke all on function public.enforce_user_interests_limit()\n  from public, anon, authenticated;",
    );
  });

  it("statement-level guard closes the multi-row insert path", () => {
    expect(interests).toContain(
      "create or replace function public.assert_user_interests_limit()",
    );
    expect(interests).toContain("referencing new table as new_rows");
    expect(interests).toContain("for each statement");
    expect(interests).toContain(") > 12 then");
    expect(interests).toContain(
      "revoke all on function public.assert_user_interests_limit()\n  from public, anon, authenticated;",
    );
  });

  it("does not leak another user's count or trip on duplicate topics", () => {
    // Authenticated insert for someone else returns before counting;
    // the insert policy rejects the row without revealing the count.
    expect(interests).toContain("if v_uid is not null and new.user_id <> v_uid then");
    // Re-inserting an existing topic creates no row and skips the cap.
    expect(interests).toContain("ui.user_id = new.user_id and ui.topic = new.topic");
  });

  it("leaves interest policies/grants and existing rows untouched", () => {
    expect(interests).not.toMatch(/create policy[^;]*on public\.user_interests/);
    expect(interests).not.toMatch(/grant [^;]*on public\.user_interests/);
    expect(interests).not.toMatch(/delete from public\.user_interests/);
    expect(interests).not.toMatch(/update public\.user_interests/);
  });
});

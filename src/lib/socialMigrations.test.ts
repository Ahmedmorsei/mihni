import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the quiz/poll + social migrations. These do not
// prove RLS behavior (that was verified against real Postgres with a
// two/three-account harness on both lessons author-column shapes);
// they pin the security surface so a later edit cannot silently widen
// grants, drop a definer/search_path lock, or reintroduce the
// non-live lessons.owner_id reference.

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const read = (name: string) => readFileSync(path.join(migrationsDir, name), "utf8");
const quizSchema = () => read("20261219122000_quizzes_polls_schema.sql");
const grading = () => read("20261219192000_quiz_poll_grading.sql");
const social = () => read("20261219193000_social_reactions_comments_saves_follows.sql");

describe("quiz/poll schema alignment", () => {
  it("never references the non-live lessons.owner_id / lessons.author_id", () => {
    expect(quizSchema()).not.toMatch(/\bl\.(owner_id|author_id)\b/);
    expect(quizSchema()).not.toMatch(/lessons\.(owner_id|author_id)/);
  });

  it("answer key and explanation have no client SELECT grant", () => {
    const sql = quizSchema();
    for (const match of Array.from(sql.matchAll(/grant select \(([^)]*)\)\s*\n?\s*on public\.(quiz_options|quiz_questions)/g))) {
      expect(match[1]).not.toContain("is_correct");
      expect(match[1]).not.toContain("explanation");
    }
    expect(sql).toContain("primary key (poll_id, user_id)");
  });

  it("grading migration detects the live lesson author column dynamically", () => {
    const sql = grading();
    expect(sql).toContain("column_name in ('author_id', 'owner_id')");
    expect(sql).toContain("lessons author column not found");
  });
});

describe("grading / poll RPC lockdown", () => {
  it("grade_quiz is definer, search_path-locked, authenticated-only", () => {
    const sql = grading();
    expect(sql).toContain("create or replace function public.grade_quiz(p_quiz_id uuid, p_answers jsonb)");
    expect(sql).toContain("revoke all on function public.grade_quiz(uuid, jsonb) from public, anon;");
    expect(sql).toContain("grant execute on function public.grade_quiz(uuid, jsonb) to authenticated;");
    // The correct option id is never returned to the client.
    expect(sql).not.toContain("correct_option_id");
    expect(sql).toContain("rate_limited");
  });

  it("poll votes are RPC-only and results are aggregates", () => {
    const sql = grading();
    expect(sql).toContain("revoke insert, update, delete on public.poll_votes from authenticated;");
    expect(sql).toContain("grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;");
    expect(sql).toContain("grant execute on function public.poll_results(uuid) to anon, authenticated;");
    expect(sql).toContain("quiz_attempts");
    expect(sql).toContain("grant select (id, quiz_id, score, total, created_at)");
  });

  it("publish guards and draft-only editing exist", () => {
    const sql = grading();
    expect(sql).toContain("quiz_question_needs_two_options_one_correct");
    expect(sql).toContain("poll_needs_two_options");
    expect(sql).toContain("q.status = 'draft'");
    expect(sql).toContain("p.status = 'draft'");
  });

  it("every definer function locks search_path", () => {
    for (const sql of [grading(), social()]) {
      const definers = sql.match(/security definer/g)?.length ?? 0;
      const locked = sql.match(/set search_path = ''/g)?.length ?? 0;
      expect(locked).toBeGreaterThanOrEqual(definers);
    }
  });
});

describe("social migration", () => {
  it("one reaction per user/post, no self-follow, private saves", () => {
    const sql = social();
    expect(sql).toContain("primary key (post_id, user_id)");
    expect(sql).toContain("check (follower_id <> followee_id)");
    expect(sql).toContain('"users read only their own saves"');
    expect(sql).toContain('"users read only their own reactions"');
    expect(sql).toContain("p.author_id <> (select auth.uid())");
  });

  it("rate limits are database-enforced", () => {
    const sql = social();
    expect(sql).toContain("enforce_rate_limit('author_id', '10', '600')");
    expect(sql).toContain("enforce_rate_limit('user_id', '60', '3600')");
    expect(sql).toContain("enforce_rate_limit('follower_id', '60', '3600')");
    expect(sql).toContain("enforce_rate_limit('reporter_id', '20', '86400')");
  });

  it("block severs follows and reports gain comment/quiz/poll", () => {
    const sql = social();
    expect(sql).toContain("blocks_remove_follows");
    expect(sql).toContain("'series', 'lesson', 'post_media', 'comment', 'quiz', 'poll'");
    expect(sql).toContain("c.author_id <> (select auth.uid())");
  });

  it("no stored counters are introduced", () => {
    for (const sql of [grading(), social()]) {
      // change_count is the poll vote-change rate-limit counter, not a
      // displayed engagement counter; it is the only *_count column.
      const counters = Array.from(
        sql.matchAll(/\b(\w+_count)\s+(?:integer|bigint)\s+not null default 0/gi)
      ).map((m) => m[1]);
      expect(counters.filter((name) => name !== "change_count")).toEqual([]);
    }
  });

  it("migrations sort in apply order after the learning repair", () => {
    const files = readdirSync(migrationsDir).sort();
    expect(files.indexOf("20261219122000_quizzes_polls_schema.sql")).toBeLessThan(
      files.indexOf("20261219192000_quiz_poll_grading.sql")
    );
    expect(files.indexOf("20261219192000_quiz_poll_grading.sql")).toBeLessThan(
      files.indexOf("20261219193000_social_reactions_comments_saves_follows.sql")
    );
  });
});

describe("client never selects the answer key", () => {
  it("QuizPoll component selects only granted columns", () => {
    const component = readFileSync(
      path.join(process.cwd(), "src", "components", "QuizPoll.tsx"),
      "utf8"
    );
    expect(component).not.toMatch(/select\("[^"]*is_correct/);
    expect(component).not.toMatch(/select\("[^"]*explanation/);
    expect(component).toContain('supabase.rpc("grade_quiz"');
    expect(component).toContain('supabase.rpc("cast_poll_vote"');
  });
});

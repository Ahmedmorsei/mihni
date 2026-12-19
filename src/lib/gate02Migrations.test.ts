import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the Gate 0.2 security migrations. These do not prove
// RLS behavior (that needs the two-account harness against Mihni Test);
// they pin the exact policy chain so a rename cannot silently break a
// fresh migration run or drop a required condition again.

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const read = (name: string) => readFileSync(path.join(migrationsDir, name), "utf8");

describe("Gate 0.2 migration chain", () => {
  it("safety migration drops the policy name the services migration created", () => {
    const services = read("20261130150000_services_requests_reviews.sql");
    const safety = read("20261130160000_safety.sql");
    expect(services).toContain('create policy "published profiles can review others"');
    expect(safety).toContain('drop policy "published profiles can review others" on public.reviews;');
    expect(safety).toContain('create policy "reviewers can add reviews"');
  });

  it("every dropped policy in the chain was created by an earlier migration", () => {
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    const created = new Set<string>();
    for (const file of files) {
      const sql = read(file);
      for (const match of Array.from(sql.matchAll(/create policy "([^"]+)"\s+on ([\w.]+)/g))) {
        created.add(`${match[2]}:${match[1]}`);
      }
      for (const match of Array.from(sql.matchAll(/drop policy (?!if exists)"([^"]+)" on ([\w.]+)/g))) {
        // Foundation drops pre-existing dashboard policies, so only
        // enforce the chain from the posts migration onward.
        if (file >= "20261130120000") {
          expect(created.has(`${match[2]}:${match[1]}`), `${file} drops unknown policy ${match[1]}`).toBe(true);
        }
      }
    }
  });

  it("Migration B requires reviewer and reviewee published, no self-review, no block", () => {
    const sql = read("20261219170000_reviews_reviewer_published.sql");
    expect(sql).toContain("reviewer_id = auth.uid()");
    expect(sql).toContain("reviewer_id <> reviewee_id");
    expect(sql).toContain("where p.id = reviewer_id and p.username is not null");
    expect(sql).toContain("where p.id = reviewee_id and p.username is not null");
    expect(sql).toContain("b.blocker_id = reviewer_id and b.blocked_id = reviewee_id");
    expect(sql).toContain("b.blocker_id = reviewee_id and b.blocked_id = reviewer_id");
    // Regression guard: the real schema has no course reviews table.
    expect(sql).not.toMatch(/\bp\.is_published\b/);
    expect(sql).not.toMatch(/\breviews\.course_id\b/);
    expect(sql).toContain("reviews schema mismatch");
  });

  it("Migration A revokes direct conversation updates and locks down the RPC", () => {
    const sql = read("20261219171000_conversation_read_rpc.sql");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("v_uid in (c.user_a, c.user_b)");
    expect(sql).toContain(
      "revoke all on function public.mark_conversation_read(uuid) from public, anon;"
    );
    expect(sql).toContain(
      "grant execute on function public.mark_conversation_read(uuid) to authenticated;"
    );
    expect(sql).toContain(
      "revoke update (last_message_at, a_last_read_at, b_last_read_at)"
    );
    expect(sql).toContain('drop policy if exists "participants can update read state"');
  });

  it("Migration B sorts before Migration A (apply order)", () => {
    const files = readdirSync(migrationsDir).sort();
    expect(files.indexOf("20261219170000_reviews_reviewer_published.sql")).toBeLessThan(
      files.indexOf("20261219171000_conversation_read_rpc.sql")
    );
  });

  it("conversation page marks read via RPC, never a direct update", () => {
    const page = readFileSync(
      path.join(process.cwd(), "src", "app", "messages", "[id]", "page.tsx"),
      "utf8"
    );
    expect(page).toContain('supabase.rpc("mark_conversation_read"');
    expect(page).not.toContain('.from("conversations").update');
    expect(page).not.toContain("readColumn");
  });

  it("learning read repair re-asserts grants/policies and reloads PostgREST schema", () => {
    const sql = read("20261219180000_learning_read_repair.sql");
    expect(sql).toContain("id, author_id, title, description, cover_url, category, status");
    expect(sql).toContain("id, series_id, author_id, post_id, title, summary, body, media_url");
    expect(sql).not.toContain("content_series.owner_id");
    expect(sql).toContain('drop policy if exists "content_series_select"');
    expect(sql).toContain('drop policy if exists "lessons_select"');
    expect(sql).toContain("on public.content_series to anon, authenticated");
    expect(sql).toContain("on public.lessons to anon, authenticated");
    expect(sql).toContain("grant execute on function public.pair_blocked(uuid) to anon, authenticated");
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(sql).not.toMatch(/grant (insert|update|delete|all)/i);
    // Regression: the live retry failed on pair_blocked(uuid, uuid), a
    // signature Mihni never defines. The repair must create the
    // one-argument helper before granting or referencing it in policies.
    expect(sql).not.toContain("pair_blocked(uuid, uuid)");
    expect(sql.indexOf("create or replace function public.pair_blocked(other_id uuid)")).toBeLessThan(
      sql.indexOf("grant execute on function public.pair_blocked(uuid)")
    );
    expect(sql.indexOf("create or replace function public.pair_blocked(other_id uuid)")).toBeLessThan(
      sql.indexOf('create policy "published series are readable, drafts are owner-only"')
    );
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
  });
});

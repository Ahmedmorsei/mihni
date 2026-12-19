import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for the Professional Stories migration. These do not
// prove RLS behavior (that needs a two-account harness against real
// Postgres on Mihni Test); they pin the security surface so a later
// edit cannot silently widen grants, drop the 24-hour stamp, make the
// bucket public, or lose block/report enforcement.

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const name = "20261219211000_professional_stories.sql";
const sql = () => readFileSync(path.join(migrationsDir, name), "utf8");

describe("stories migration", () => {
  it("is ordered after the social notifications migration", () => {
    const files = readdirSync(migrationsDir).sort();
    expect(files.indexOf(name)).toBeGreaterThan(
      files.indexOf("20261219200000_social_notifications.sql")
    );
  });

  it("stamps an exact 24-hour lifetime server-side, outside client grants", () => {
    const text = sql();
    expect(text).toContain("new.expires_at := new.created_at + interval '24 hours'");
    expect(text).toContain("check (expires_at = created_at + interval '24 hours')");
    const insertGrant = text.match(/grant insert \(([^)]*)\)\s*\n?\s*on public\.stories/);
    expect(insertGrant).not.toBeNull();
    expect(insertGrant![1]).not.toContain("created_at");
    expect(insertGrant![1]).not.toContain("expires_at");
    expect(insertGrant![1]).not.toMatch(/(^|[,\s])id([,\s]|$)/);
  });

  it("has no update grant or policy: stories are immutable", () => {
    const text = sql();
    expect(text).not.toMatch(/grant update[^;]*on public\.stories/);
    expect(text).not.toMatch(/on public\.stories for update/);
    expect(text).not.toMatch(/on storage\.objects for update/);
  });

  it("bucket is private, image-only, 5 MiB", () => {
    const text = sql();
    expect(text).toContain("'story-media', 'story-media', false, 5242880");
    expect(text).toContain("array['image/jpeg', 'image/png', 'image/webp']");
    expect(text).not.toContain("image/svg");
    expect(text).not.toContain("video/");
  });

  it("select and storage read enforce expiry, published author, and blocks", () => {
    const text = sql();
    expect(text).toContain("expires_at > now()");
    expect(text).toContain("s.expires_at > now()");
    expect(text).toContain("not public.pair_blocked(author_id)");
    expect(text).toContain("not public.pair_blocked(s.author_id)");
    expect(text).toContain("author.username is not null");
  });

  it("insert requires own published profile and own existing object", () => {
    const text = sql();
    expect(text).toContain("author_id = (select auth.uid())");
    expect(text).toContain("public.story_object_exists(storage_path)");
    expect(text).toContain("p_path like (select auth.uid())::text || '/%'");
    expect(text).toContain("o.bucket_id = 'story-media'");
    expect(text).toContain(
      "revoke all on function public.story_object_exists(text) from public, anon;"
    );
    expect(text).toContain("enforce_rate_limit('author_id', '30', '86400')");
  });

  it("only the author can delete rows and objects", () => {
    const text = sql();
    expect(text).toContain('create policy "authors can delete their stories"');
    expect(text).toContain('create policy "authors can delete story media objects"');
    expect(text).toContain("(storage.foldername(name))[1] = (select auth.uid())::text");
  });

  it("reports gain an active, visible, not-own story target", () => {
    const text = sql();
    expect(text).toContain("'story'");
    expect(text).toContain("when 'story' then exists");
    expect(text).toContain("s.author_id <> (select auth.uid())");
    // Previous targets are preserved, not dropped by the rewrite.
    for (const target of ["post", "series", "lesson", "post_media", "comment", "quiz", "poll"]) {
      expect(text).toContain(`when '${target}' then exists`);
    }
    // Profile target goes through the definer helper so reporting a
    // blocker still works under the mutual-hide profiles policy.
    expect(text).toContain(
      "when 'profile' then public.profile_is_published(target_id)",
    );
  });

  it("alt text is mandatory for image stories at the database level", () => {
    const text = sql();
    expect(text).toContain("stories_shape_check");
    expect(text).toContain("alt_text is not null");
    expect(text).toContain("background in ('sky', 'cream', 'mint', 'lavender', 'pink')");
  });
});

-- Feed/Nav/Post: let a post author edit their own post text.
--
-- Before this migration public.posts had no UPDATE grant and no UPDATE
-- policy, so editing was impossible from the client (delete already
-- existed: "authors can delete their posts").
--
-- Security shape, mirroring the existing narrow-grant pattern:
--   * authenticated may UPDATE only the body column. author_id,
--     created_at and id have no UPDATE grant, so ownership and history
--     cannot be rewritten even by the author.
--   * RLS allows the update only on the author's own row, in both
--     USING (which rows are visible to update) and WITH CHECK (the
--     resulting row must still belong to the caller).
--   * updated_at is maintained by the existing set_profile_updated_at
--     trigger function; clients have no grant to set it, so the
--     "edited" marker cannot be forged or hidden.
--   * The body check constraint (trimmed length 1..500) still applies.
--
-- Apply on Mihni Test first and verify with two real accounts (author
-- can edit own post; another account's UPDATE affects 0 rows) before
-- any Production consideration. This file alone changes nothing live.

alter table public.posts
  add column if not exists updated_at timestamptz not null default now();

-- Existing rows were never edited: backfill so updated_at = created_at
-- instead of the migration time (which would fake an "edited" state).
update public.posts
  set updated_at = created_at
  where updated_at > created_at;

grant select (updated_at) on public.posts to anon, authenticated;
grant update (body) on public.posts to authenticated;

drop policy if exists "authors can edit their posts" on public.posts;
create policy "authors can edit their posts"
  on public.posts for update
  to authenticated
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop trigger if exists posts_set_updated_at on public.posts;
create trigger posts_set_updated_at
  before update on public.posts
  for each row execute function public.set_profile_updated_at();

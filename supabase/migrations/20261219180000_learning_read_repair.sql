-- Repair public learning reads on Mihni Test / Preview.
--
-- The /learn page query selects only columns created and granted by
-- 20261219120000_learning_series_lessons.sql, yet PostgREST returned an
-- error after that migration was applied manually through the SQL Editor.
-- Re-assert the exact read surface (RLS, column grants, pair_blocked
-- execute, and the two SELECT policies) and explicitly reload the
-- PostgREST schema cache. This migration changes no data and does not
-- widen visibility: published rows only, drafts owner-only, blocked
-- pairs hidden in both directions.
--
-- IMPORTANT: pair_blocked has exactly ONE argument: the other profile id.
-- The caller is read from auth.uid() inside the function. There is no
-- two-argument pair_blocked overload in Mihni; do not rewrite calls or
-- grants to a two-argument signature when applying this file manually.

begin;

-- Fail before changing policies if this is not the expected Mihni schema.
do $$
begin
  if to_regclass('public.blocks') is null
     or to_regclass('public.content_series') is null
     or to_regclass('public.lessons') is null
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'blocks'
         and column_name = 'blocker_id'
     )
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'blocks'
         and column_name = 'blocked_id'
     )
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'content_series'
         and column_name = 'author_id'
     )
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'lessons'
         and column_name = 'author_id'
     ) then
    raise exception 'learning read repair schema mismatch';
  end if;
end
$$;

-- Create/replace the one-argument helper BEFORE any grant or policy below.
-- SECURITY DEFINER is required because blocks is readable only by the
-- blocker; without it a policy cannot see the reverse block direction.
-- The function only answers whether the caller and other_id block each
-- other, returns a boolean, and exposes no block rows or third-party data.
create or replace function public.pair_blocked(other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and other_id is not null
     and (select auth.uid()) <> other_id
     and exists (
       select 1 from public.blocks b
       where (b.blocker_id = (select auth.uid()) and b.blocked_id = other_id)
          or (b.blocker_id = other_id and b.blocked_id = (select auth.uid()))
     );
$$;

revoke all on function public.pair_blocked(uuid) from public;
grant execute on function public.pair_blocked(uuid) to anon, authenticated;

alter table public.content_series enable row level security;
alter table public.lessons enable row level security;

grant select (
  id, author_id, title, description, cover_url, category, status,
  lessons_count, created_at, updated_at
) on public.content_series to anon, authenticated;
grant select (
  id, series_id, author_id, post_id, title, summary, body, media_url,
  sort_order, status, created_at, updated_at
) on public.lessons to anon, authenticated;

drop policy if exists "content_series_select" on public.content_series;
drop policy if exists "published series are readable, drafts are owner-only"
  on public.content_series;
create policy "published series are readable, drafts are owner-only"
  on public.content_series for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (status = 'published' and not public.pair_blocked(author_id))
  );

drop policy if exists "lessons_select" on public.lessons;
drop policy if exists "published lessons in published series are readable"
  on public.lessons;
create policy "published lessons in published series are readable"
  on public.lessons for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (
      status = 'published'
      and not public.pair_blocked(author_id)
      and exists (
        select 1 from public.content_series s
        where s.id = series_id and s.status = 'published'
          and not public.pair_blocked(s.author_id)
      )
    )
  );

commit;

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache
-- (new tables then error through the API although they exist in Postgres).
notify pgrst, 'reload schema';

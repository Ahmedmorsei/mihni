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

grant select (id, owner_id, title, description, language, status, created_at, updated_at)
  on public.content_series to anon, authenticated;
grant select (
  id, series_id, owner_id, position, title, summary, provider, external_id,
  source_url, attribution_text, rights_basis, duration_seconds, status,
  created_at, updated_at
) on public.lessons to anon, authenticated;

drop policy if exists "published series are readable, drafts are owner-only"
  on public.content_series;
create policy "published series are readable, drafts are owner-only"
  on public.content_series for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (status = 'published' and not public.pair_blocked(owner_id))
  );

drop policy if exists "published lessons in published series are readable"
  on public.lessons;
create policy "published lessons in published series are readable"
  on public.lessons for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      status = 'published'
      and not public.pair_blocked(owner_id)
      and exists (
        select 1 from public.content_series s
        where s.id = series_id and s.status = 'published'
      )
    )
  );

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache
-- (new tables then error through the API although they exist in Postgres).
notify pgrst, 'reload schema';

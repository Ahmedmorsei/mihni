-- Phase 1B (Preview / Mihni Test only): learning series + lessons.
--
-- Lessons are OFFICIAL EMBEDS ONLY. No video file is stored, downloaded, or
-- re-hosted by Mihni. The client never supplies iframe HTML; it supplies a
-- provider + external id + canonical source URL, all re-validated here and
-- again in src/lib/embeds.ts. The embed URL is constructed by Mihni code
-- from the validated id, never taken from user input.
--
-- Providers in this slice: YouTube and Vimeo only. Both offer official
-- iframe embeds with stable id formats, so CSP frame-src stays narrow
-- (youtube-nocookie.com, player.vimeo.com). Instagram/TikTok embeds require
-- loading their JavaScript SDKs (script-src widening + third-party
-- tracking) and are deliberately deferred to a separate owner decision.
--
-- Rights: every lesson records rights_basis + attribution_text. This is a
-- declaration by the publishing user, not a verified licence; takedown is
-- status='removed', settable only outside the client API (dashboard /
-- service role) because client insert/update policies reject it.
--
-- No counters (views, completions, likes) are stored anywhere here.
-- Watching a lesson is not proof of skill and creates no badge.
--
-- Rollback (Test only): drop table public.lessons, public.content_series;
-- drop function public.pair_blocked(uuid);

-- Block check usable inside RLS policies. The blocks table itself is only
-- readable by the blocker, so a plain subquery in a policy cannot see the
-- reverse direction (A blocked B, B reads A's content). This definer
-- function answers only about pairs involving the caller, so calling it
-- directly reveals nothing about third parties.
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

create table public.content_series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (
    description is null or char_length(btrim(description)) between 1 and 1000
  ),
  language text not null default 'ar' check (language in ('ar', 'en')),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index content_series_owner_idx
  on public.content_series (owner_id, created_at desc);
create index content_series_published_idx
  on public.content_series (created_at desc)
  where status = 'published';

alter table public.content_series enable row level security;

revoke all on public.content_series from anon, authenticated;
grant select (id, owner_id, title, description, language, status, created_at, updated_at)
  on public.content_series to anon, authenticated;
grant insert (owner_id, title, description, language, status)
  on public.content_series to authenticated;
grant update (title, description, language, status)
  on public.content_series to authenticated;
grant delete on public.content_series to authenticated;

-- Published series are public, except hidden from a blocked pair (either
-- direction) for signed-in users. Owners always see their own rows,
-- including 'removed', so a takedown is visible to them.
create policy "published series are readable, drafts are owner-only"
  on public.content_series for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (status = 'published' and not public.pair_blocked(owner_id))
  );

create policy "published profiles can create series"
  on public.content_series for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
  );

-- A removed series cannot be edited or re-published through the API.
create policy "owners can update their series"
  on public.content_series for update
  to authenticated
  using (owner_id = (select auth.uid()) and status <> 'removed')
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
  );

create policy "owners can delete their series"
  on public.content_series for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create trigger content_series_set_updated_at
  before update on public.content_series
  for each row execute function public.set_profile_updated_at();

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null
    references public.content_series (id) on delete cascade,
  -- Denormalised from the series so RLS and block checks stay single-table;
  -- the insert/update policies force it to equal the series owner.
  owner_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null check (position between 1 and 500),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text check (
    summary is null or char_length(btrim(summary)) between 1 and 500
  ),
  provider text not null check (provider in ('youtube', 'vimeo')),
  external_id text not null,
  source_url text not null check (char_length(source_url) <= 500),
  attribution_text text not null
    check (char_length(btrim(attribution_text)) between 1 and 200),
  rights_basis text not null
    check (rights_basis in ('own', 'licensed', 'official_embed')),
  -- Declared by the publisher, not verified against the provider. Display
  -- only as an estimate; never use it as proof of watching or skill.
  duration_seconds integer
    check (duration_seconds is null or duration_seconds between 1 and 86400),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deferrable so a reorder inside one transaction cannot transiently
  -- collide; uniqueness is still enforced at commit.
  constraint lessons_series_position_unique
    unique (series_id, position) deferrable initially deferred,
  constraint lessons_external_id_format check (
    (provider = 'youtube' and external_id ~ '^[A-Za-z0-9_-]{11}$')
    or (provider = 'vimeo' and external_id ~ '^[0-9]{6,12}$')
  ),
  -- The stored source URL must be a canonical provider URL containing the
  -- same external id, so attribution links cannot point elsewhere.
  constraint lessons_source_url_matches_provider check (
    (
      provider = 'youtube'
      and source_url ~ '^https://(www\.)?(youtube\.com/(watch\?v=|shorts/|live/)|youtu\.be/)'
      and position(external_id in source_url) > 0
    )
    or (
      provider = 'vimeo'
      and source_url ~ '^https://(www\.)?vimeo\.com/[0-9]+'
      and position(external_id in source_url) > 0
    )
  )
);

create index lessons_series_position_idx
  on public.lessons (series_id, position);
create index lessons_owner_idx
  on public.lessons (owner_id, created_at desc);

alter table public.lessons enable row level security;

revoke all on public.lessons from anon, authenticated;
grant select (
  id, series_id, owner_id, position, title, summary, provider, external_id,
  source_url, attribution_text, rights_basis, duration_seconds, status,
  created_at, updated_at
) on public.lessons to anon, authenticated;
grant insert (
  series_id, owner_id, position, title, summary, provider, external_id,
  source_url, attribution_text, rights_basis, duration_seconds, status
) on public.lessons to authenticated;
grant update (
  position, title, summary, provider, external_id, source_url,
  attribution_text, rights_basis, duration_seconds, status
) on public.lessons to authenticated;
grant delete on public.lessons to authenticated;

-- A lesson is public only when both it and its series are published and
-- the reader is not in a blocked pair with the owner. The series subquery
-- is itself RLS-filtered, which is consistent: a published series is
-- readable, a draft series only by its owner.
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

create policy "owners can add lessons to their series"
  on public.lessons for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
    and exists (
      select 1 from public.content_series s
      where s.id = series_id
        and s.owner_id = (select auth.uid())
        and s.status <> 'removed'
    )
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
  );

create policy "owners can update their lessons"
  on public.lessons for update
  to authenticated
  using (owner_id = (select auth.uid()) and status <> 'removed')
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
    and exists (
      select 1 from public.content_series s
      where s.id = series_id and s.owner_id = (select auth.uid())
    )
  );

create policy "owners can delete their lessons"
  on public.lessons for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create trigger lessons_set_updated_at
  before update on public.lessons
  for each row execute function public.set_profile_updated_at();

-- Rate-limit note: there is no per-user creation cap in SQL here, matching
-- posts/jobs today. Before public launch, add an app-layer limit (existing
-- src/lib/rateLimit.ts pattern) on series/lesson creation and re-check
-- abuse on Mihni Test with two accounts. Do not invent a cap in RLS that
-- has not been load-tested.

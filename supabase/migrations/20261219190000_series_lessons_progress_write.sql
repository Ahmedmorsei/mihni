-- Series/Lessons CRUD + private progress: align write grants/RLS with the
-- LIVE schema (Mihni Test, verified 2026-12-19). This is a NEW forward
-- migration; no applied migration is edited. Apply on Mihni Test first,
-- run the two-account checks, and only then seek Production approval.
--
-- Live columns this file is written against (guard below fails closed on
-- any mismatch):
--   content_series: id, author_id, title, description, cover_url,
--                   category, status, lessons_count, created_at, updated_at
--   lessons:        id, series_id, author_id, post_id, title, summary,
--                   body, media_url, sort_order, status,
--                   created_at, updated_at
--   lesson_progress: lesson_id, user_id, status, progress_percent,
--                    last_position_seconds, started_at, completed_at
--
-- Rules enforced here (RLS is the enforcement layer; the UI mirrors it):
--   * Only a published profile (profiles.username not null) can create a
--     series/lesson or publish one; drafts stay author-only.
--   * Clients can never set status='removed' (moderation state) and can
--     never edit/re-publish removed content.
--   * lessons_count, started_at and completed_at are NOT client-writable
--     (excluded from grants; progress timestamps are trigger-stamped).
--   * media_url is an official YouTube/Vimeo embed source URL only --
--     no uploaded/re-hosted video, no arbitrary iframe/file URL. The
--     embed URL itself is rebuilt client-side from the validated id.
--   * A lesson's series_id cannot be changed through the API (excluded
--     from the update grant), and post_id may only reference the
--     author's own post.
--   * lesson_progress is private to the learner: select/insert/update/
--     delete only where user_id = auth.uid(), inserts only for lessons
--     the learner can actually see. Completion is a self-reported
--     viewing state; it grants no skill, badge, or trust.
--   * Published content stays hidden from a blocked pair in either
--     direction (pair_blocked, one argument: the other profile id).
--
-- All pre-existing policies on the three tables are dropped and replaced
-- with the exact set below, so no unknown permissive policy survives.
-- No table is created or dropped. The one column added is
-- lesson_progress.started_at if absent: the guard's first live run on
-- Mihni Test (2026-12-19) proved the manually-applied table lacks it
-- while every other expected column exists, so this file creates it
-- (trigger-stamped below, never client-writable) instead of assuming it.

begin;

-- started_at is required by the progress UI/trigger but missing live.
-- Add it before the guard; backfill any pre-existing rows from their
-- completed_at when known, else the migration time, then lock NOT NULL.
alter table public.lesson_progress
  add column if not exists started_at timestamptz;
update public.lesson_progress
  set started_at = coalesce(completed_at, pg_catalog.now())
  where started_at is null;
alter table public.lesson_progress
  alter column started_at set default pg_catalog.now(),
  alter column started_at set not null;

-- Fail before touching grants/policies if this is not the expected schema.
do $$
declare
  missing text;
begin
  select string_agg(expected, ', ') into missing
  from (
    values
      ('content_series.id'), ('content_series.author_id'),
      ('content_series.title'), ('content_series.description'),
      ('content_series.cover_url'), ('content_series.category'),
      ('content_series.status'), ('content_series.lessons_count'),
      ('content_series.created_at'), ('content_series.updated_at'),
      ('lessons.id'), ('lessons.series_id'), ('lessons.author_id'),
      ('lessons.post_id'), ('lessons.title'), ('lessons.summary'),
      ('lessons.body'), ('lessons.media_url'), ('lessons.sort_order'),
      ('lessons.status'), ('lessons.created_at'), ('lessons.updated_at'),
      ('lesson_progress.lesson_id'), ('lesson_progress.user_id'),
      ('lesson_progress.status'), ('lesson_progress.progress_percent'),
      ('lesson_progress.last_position_seconds'),
      ('lesson_progress.started_at'), ('lesson_progress.completed_at'),
      ('profiles.id'), ('profiles.username'),
      ('blocks.blocker_id'), ('blocks.blocked_id'), ('posts.id'),
      ('posts.author_id')
  ) as v(expected)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = split_part(v.expected, '.', 1)
      and c.column_name = split_part(v.expected, '.', 2)
  );
  if missing is not null then
    raise exception 'series/lessons write schema mismatch: %', missing;
  end if;
end
$$;

-- One-argument block helper, created BEFORE any grant/policy referencing
-- it. SECURITY DEFINER because blocks is readable only by the blocker;
-- it answers only about pairs involving the caller.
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
alter table public.lesson_progress enable row level security;

-- Replace every existing policy on the three tables with the set below.
-- Explicitly remove the legacy permissive SELECT policies left by the
-- manual Test application: permissive policies OR together, and those
-- two lacked pair_blocked, so a blocked pair could still read published
-- series/lessons through them.
drop policy if exists "content_series_select_published_or_own" on public.content_series;
drop policy if exists "lessons_select_published_or_own" on public.lessons;
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('content_series', 'lessons', 'lesson_progress')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end
$$;

-- ------------------------------------------------------------ grants
revoke all on public.content_series from anon, authenticated;
grant select (
  id, author_id, title, description, cover_url, category, status,
  lessons_count, created_at, updated_at
) on public.content_series to anon, authenticated;
grant insert (author_id, title, description, cover_url, category, status)
  on public.content_series to authenticated;
grant update (title, description, cover_url, category, status)
  on public.content_series to authenticated;
grant delete on public.content_series to authenticated;

revoke all on public.lessons from anon, authenticated;
grant select (
  id, series_id, author_id, post_id, title, summary, body, media_url,
  sort_order, status, created_at, updated_at
) on public.lessons to anon, authenticated;
grant insert (
  series_id, author_id, post_id, title, summary, body, media_url,
  sort_order, status
) on public.lessons to authenticated;
-- series_id/author_id are absent: a lesson cannot be moved to another
-- series or re-attributed through the API.
grant update (
  post_id, title, summary, body, media_url, sort_order, status
) on public.lessons to authenticated;
grant delete on public.lessons to authenticated;

revoke all on public.lesson_progress from anon, authenticated;
grant select (
  lesson_id, user_id, status, progress_percent, last_position_seconds,
  started_at, completed_at
) on public.lesson_progress to authenticated;
-- started_at/completed_at are absent: trigger-stamped, never client-set.
grant insert (lesson_id, user_id, status, progress_percent, last_position_seconds)
  on public.lesson_progress to authenticated;
grant update (status, progress_percent, last_position_seconds)
  on public.lesson_progress to authenticated;
grant delete on public.lesson_progress to authenticated;

-- ------------------------------------------------------------ series
create policy "published series are readable, drafts are author-only"
  on public.content_series for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (status = 'published' and not public.pair_blocked(author_id))
  );

create policy "published profiles can create series"
  on public.content_series for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and char_length(btrim(title)) between 1 and 120
    and (description is null or char_length(description) <= 1000)
    and char_length(btrim(category)) between 1 and 60
    and (cover_url is null or (cover_url like 'https://%' and char_length(cover_url) <= 500))
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
  );

-- Removed series cannot be edited or re-published through the API.
-- Publishing requires a published profile; unpublishing to draft does not.
create policy "authors can update their series"
  on public.content_series for update
  to authenticated
  using (author_id = (select auth.uid()) and status <> 'removed')
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and char_length(btrim(title)) between 1 and 120
    and (description is null or char_length(description) <= 1000)
    and char_length(btrim(category)) between 1 and 60
    and (cover_url is null or (cover_url like 'https://%' and char_length(cover_url) <= 500))
    and (
      status = 'draft'
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.username is not null
      )
    )
  );

create policy "authors can delete their series"
  on public.content_series for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- ------------------------------------------------------------ lessons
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

create policy "authors can add lessons to their series"
  on public.lessons for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and char_length(btrim(title)) between 1 and 160
    and (summary is null or char_length(summary) <= 500)
    and (body is null or char_length(body) <= 10000)
    and sort_order between 0 and 20000
    -- Official embeds only: canonical YouTube/Vimeo source URL, or a
    -- text-only lesson with a body. Never an arbitrary media/iframe URL.
    and (
      media_url is null
      or media_url ~ '^https://(www\.)?(youtube\.com/(watch\?v=|shorts/|live/|embed/)[A-Za-z0-9_-]{11}|youtu\.be/[A-Za-z0-9_-]{11})(\?.*)?$'
      or media_url ~ '^https://(www\.)?vimeo\.com/[0-9]{6,12}$'
      or media_url ~ '^https://player\.vimeo\.com/video/[0-9]{6,12}$'
    )
    and (media_url is not null or (body is not null and char_length(btrim(body)) > 0))
    and (
      post_id is null
      or exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select auth.uid())
      )
    )
    and exists (
      select 1 from public.content_series s
      where s.id = series_id
        and s.author_id = (select auth.uid())
        and s.status <> 'removed'
    )
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
  );

create policy "authors can update their lessons"
  on public.lessons for update
  to authenticated
  using (author_id = (select auth.uid()) and status <> 'removed')
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and char_length(btrim(title)) between 1 and 160
    and (summary is null or char_length(summary) <= 500)
    and (body is null or char_length(body) <= 10000)
    and sort_order between 0 and 20000
    and (
      media_url is null
      or media_url ~ '^https://(www\.)?(youtube\.com/(watch\?v=|shorts/|live/|embed/)[A-Za-z0-9_-]{11}|youtu\.be/[A-Za-z0-9_-]{11})(\?.*)?$'
      or media_url ~ '^https://(www\.)?vimeo\.com/[0-9]{6,12}$'
      or media_url ~ '^https://player\.vimeo\.com/video/[0-9]{6,12}$'
    )
    and (media_url is not null or (body is not null and char_length(btrim(body)) > 0))
    and (
      post_id is null
      or exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select auth.uid())
      )
    )
    and exists (
      select 1 from public.content_series s
      where s.id = series_id and s.author_id = (select auth.uid())
        and s.status <> 'removed'
    )
    and (
      status = 'draft'
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.username is not null
      )
    )
  );

create policy "authors can delete their lessons"
  on public.lessons for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- ------------------------------------------------------------ progress
create policy "learners read only their own progress"
  on public.lesson_progress for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Progress can only start on a lesson the learner can actually see
-- (published lesson in a published series, no blocked pair) or their
-- own lesson, so draft/removed lesson ids cannot be probed.
create policy "learners record progress on visible lessons"
  on public.lesson_progress for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status in ('started', 'completed')
    and progress_percent between 0 and 100
    and (last_position_seconds is null or last_position_seconds between 0 and 86400)
    and exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and (
          l.author_id = (select auth.uid())
          or (
            l.status = 'published'
            and not public.pair_blocked(l.author_id)
            and exists (
              select 1 from public.content_series s
              where s.id = l.series_id and s.status = 'published'
            )
          )
        )
    )
  );

-- Updating an existing own row stays allowed even if the lesson was
-- later unpublished; the row remains private either way.
create policy "learners update only their own progress"
  on public.lesson_progress for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and status in ('started', 'completed')
    and progress_percent between 0 and 100
    and (last_position_seconds is null or last_position_seconds between 0 and 86400)
  );

create policy "learners can delete their own progress"
  on public.lesson_progress for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------ triggers
-- Server-stamped progress timestamps + status/percent consistency.
create or replace function public.stamp_lesson_progress()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.started_at := pg_catalog.now();
  else
    -- started_at is immutable once recorded.
    new.started_at := old.started_at;
  end if;
  if new.status = 'completed' then
    new.progress_percent := 100;
    if tg_op = 'INSERT' or old.status <> 'completed' or old.completed_at is null then
      new.completed_at := pg_catalog.now();
    else
      new.completed_at := old.completed_at;
    end if;
  else
    new.completed_at := null;
    if new.progress_percent >= 100 then
      new.progress_percent := 99;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_lesson_progress()
  from public, anon, authenticated;

drop trigger if exists lesson_progress_stamp on public.lesson_progress;
create trigger lesson_progress_stamp
  before insert or update on public.lesson_progress
  for each row execute function public.stamp_lesson_progress();

create or replace function public.learning_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.learning_set_updated_at()
  from public, anon, authenticated;

drop trigger if exists content_series_set_updated_at on public.content_series;
create trigger content_series_set_updated_at
  before update on public.content_series
  for each row execute function public.learning_set_updated_at();

drop trigger if exists lessons_set_updated_at on public.lessons;
create trigger lessons_set_updated_at
  before update on public.lessons
  for each row execute function public.learning_set_updated_at();

commit;

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache.
notify pgrst, 'reload schema';

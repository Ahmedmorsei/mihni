-- Repair learning-series creation on the manually-created live schema.
--
-- Evidence (Preview/Mihni Test, 2026-12-22): a published-profile author
-- could open /learn/manage, but every valid draft/published series insert
-- failed. The live content_series/lessons tables were created manually and
-- do not match the repo's original owner_id DDL. Later migrations checked
-- that the author_id columns exist and replaced grants/policies, but never
-- pinned column defaults, nullability, constraints, or lessons_count
-- maintenance. In particular, lessons_count is deliberately absent from
-- the client insert grant and payload, so creation depended on an
-- undocumented live default.
--
-- This forward migration makes the documented live schema deterministic:
-- defaults for server-owned columns, backfilled lessons_count, check
-- constraints matching the client/RLS limits, exact grants/policies for
-- content_series and lessons, updated_at triggers, and a lessons_count
-- maintenance trigger. Apply on Mihni Test first. No Production change is
-- authorized by this file.

begin;

-- Fail closed if this is not the documented author_id schema.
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
      ('profiles.id'), ('profiles.username'),
      ('blocks.blocker_id'), ('blocks.blocked_id'),
      ('posts.id'), ('posts.author_id')
  ) as v(expected)
  where not exists (
    select 1
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = split_part(v.expected, '.', 1)
      and c.column_name = split_part(v.expected, '.', 2)
  );
  if missing is not null then
    raise exception 'series creation schema mismatch: %', missing;
  end if;
end
$$;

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

-- Backfill server-owned values before locking nullability/defaults.
update public.content_series s
set lessons_count = (
  select count(*)::integer
  from public.lessons l
  where l.series_id = s.id
)
where s.lessons_count is null
   or s.lessons_count <> (
     select count(*)::integer
     from public.lessons l
     where l.series_id = s.id
   );

update public.content_series
set category = 'general'
where category is null or btrim(category) = '';

update public.content_series
set status = 'draft'
where status is null;

update public.content_series
set created_at = coalesce(created_at, pg_catalog.now()),
    updated_at = coalesce(updated_at, created_at, pg_catalog.now())
where created_at is null or updated_at is null;

update public.lessons
set status = 'draft'
where status is null;

update public.lessons
set sort_order = 0
where sort_order is null;

update public.lessons
set created_at = coalesce(created_at, pg_catalog.now()),
    updated_at = coalesce(updated_at, created_at, pg_catalog.now())
where created_at is null or updated_at is null;

-- Pin defaults so a valid client insert never depends on manual DDL.
alter table public.content_series
  alter column id set default gen_random_uuid(),
  alter column category set default 'general',
  alter column status set default 'draft',
  alter column lessons_count set default 0,
  alter column created_at set default pg_catalog.now(),
  alter column updated_at set default pg_catalog.now();

alter table public.lessons
  alter column id set default gen_random_uuid(),
  alter column sort_order set default 0,
  alter column status set default 'draft',
  alter column created_at set default pg_catalog.now(),
  alter column updated_at set default pg_catalog.now();

alter table public.content_series
  alter column id set not null,
  alter column author_id set not null,
  alter column title set not null,
  alter column category set not null,
  alter column status set not null,
  alter column lessons_count set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

alter table public.lessons
  alter column id set not null,
  alter column series_id set not null,
  alter column author_id set not null,
  alter column title set not null,
  alter column sort_order set not null,
  alter column status set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

-- Replace only our named checks; unknown manual constraints are left alone
-- unless they conflict with valid data, in which case applying this file
-- fails visibly instead of silently weakening an unknown rule.
alter table public.content_series
  drop constraint if exists content_series_title_length_check,
  drop constraint if exists content_series_description_length_check,
  drop constraint if exists content_series_category_length_check,
  drop constraint if exists content_series_cover_url_check,
  drop constraint if exists content_series_status_check,
  drop constraint if exists content_series_lessons_count_check;

alter table public.content_series
  add constraint content_series_title_length_check
    check (char_length(btrim(title)) between 1 and 120),
  add constraint content_series_description_length_check
    check (description is null or char_length(description) <= 1000),
  add constraint content_series_category_length_check
    check (char_length(btrim(category)) between 1 and 60),
  add constraint content_series_cover_url_check
    check (
      cover_url is null
      or (cover_url like 'https://%' and char_length(cover_url) <= 500)
    ),
  add constraint content_series_status_check
    check (status in ('draft', 'published', 'removed')),
  add constraint content_series_lessons_count_check
    check (lessons_count >= 0);

alter table public.lessons
  drop constraint if exists lessons_title_length_check,
  drop constraint if exists lessons_summary_length_check,
  drop constraint if exists lessons_body_length_check,
  drop constraint if exists lessons_sort_order_check,
  drop constraint if exists lessons_status_check,
  drop constraint if exists lessons_media_url_check;

alter table public.lessons
  add constraint lessons_title_length_check
    check (char_length(btrim(title)) between 1 and 160),
  add constraint lessons_summary_length_check
    check (summary is null or char_length(summary) <= 500),
  add constraint lessons_body_length_check
    check (body is null or char_length(body) <= 10000),
  add constraint lessons_sort_order_check
    check (sort_order between 0 and 20000),
  add constraint lessons_status_check
    check (status in ('draft', 'published', 'removed')),
  add constraint lessons_media_url_check
    check (
      media_url is null
      or media_url ~ '^https://(www\.)?(youtube\.com/(watch\?v=|shorts/|live/|embed/)[A-Za-z0-9_-]{11}|youtu\.be/[A-Za-z0-9_-]{11})(\?.*)?$'
      or media_url ~ '^https://(www\.)?vimeo\.com/[0-9]{6,12}$'
      or media_url ~ '^https://player\.vimeo\.com/video/[0-9]{6,12}$'
    );

alter table public.content_series enable row level security;
alter table public.lessons enable row level security;

-- Re-apply the exact policy surface in case the earlier manual application
-- was partial. This does not widen access: drafts remain author-only,
-- published content remains block-aware, and removed stays moderation-only.
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('content_series', 'lessons')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end
$$;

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
grant update (
  post_id, title, summary, body, media_url, sort_order, status
) on public.lessons to authenticated;
grant delete on public.lessons to authenticated;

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

-- lessons_count is server-owned. Recount from real lesson rows after any
-- insert/delete/move so the stored value cannot drift or block creation.
create or replace function public.maintain_series_lessons_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.content_series s
    set lessons_count = (
      select count(*)::integer from public.lessons l where l.series_id = s.id
    )
    where s.id = new.series_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.content_series s
    set lessons_count = (
      select count(*)::integer from public.lessons l where l.series_id = s.id
    )
    where s.id = old.series_id;
    return old;
  else
    update public.content_series s
    set lessons_count = (
      select count(*)::integer from public.lessons l where l.series_id = s.id
    )
    where s.id in (old.series_id, new.series_id);
    return new;
  end if;
end;
$$;

revoke all on function public.maintain_series_lessons_count()
  from public, anon, authenticated;

drop trigger if exists lessons_maintain_series_count on public.lessons;
create trigger lessons_maintain_series_count
  after insert or delete or update of series_id on public.lessons
  for each row execute function public.maintain_series_lessons_count();

commit;

notify pgrst, 'reload schema';

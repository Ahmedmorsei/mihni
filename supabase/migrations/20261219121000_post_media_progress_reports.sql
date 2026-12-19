-- Phase 1B (Preview / Mihni Test only): post media (carousel images),
-- private lesson progress, and reports for the new content types.
--
-- Depends on 20261219120000_learning_series_lessons.sql.
--
-- post_media: images only in this slice (jpeg/png/webp; no SVG, no GIF,
-- no video upload, no paid transcoding). Alt text is mandatory at the
-- database level, not just in UI. The bucket is PRIVATE: an uploaded file
-- is readable only by its owner until a post_media row links it to a
-- (public) post, so orphan uploads are never publicly reachable. Deleting
-- the post cascades the rows; storage objects must then be deleted by the
-- owner flow / cleanup job (see orphan note at the bottom) because SQL
-- cascade cannot delete storage objects.
--
-- EXIF: SQL cannot strip EXIF. The upload flow MUST re-encode images
-- client-side (canvas) before upload so GPS/device metadata never reaches
-- storage. That flow is not in this slice; do not enable uploads in UI
-- until it exists and is tested.
--
-- lesson_progress: private to the learner. completed_at is stamped by a
-- trigger from the server clock; clients cannot write it. Completion is a
-- self-reported viewing state only -- it grants no skill, badge, or trust.
--
-- Rollback (Test only): drop table public.lesson_progress,
-- public.post_media; delete bucket 'post-media'; restore the previous
-- reports checks/policy from 20261130160000_safety.sql.

-- ---------------------------------------------------------------- media
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-media', 'post-media', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create table public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique
    check (char_length(storage_path) between 1 and 300),
  alt_text text not null
    check (char_length(btrim(alt_text)) between 1 and 300),
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer not null check (byte_size between 1 and 5242880),
  width integer check (width is null or width between 1 and 8000),
  height integer check (height is null or height between 1 and 8000),
  position integer not null check (position between 0 and 9),
  created_at timestamptz not null default now(),
  constraint post_media_post_position_unique
    unique (post_id, position) deferrable initially deferred
);

create index post_media_post_idx on public.post_media (post_id, position);

alter table public.post_media enable row level security;

revoke all on public.post_media from anon, authenticated;
grant select (
  id, post_id, owner_id, storage_path, alt_text, mime_type, byte_size,
  width, height, position, created_at
) on public.post_media to anon, authenticated;
grant insert (
  post_id, owner_id, storage_path, alt_text, mime_type, byte_size,
  width, height, position
) on public.post_media to authenticated;
grant update (alt_text, position) on public.post_media to authenticated;
grant delete on public.post_media to authenticated;

-- Posts have no visibility column: they are public while their author
-- profile is published. Media therefore requires the linked post and a
-- published author, and is hidden from a blocked pair for signed-in
-- readers; the owner always sees their own rows.
create policy "post media is readable with its post"
  on public.post_media for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      not public.pair_blocked(owner_id)
      and exists (
        select 1
        from public.posts p
        join public.profiles author on author.id = p.author_id
        where p.id = post_id
          and p.author_id = owner_id
          and author.username is not null
      )
    )
  );

create policy "post authors can attach media"
  on public.post_media for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    -- The object must live under the caller's own storage prefix and the
    -- post must be theirs; neither can be borrowed from another user.
    and storage_path like (select auth.uid())::text || '/%'
    and exists (
      select 1
      from public.posts p
      join public.profiles author on author.id = p.author_id
      where p.id = post_id
        and p.author_id = (select auth.uid())
        and author.username is not null
    )
  );

create policy "owners can update media alt text and order"
  on public.post_media for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners can delete their media rows"
  on public.post_media for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- Path convention: {owner_id}/{post_id}/{uuid}.{ext}
create policy "owners can upload post media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Public read only for objects linked to a post by a published author,
-- matching the post_media row policy (including block enforcement).
-- Unlinked/orphan objects stay owner-only.
create policy "linked post media is readable"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'post-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.post_media m
        join public.posts p on p.id = m.post_id
        join public.profiles author on author.id = p.author_id
        where m.storage_path = name
          and p.author_id = m.owner_id
          and author.username is not null
          and not public.pair_blocked(m.owner_id)
      )
    )
  );

create policy "owners can delete post media objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- No update policy: media objects are immutable; replace = delete + upload.

-- ------------------------------------------------------------- progress
create table public.lesson_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position_seconds integer not null default 0
    check (position_seconds between 0 and 86400),
  completed boolean not null default false,
  -- Server-stamped by trigger below; not in any client grant.
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.lesson_progress enable row level security;

revoke all on public.lesson_progress from anon, authenticated;
grant select (user_id, lesson_id, position_seconds, completed, completed_at, updated_at)
  on public.lesson_progress to authenticated;
grant insert (user_id, lesson_id, position_seconds, completed)
  on public.lesson_progress to authenticated;
grant update (position_seconds, completed) on public.lesson_progress to authenticated;
grant delete on public.lesson_progress to authenticated;

create policy "learners read only their own progress"
  on public.lesson_progress for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Progress can only be recorded for a lesson the learner can actually
-- see (published lesson in a published series, no blocked pair), or for
-- their own lesson. The lessons subquery is RLS-filtered, so visibility
-- is enforced by the lessons select policy itself.
create policy "learners record progress on visible lessons"
  on public.lesson_progress for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.lessons l where l.id = lesson_id)
  );

create policy "learners update only their own progress"
  on public.lesson_progress for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "learners can delete their own progress"
  on public.lesson_progress for delete
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.stamp_lesson_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.completed and (tg_op = 'INSERT' or not old.completed) then
    new.completed_at := pg_catalog.now();
  elsif not new.completed then
    new.completed_at := null;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.stamp_lesson_completion()
  from public, anon, authenticated;

create trigger lesson_progress_stamp
  before insert or update on public.lesson_progress
  for each row execute function public.stamp_lesson_completion();

-- -------------------------------------------------------------- reports
-- Extend report targets/reasons for learning content. The original check
-- constraints are unnamed in 20261130160000_safety.sql, so locate and drop
-- them by definition instead of guessing names.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.reports'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) like '%target_type%'
        or pg_get_constraintdef(oid) like '%reason%'
      )
  loop
    execute format('alter table public.reports drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.reports
  add constraint reports_target_type_check check (
    target_type in (
      'profile', 'post', 'job', 'service', 'request',
      'series', 'lesson', 'post_media'
    )
  ),
  add constraint reports_reason_check check (
    reason in ('spam', 'abuse', 'fake', 'copyright', 'other')
  );

-- One report per user per target: basic anti-spam, and it makes report
-- counts meaningful. Pre-check on Mihni Test before applying:
--   select reporter_id, target_type, target_id, count(*)
--   from public.reports group by 1,2,3 having count(*) > 1;
create unique index reports_one_per_user_target_idx
  on public.reports (reporter_id, target_type, target_id);

-- The target must exist and be visible to the reporter (RLS-filtered
-- subqueries), so reports cannot be filed against draft/removed/hidden
-- content or invented ids. Moderation fields stay out of client grants:
-- review still happens manually outside the API.
drop policy "users can report as themselves" on public.reports;
create policy "users can report visible targets as themselves"
  on public.reports for insert
  to authenticated
  with check (
    reporter_id = (select auth.uid())
    and case target_type
      when 'profile' then exists (
        select 1 from public.profiles p
        where p.id = target_id and p.username is not null
      )
      when 'post' then exists (
        select 1
        from public.posts p
        join public.profiles author on author.id = p.author_id
        where p.id = target_id
          and author.username is not null
          and not public.pair_blocked(p.author_id)
      )
      when 'series' then exists (
        select 1 from public.content_series s where s.id = target_id
      )
      when 'lesson' then exists (
        select 1 from public.lessons l where l.id = target_id
      )
      when 'post_media' then exists (
        select 1
        from public.post_media m
        join public.posts p on p.id = m.post_id
        join public.profiles author on author.id = p.author_id
        where m.id = target_id
          and p.author_id = m.owner_id
          and author.username is not null
          and not public.pair_blocked(m.owner_id)
      )
      -- job/service/request keep the previous behaviour in this slice;
      -- tightening them needs their visibility rules reviewed separately.
      else true
    end
  );

-- Notifications are intentionally NOT extended here: there is no follow
-- graph yet, so a 'lesson_published' notification would have no honest
-- recipient. Add it with follows (Phase 1D), trigger-written only.
--
-- Orphan cleanup note: storage objects whose post_media row was deleted
-- (or never created) remain owner-only and invisible, but still consume
-- quota. Before public launch add a scheduled cleanup (server-side, not
-- client) deleting post-media objects older than 24h with no matching
-- post_media.storage_path, and delete objects together with post deletion
-- in the app flow. Rate limits: cap media attach + progress writes in the
-- app layer (src/lib/rateLimit.ts pattern); progress writes should be
-- throttled client-side to at most one per few seconds per lesson.

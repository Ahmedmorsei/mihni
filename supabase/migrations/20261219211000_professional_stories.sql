-- Professional Stories (Preview / Mihni Test only): familiar 24-hour
-- image/text stories on the home feed.
--
-- Apply after 20261219210000_profile_cover_follow_lists.sql.
--
-- Security shape (mirrors post_media / social slices):
-- * A story lives exactly 24 hours. created_at/expires_at are stamped
--   by a BEFORE INSERT trigger from the server clock and are not in any
--   client grant, so a client cannot extend a story. After expiry the
--   row and its storage object are unreadable to everyone except the
--   owner (who may still delete them); expired content is never served
--   again. Physical cleanup of expired rows/objects is an owner/cron
--   concern (SQL cascade cannot delete storage objects) -- unreadable
--   orphans are owner-only, never public.
-- * Images only (jpeg/png/webp, 5 MiB, no SVG/GIF/video). The bucket
--   is PRIVATE and display goes through short-lived signed URLs minted
--   under storage RLS. Alt text is mandatory at the database level.
--   EXIF: the upload flow re-encodes client-side (canvas, same helper
--   as post media) before upload, so GPS/device metadata never reaches
--   storage; the original bytes are never uploaded.
-- * Text stories carry a pastel background key from a fixed palette;
--   no client-supplied CSS/colors.
-- * Visibility: active story + published author profile + viewer not
--   in a blocked pair with the author (public.pair_blocked). Blocking
--   therefore hides stories in both directions immediately.
-- * Stories are immutable: there is no UPDATE grant or policy. Replace
--   = delete + publish again. Only the owner can delete.
-- * Reports gain the 'story' target: the story must be active,
--   visible to the reporter, and not the reporter's own.
-- * Write rate limit in the database: 30 stories/day per author
--   (public.enforce_rate_limit from 20261219193000).
-- * No view counts, no seen-by list, no counters of any kind in v1:
--   nothing here can be forged into a trust signal.
--
-- Rollback (Test only): drop table public.stories; drop functions
-- public.stamp_story_expiry(), public.story_object_exists(text); delete bucket 'story-media'; restore
-- the reports constraint/policy from 20261219193000.

begin;

do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.blocks') is null
     or to_regclass('public.reports') is null
     or to_regprocedure('public.pair_blocked(uuid)') is null
     or to_regprocedure('public.profile_is_published(uuid)') is null
     or to_regprocedure('public.enforce_rate_limit()') is null then
    raise exception 'stories schema mismatch: apply earlier migrations first';
  end if;
end
$$;

-- ---------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'story-media', 'story-media', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ----------------------------------------------------------------- table
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('image', 'text')),
  -- Text body for kind='text' (required), optional caption for images.
  body text check (body is null or char_length(btrim(body)) between 1 and 280),
  storage_path text unique
    check (storage_path is null or char_length(storage_path) between 1 and 300),
  alt_text text
    check (alt_text is null or char_length(btrim(alt_text)) between 1 and 300),
  mime_type text
    check (mime_type is null or mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer check (byte_size is null or byte_size between 1 and 5242880),
  width integer check (width is null or width between 1 and 8000),
  height integer check (height is null or height between 1 and 8000),
  background text not null default 'sky'
    check (background in ('sky', 'cream', 'mint', 'lavender', 'pink')),
  -- Server-stamped by trigger below; not in any client grant.
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint stories_shape_check check (
    (kind = 'text'
      and body is not null
      and storage_path is null
      and alt_text is null
      and mime_type is null
      and byte_size is null)
    or
    (kind = 'image'
      and storage_path is not null
      and alt_text is not null
      and mime_type is not null
      and byte_size is not null)
  ),
  constraint stories_lifetime_check
    check (expires_at = created_at + interval '24 hours')
);

create index stories_active_idx
  on public.stories (expires_at, created_at desc);
create index stories_author_created_idx
  on public.stories (author_id, created_at desc);

alter table public.stories enable row level security;

revoke all on public.stories from anon, authenticated;
grant select (
  id, author_id, kind, body, storage_path, alt_text, mime_type,
  byte_size, width, height, background, created_at, expires_at
) on public.stories to anon, authenticated;
grant insert (
  author_id, kind, body, storage_path, alt_text, mime_type, byte_size,
  width, height, background
) on public.stories to authenticated;
-- No update grant: stories are immutable.
grant delete on public.stories to authenticated;

-- Active stories of published authors, hidden from blocked pairs.
-- The owner can always read (and therefore delete) their own rows,
-- including after expiry, for cleanup.
create policy "active stories are readable"
  on public.stories for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (
      expires_at > now()
      and not public.pair_blocked(author_id)
      and exists (
        select 1 from public.profiles author
        where author.id = author_id
          and author.username is not null
      )
    )
  );

-- Existence check for the insert policy below. SECURITY DEFINER so it
-- does not re-enter storage.objects RLS (whose select policy reads
-- public.stories -- a direct subquery here would risk RLS recursion).
-- It only ever answers for objects under the caller's own prefix.
create or replace function public.story_object_exists(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_path like (select auth.uid())::text || '/%'
     and exists (
       select 1 from storage.objects o
       where o.bucket_id = 'story-media'
         and o.name = p_path
     );
$$;

revoke all on function public.story_object_exists(text) from public, anon;
grant execute on function public.story_object_exists(text) to authenticated;

create policy "published profiles can publish stories"
  on public.stories for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.profiles author
      where author.id = (select auth.uid())
        and author.username is not null
    )
    and (
      kind = 'text'
      or (
        -- The object must live under the caller's own storage prefix
        -- and must already exist: no borrowed or dangling paths.
        public.story_object_exists(storage_path)
      )
    )
  );

create policy "authors can delete their stories"
  on public.stories for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- Server clock owns the lifetime: whatever the client sends (it has no
-- grant for these columns anyway), a story is born now and dies in
-- exactly 24 hours.
create or replace function public.stamp_story_expiry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := pg_catalog.now();
  new.expires_at := new.created_at + interval '24 hours';
  return new;
end;
$$;

revoke all on function public.stamp_story_expiry()
  from public, anon, authenticated;

drop trigger if exists stories_stamp_expiry on public.stories;
create trigger stories_stamp_expiry
  before insert on public.stories
  for each row execute function public.stamp_story_expiry();

drop trigger if exists stories_rate_limit on public.stories;
create trigger stories_rate_limit
  before insert on public.stories
  for each row execute function public.enforce_rate_limit('author_id', '30', '86400');

-- --------------------------------------------------------------- storage
-- Path convention: {author_id}/{uuid}.{ext}
create policy "authors can upload story media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'story-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Readable only while linked to an ACTIVE story by a published author
-- (including block enforcement), matching the stories row policy.
-- Unlinked/orphan and expired objects stay owner-only, so a signed URL
-- cannot be minted for them after expiry.
create policy "linked active story media is readable"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'story-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.stories s
        join public.profiles author on author.id = s.author_id
        where s.storage_path = name
          and s.expires_at > now()
          and author.username is not null
          and not public.pair_blocked(s.author_id)
      )
    )
  );

create policy "authors can delete story media objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'story-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- No update policy: story objects are immutable; replace = delete + upload.

-- --------------------------------------------------------------- reports
-- Extend target types with 'story'. The constraint name is located by
-- definition (as in 20261219121000 / 20261219193000), not guessed.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.reports'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%target_type%'
  loop
    execute format('alter table public.reports drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.reports
  add constraint reports_target_type_check check (
    target_type in (
      'profile', 'post', 'job', 'service', 'request',
      'series', 'lesson', 'post_media', 'comment', 'quiz', 'poll',
      'story'
    )
  );

-- Same visible-target rule as 20261219193000, plus 'story': active,
-- published author, not a blocked pair, and not the reporter's own.
-- Sweep every legacy INSERT policy on reports first (permissive
-- policies OR together; a manually named one would bypass the rule).
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'reports' and cmd in ('INSERT', 'ALL')
  loop
    execute format('drop policy %I on public.reports', pol.policyname);
  end loop;
end;
$$;
create policy "users can report visible targets as themselves"
  on public.reports for insert
  to authenticated
  with check (
    reporter_id = (select auth.uid())
    and case target_type
      -- Definer helper: profiles are mutually hidden across a block,
      -- but reporting the blocker must remain possible.
      when 'profile' then public.profile_is_published(target_id)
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
      when 'comment' then exists (
        select 1 from public.post_comments c
        where c.id = target_id
          and c.author_id <> (select auth.uid())
      )
      when 'quiz' then exists (
        select 1 from public.quizzes q
        where q.id = target_id
          and q.owner_id <> (select auth.uid())
      )
      when 'poll' then exists (
        select 1 from public.polls p
        where p.id = target_id
          and p.owner_id <> (select auth.uid())
      )
      when 'story' then exists (
        select 1
        from public.stories s
        join public.profiles author on author.id = s.author_id
        where s.id = target_id
          and s.author_id <> (select auth.uid())
          and s.expires_at > now()
          and author.username is not null
          and not public.pair_blocked(s.author_id)
      )
      -- job/service/request keep the previous behaviour in this slice.
      else true
    end
  );

commit;

notify pgrst, 'reload schema';

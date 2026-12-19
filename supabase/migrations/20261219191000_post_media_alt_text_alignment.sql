-- Post media alignment for the LIVE post_media shape (Mihni Test first;
-- never apply to Production without the usual Test + two-account gate).
--
-- Live columns confirmed by the failed first apply on 2026-12-19:
--   post_id, owner_id, storage_path, mime_type, byte_size, width, height,
--   sort_order, alt_text
-- duration_seconds is absent live, so this file adds it before the
-- preflight guard. The ordering column is sort_order
-- (not the `position` name used by the earlier repo-only draft
-- 20261219121000). Bucket `post-media` is private, 5 MiB, jpeg/png/webp.
--
-- What this migration does, idempotently and fail-closed:
--   1. Preflight: expected tables/columns/types exist, no duplicate
--      storage_path or (post_id, sort_order), no unexpected NOT NULL
--      column without a default that the client is not granted to fill,
--      and no combined storage policy mentioning both post-media and
--      another bucket (dropping it would break that bucket).
--   2. Adds alt_text. Existing rows keep NULL (no fabricated
--      descriptions); a NOT VALID check makes alt text mandatory for
--      every new/updated row immediately. After owners backfill legacy
--      rows, validate it:
--        alter table public.post_media
--          validate constraint post_media_alt_text_required_1919;
--      then optionally set alt_text NOT NULL in a follow-up.
--   3. Aligns bucket limits, column grants, RLS, and storage policies:
--      owner-only write/delete under {owner_id}/{post_id}/..., read only
--      with a published author's post, blocked pairs hidden both ways,
--      orphan objects owner-only. Objects are immutable (no update).
--   4. duration_seconds gets a null default and is NOT granted for
--      insert/update: this slice is images only, clients cannot claim a
--      video duration.
--
-- Rollback (Test only): drop the four post_media policies and three
-- storage policies created here, drop constraints *_1919 and the two
-- unique indexes, revoke the grants below, and drop column alt_text
-- only if no client has written it yet.

begin;

-- Live Mihni Test lacks duration_seconds (proved by the guard's first
-- run on 2026-12-19). Add it before the guard; existing image rows stay
-- NULL. Clients receive no insert/update grant for it below.
do $$
begin
  if to_regclass('public.post_media') is null then
    raise exception 'post_media alignment: expected table missing';
  end if;
end
$$;

alter table public.post_media
  add column if not exists duration_seconds integer
  check (duration_seconds is null or duration_seconds between 1 and 86400);

-- ------------------------------------------------------------- preflight
do $$
declare
  v_missing text;
  v_unfillable text;
begin
  if to_regclass('public.post_media') is null
     or to_regclass('public.posts') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.blocks') is null
     or to_regclass('storage.buckets') is null
     or to_regclass('storage.objects') is null then
    raise exception 'post_media alignment: expected table missing';
  end if;

  select string_agg(expected, ', ') into v_missing
  from unnest(array[
    'post_id', 'owner_id', 'storage_path', 'mime_type', 'byte_size',
    'width', 'height', 'duration_seconds', 'sort_order'
  ]) as expected
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'post_media'
      and c.column_name = expected
  );
  if v_missing is not null then
    raise exception 'post_media alignment: live columns missing: %', v_missing;
  end if;

  if exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'post_media'
      and (
        (c.column_name in ('post_id', 'owner_id') and c.data_type <> 'uuid')
        or (c.column_name in ('storage_path', 'mime_type') and c.data_type <> 'text')
        or (c.column_name = 'alt_text' and c.data_type <> 'text')
        or (c.column_name in ('byte_size', 'width', 'height', 'sort_order')
            and c.data_type not in ('smallint', 'integer', 'bigint'))
        or (c.column_name = 'duration_seconds'
            and c.data_type not in ('smallint', 'integer', 'bigint', 'numeric'))
      )
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'posts'
      and column_name = 'author_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'username'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'blocks'
      and column_name = 'blocker_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'blocks'
      and column_name = 'blocked_id'
  ) then
    raise exception 'post_media alignment: schema type mismatch';
  end if;

  -- Any NOT NULL column without a default must be one the client is
  -- granted to insert below (duration_seconds is fixed by this file).
  select string_agg(c.column_name, ', ') into v_unfillable
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'post_media'
    and c.is_nullable = 'NO'
    and c.column_default is null
    and c.is_identity = 'NO'
    and c.column_name not in (
      'post_id', 'owner_id', 'storage_path', 'alt_text', 'mime_type',
      'byte_size', 'width', 'height', 'duration_seconds', 'sort_order'
    );
  if v_unfillable is not null then
    raise exception 'post_media alignment: unfillable NOT NULL columns: %',
      v_unfillable;
  end if;

  if exists (
    select 1 from public.post_media
    group by storage_path having count(*) > 1
  ) or exists (
    select 1 from public.post_media
    group by post_id, sort_order having count(*) > 1
  ) then
    raise exception 'post_media alignment: duplicate storage_path or (post_id, sort_order); resolve before applying';
  end if;

  if exists (
    select 1 from public.post_media m
    where not exists (select 1 from public.posts p where p.id = m.post_id)
       or not exists (select 1 from public.profiles pr where pr.id = m.owner_id)
  ) then
    raise exception 'post_media alignment: orphan rows reference missing post/owner; resolve before applying';
  end if;

  -- Refuse to drop a storage policy that also governs another bucket.
  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and coalesce(qual, '') || coalesce(with_check, '') like '%post-media%'
      and coalesce(qual, '') || coalesce(with_check, '') like '%avatars%'
  ) then
    raise exception 'post_media alignment: combined storage policy mentions post-media and avatars; split it manually first';
  end if;
end
$$;

-- ---------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-media', 'post-media', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- --------------------------------------------------------------- columns
alter table public.post_media
  add column if not exists alt_text text;

comment on column public.post_media.alt_text is
  'Author-written image description. Mandatory for new rows (check constraint); NULL only on rows predating 20261219191000.';

-- Images have no duration; make the column safely omittable by clients.
alter table public.post_media
  alter column duration_seconds drop not null,
  alter column duration_seconds set default null;

-- Check constraints are NOT VALID: enforced for new/updated rows at once,
-- without scanning or rejecting legacy rows that predate the limits.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select * from (values
      ('post_media_alt_text_required_1919',
       'alt_text is not null and char_length(btrim(alt_text)) between 1 and 300'),
      ('post_media_mime_type_1919',
       'mime_type in (''image/jpeg'', ''image/png'', ''image/webp'')'),
      ('post_media_byte_size_1919',
       'byte_size between 1 and 5242880'),
      ('post_media_sort_order_1919',
       'sort_order between 0 and 9'),
      ('post_media_dimensions_1919',
       '(width is null or width between 1 and 8000) and (height is null or height between 1 and 8000)'),
      ('post_media_storage_path_1919',
       'char_length(storage_path) between 1 and 300'),
      ('post_media_duration_seconds_1919',
       'duration_seconds is null or duration_seconds between 1 and 86400')
    ) as t (name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.post_media'::regclass
        and conname = v_constraint.name
    ) then
      execute format(
        'alter table public.post_media add constraint %I check (%s) not valid',
        v_constraint.name, v_constraint.definition
      );
    end if;
  end loop;
end
$$;

-- Foreign keys must cascade: deleting a post (or profile) removes its
-- media rows; storage objects are removed by the app flow first. Replace
-- any existing single-column FK on post_id/owner_id that does not cascade
-- (orphans were rejected in preflight, so re-adding cannot fail on data).
do $$
declare
  v_fk record;
begin
  for v_fk in
    select c.conname, a.attname as column_name, c.confdeltype
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.post_media'::regclass
      and c.contype = 'f'
      and array_length(c.conkey, 1) = 1
      and a.attname in ('post_id', 'owner_id')
  loop
    if v_fk.confdeltype <> 'c' then
      execute format('alter table public.post_media drop constraint %I', v_fk.conname);
    end if;
  end loop;
  if not exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.post_media'::regclass and c.contype = 'f'
      and a.attname = 'post_id'
  ) then
    alter table public.post_media
      add constraint post_media_post_id_fk_1919
      foreign key (post_id) references public.posts (id) on delete cascade;
  end if;
  if not exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.post_media'::regclass and c.contype = 'f'
      and a.attname = 'owner_id'
  ) then
    alter table public.post_media
      add constraint post_media_owner_id_fk_1919
      foreign key (owner_id) references public.profiles (id) on delete cascade;
  end if;
end
$$;

create unique index if not exists post_media_storage_path_uidx
  on public.post_media (storage_path);
create unique index if not exists post_media_post_sort_uidx
  on public.post_media (post_id, sort_order);
create index if not exists post_media_owner_idx
  on public.post_media (owner_id);

-- ------------------------------------------------------------ block helper
-- One argument only: the other profile. Caller comes from auth.uid().
-- SECURITY DEFINER because blocks is readable only by the blocker; the
-- function returns one boolean and exposes no block rows.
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

-- ----------------------------------------------------------------- grants
alter table public.post_media enable row level security;

revoke all on public.post_media from public, anon, authenticated;
grant select (
  post_id, owner_id, storage_path, alt_text, mime_type, byte_size,
  width, height, duration_seconds, sort_order
) on public.post_media to anon, authenticated;
grant insert (
  post_id, owner_id, storage_path, alt_text, mime_type, byte_size,
  width, height, sort_order
) on public.post_media to authenticated;
grant update (alt_text, sort_order) on public.post_media to authenticated;
grant delete on public.post_media to authenticated;

-- id / created_at are not part of the confirmed live column list; grant
-- read access only if they actually exist, never assume them.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'post_media'
      and column_name = 'id'
  ) then
    execute 'grant select (id) on public.post_media to anon, authenticated';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'post_media'
      and column_name = 'created_at'
  ) then
    execute 'grant select (created_at) on public.post_media to anon, authenticated';
  end if;
end
$$;

-- -------------------------------------------------------------------- RLS
-- Replace whatever post_media policies exist live with the aligned set;
-- permissive policies OR together, so leaving an unknown one in place
-- would silently widen access.
do $$
declare
  v_policy record;
begin
  for v_policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'post_media'
  loop
    execute format('drop policy %I on public.post_media', v_policy.policyname);
  end loop;
  for v_policy in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and coalesce(qual, '') || coalesce(with_check, '') like '%post-media%'
  loop
    execute format('drop policy %I on storage.objects', v_policy.policyname);
  end loop;
end
$$;

-- Posts are public while their author profile is published (username set).
-- Media follows its post, is hidden from a blocked pair in both
-- directions, and the owner always sees their own rows.
create policy "post media readable with published post"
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
    and storage_path like
      (select auth.uid())::text || '/' || post_id::text || '/%'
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

-- ---------------------------------------------------------------- storage
-- Path convention: {owner_id}/{post_id}/{uuid}.{jpg|png|webp}
create policy "owners can upload post media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] is not null
  );

-- Private bucket: reads happen through signed URLs, which still pass
-- this policy. Unlinked/orphan objects stay owner-only; linked objects
-- follow the same published-author + block rules as the row.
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

commit;

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache.
notify pgrst, 'reload schema';

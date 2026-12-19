-- Profile cover + follow lists + post visibility tightening
-- (Preview / Mihni Test only; additive, no data rewrite).
--
-- * profiles.cover_url: nullable, https-only, length-capped. Public
--   SELECT follows the existing published-profile RLS policy; UPDATE
--   is column-granted to authenticated and row-limited by the
--   existing own-profile policy. The cover image itself lives in the
--   existing public `avatars` bucket under the owner's folder
--   (`<uid>/cover.<ext>`), which the existing storage policies
--   already scope to the owner — no new bucket or storage policy.
-- * profile_follow_list(): follows rows are only readable by the
--   edge participants, so public follower/following lists need this
--   definer RPC. It returns published profiles only, excludes anyone
--   in a blocked pair with the caller, and refuses unpublished
--   targets (except the caller themself). Page size is clamped.
-- * profiles SELECT: published profiles are hidden across a blocked
--   pair in both directions (mutual hide, the familiar social rule),
--   so Discover/Explore/profile pages cannot surface a blocker or a
--   blocked account. The owner always reads their own row, and the
--   Settings blocked list keeps an unnamed unblock row. Reporting a
--   blocker stays possible through profile_is_published() below.
-- * posts SELECT: the original permissive policy let anyone read
--   posts by unpublished authors and across blocked pairs (the app
--   filtered, the database did not). Replace every SELECT/ALL policy
--   on posts with: own posts, or published-author posts outside a
--   blocked pair — the same rule post_is_visible() already encodes
--   for social features.
--
-- Rollback (Test only): drop function profile_follow_list(uuid, text,
-- integer, integer); alter table profiles drop column cover_url;
-- restore the posts select policy from 20261130120000 if ever needed.

begin;

do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.posts') is null
     or to_regclass('public.follows') is null
     or to_regclass('public.blocks') is null
     or to_regprocedure('public.pair_blocked(uuid)') is null then
    raise exception 'profile cover/follow-list schema mismatch: apply earlier migrations first';
  end if;
end
$$;

-- ------------------------------------------------------------------ cover
alter table public.profiles
  add column if not exists cover_url text;

alter table public.profiles
  drop constraint if exists profiles_cover_url_check;
alter table public.profiles
  add constraint profiles_cover_url_check
  check (
    cover_url is null
    or (char_length(cover_url) <= 2048 and cover_url ~ '^https://')
  );

grant select (cover_url) on public.profiles to anon, authenticated;
grant update (cover_url) on public.profiles to authenticated;

-- ------------------------------------------------------------- follow list
create or replace function public.profile_follow_list(
  p_profile_id uuid,
  p_kind text,
  p_limit integer default 30,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if p_kind not in ('followers', 'following') then
    raise exception 'invalid_follow_list_kind' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_profile_id
      and (p.username is not null or p.id = v_uid)
  ) or public.pair_blocked(p_profile_id) then
    -- Unpublished, missing, and blocked-pair targets are
    -- indistinguishable: no social-graph leak across a block.
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(entry order by entry_created_at desc)
    from (
      select
        jsonb_build_object(
          'id', other.id,
          'full_name', other.full_name,
          'username', other.username,
          'avatar_url', other.avatar_url,
          'headline', other.headline
        ) as entry,
        f.created_at as entry_created_at
      from public.follows f
      join public.profiles other
        on other.id = case
             when p_kind = 'followers' then f.follower_id
             else f.followee_id
           end
      where (case
               when p_kind = 'followers' then f.followee_id
               else f.follower_id
             end) = p_profile_id
        and other.username is not null
        and not public.pair_blocked(other.id)
      order by f.created_at desc
      limit v_limit offset v_offset
    ) page
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.profile_follow_list(uuid, text, integer, integer)
  from public;
grant execute on function public.profile_follow_list(uuid, text, integer, integer)
  to anon, authenticated;

-- ------------------------------------------------------- posts visibility
-- Sweep every legacy SELECT/ALL policy on posts (permissive policies
-- OR together; a manually named one would bypass the rule below).
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'posts' and cmd in ('SELECT', 'ALL')
  loop
    execute format('drop policy %I on public.posts', pol.policyname);
  end loop;
end;
$$;

create policy "published authors' posts are readable"
  on public.posts for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (
      exists (
        select 1 from public.profiles author
        where author.id = posts.author_id
          and author.username is not null
      )
      and not public.pair_blocked(author_id)
    )
  );

-- ------------------------------------------------------- profiles visibility
-- Sweep every legacy SELECT/ALL policy on profiles (the own-row and
-- published policies OR together; either alone would bypass the
-- blocked-pair rule), then recreate one combined rule.
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and cmd in ('SELECT', 'ALL')
  loop
    execute format('drop policy %I on public.profiles', pol.policyname);
  end loop;
end;
$$;

create policy "own or published unblocked profiles are readable"
  on public.profiles for select
  to anon, authenticated
  using (
    id = (select auth.uid())
    or (username is not null and not public.pair_blocked(id))
  );

-- Published check that survives the mutual hide above, so a blocked
-- user can still report the blocker (reports policy in 20261219211000).
-- Reveals only the already-public fact that a profile is published.
create or replace function public.profile_is_published(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_profile_id and p.username is not null
  );
$$;

revoke all on function public.profile_is_published(uuid) from public;
grant execute on function public.profile_is_published(uuid)
  to anon, authenticated;

commit;

notify pgrst, 'reload schema';

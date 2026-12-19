-- Social graph v1 (Preview / Mihni Test only): post reactions,
-- comments, saves, and follows, with block/report/rate-limit rules.
--
-- Security shape:
-- * No stored counters anywhere. Counts come from aggregate RPCs over
--   real rows (post_social_counts / profile_follow_counts), so they
--   cannot be forged by editing a number.
-- * Reactions and follows are not publicly listable in v1: a user reads
--   only their own reaction rows and follow rows they take part in.
--   Everyone else sees aggregates only. Saves are private to the saver.
-- * Comments are public when published, the commenter and the post
--   author are published profiles, and neither is in a blocked pair
--   with the viewer. The post author can delete comments on their post
--   (moderation) but cannot edit them.
-- * One reaction per user per post (PK), no self-reactions, one follow
--   edge per pair, no self-follows. Blocking removes follow edges in
--   both directions; reactions/comments/saves stay stored but are
--   hidden from the blocked pair by RLS.
-- * Write rate limits are enforced in the database (triggers below),
--   not only in the app: comments 10/10min, reactions 60/hour,
--   follows 60/hour, saves 120/hour, reports 20/day per user.
-- * Reports gain comment/quiz/poll targets; the target must be visible
--   to the reporter (RLS-filtered) and cannot be the reporter's own.
--
-- Notifications are intentionally NOT extended in this slice: adding
-- follow/comment/reaction notifications needs its own design (trigger-
-- written only, deduplication, block checks) and must not ship half-
-- done. No notification is promised by this migration or its UI.
--
-- Rollback (Test only): drop tables post_reactions, post_comments,
-- post_saves, follows; drop functions post_social_counts,
-- profile_follow_counts, post_is_visible, enforce_rate_limit,
-- remove_follows_on_block; restore the reports policy/constraint from
-- 20261219121000 if needed.

begin;

do $$
begin
  if to_regclass('public.posts') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.blocks') is null
     or to_regclass('public.reports') is null
     or to_regclass('public.post_media') is null
     or to_regclass('public.content_series') is null
     or to_regclass('public.lessons') is null
     or to_regclass('public.quizzes') is null
     or to_regclass('public.polls') is null
     or to_regprocedure('public.pair_blocked(uuid)') is null then
    raise exception 'social schema mismatch: apply earlier migrations first';
  end if;
end
$$;

-- A post is socially visible when its author is a published profile and
-- the viewer is not in a blocked pair with the author. Boolean only.
create or replace function public.post_is_visible(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.posts p
    join public.profiles author on author.id = p.author_id
    where p.id = p_post_id
      and author.username is not null
      and not public.pair_blocked(p.author_id)
  );
$$;

revoke all on function public.post_is_visible(uuid) from public;
grant execute on function public.post_is_visible(uuid) to anon, authenticated;

-- Generic BEFORE INSERT rate limit. Trigger args: user column, max rows,
-- window seconds. SECURITY DEFINER so the count is not distorted by the
-- caller's RLS visibility; it only ever counts the inserting user's rows.
create or replace function public.enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_col text := tg_argv[0];
  v_max integer := tg_argv[1]::integer;
  v_window integer := tg_argv[2]::integer;
  v_user uuid := (to_jsonb(new) ->> v_user_col)::uuid;
  v_count bigint;
begin
  execute format(
    'select count(*) from %I.%I where %I = $1 and created_at > now() - make_interval(secs => $2)',
    tg_table_schema, tg_table_name, v_user_col
  ) into v_count using v_user, v_window;
  if v_count >= v_max then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_rate_limit() from public, anon, authenticated;

-- ------------------------------------------------------------- reactions
create table public.post_reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('like', 'insightful', 'support')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index post_reactions_user_created_idx
  on public.post_reactions (user_id, created_at desc);

alter table public.post_reactions enable row level security;
revoke all on public.post_reactions from anon, authenticated;
grant select (post_id, user_id, kind, created_at)
  on public.post_reactions to authenticated;
grant insert (post_id, user_id, kind) on public.post_reactions to authenticated;
grant update (kind) on public.post_reactions to authenticated;
grant delete on public.post_reactions to authenticated;

create policy "users read only their own reactions"
  on public.post_reactions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "published profiles react to visible posts"
  on public.post_reactions for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.post_is_visible(post_id)
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
    -- No self-reactions: engagement on your own post is not a signal.
    and exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id <> (select auth.uid())
    )
  );

create policy "users change their own reaction"
  on public.post_reactions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.post_is_visible(post_id)
  );

create policy "users remove their own reaction"
  on public.post_reactions for delete
  to authenticated
  using (user_id = (select auth.uid()));

create trigger post_reactions_rate_limit
  before insert on public.post_reactions
  for each row execute function public.enforce_rate_limit('user_id', '60', '3600');

-- -------------------------------------------------------------- comments
create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  status text not null default 'published'
    check (status in ('published', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index post_comments_post_created_idx
  on public.post_comments (post_id, created_at);
create index post_comments_author_created_idx
  on public.post_comments (author_id, created_at desc);

alter table public.post_comments enable row level security;
revoke all on public.post_comments from anon, authenticated;
grant select (id, post_id, author_id, body, status, created_at, updated_at)
  on public.post_comments to anon, authenticated;
grant insert (post_id, author_id, body) on public.post_comments to authenticated;
grant update (body) on public.post_comments to authenticated;
grant delete on public.post_comments to authenticated;

create policy "published comments on visible posts are readable"
  on public.post_comments for select
  to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (
      status = 'published'
      and public.post_is_visible(post_id)
      and not public.pair_blocked(author_id)
      and exists (
        select 1 from public.profiles p
        where p.id = author_id and p.username is not null
      )
    )
  );

create policy "published profiles comment on visible posts"
  on public.post_comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and public.post_is_visible(post_id)
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.username is not null
    )
  );

create policy "authors edit their own published comments"
  on public.post_comments for update
  to authenticated
  using (author_id = (select auth.uid()) and status = 'published')
  with check (author_id = (select auth.uid()));

-- Comment author, or the post author moderating their own post.
create policy "comment or post authors delete comments"
  on public.post_comments for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = (select auth.uid())
    )
  );

create trigger post_comments_set_updated_at
  before update on public.post_comments
  for each row execute function public.set_profile_updated_at();

create trigger post_comments_rate_limit
  before insert on public.post_comments
  for each row execute function public.enforce_rate_limit('author_id', '10', '600');

-- ----------------------------------------------------------------- saves
create table public.post_saves (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index post_saves_user_created_idx
  on public.post_saves (user_id, created_at desc);

alter table public.post_saves enable row level security;
revoke all on public.post_saves from anon, authenticated;
grant select (post_id, user_id, created_at) on public.post_saves to authenticated;
grant insert (post_id, user_id) on public.post_saves to authenticated;
grant delete on public.post_saves to authenticated;

create policy "users read only their own saves"
  on public.post_saves for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "users save visible posts"
  on public.post_saves for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.post_is_visible(post_id)
  );

create policy "users remove their own saves"
  on public.post_saves for delete
  to authenticated
  using (user_id = (select auth.uid()));

create trigger post_saves_rate_limit
  before insert on public.post_saves
  for each row execute function public.enforce_rate_limit('user_id', '120', '3600');

-- --------------------------------------------------------------- follows
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee_idx on public.follows (followee_id);
create index follows_follower_created_idx
  on public.follows (follower_id, created_at desc);

alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;
grant select (follower_id, followee_id, created_at) on public.follows to authenticated;
grant insert (follower_id, followee_id) on public.follows to authenticated;
grant delete on public.follows to authenticated;

-- Only edges the caller takes part in; public counts via RPC below.
create policy "users read follow edges they take part in"
  on public.follows for select
  to authenticated
  using (
    follower_id = (select auth.uid())
    or followee_id = (select auth.uid())
  );

create policy "published profiles follow published profiles"
  on public.follows for insert
  to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> followee_id
    and not public.pair_blocked(followee_id)
    and exists (
      select 1 from public.profiles p
      where p.id = follower_id and p.username is not null
    )
    and exists (
      select 1 from public.profiles p
      where p.id = followee_id and p.username is not null
    )
  );

create policy "users unfollow as themselves"
  on public.follows for delete
  to authenticated
  using (follower_id = (select auth.uid()));

create trigger follows_rate_limit
  before insert on public.follows
  for each row execute function public.enforce_rate_limit('follower_id', '60', '3600');

-- Blocking severs the follow graph between the pair immediately.
create or replace function public.remove_follows_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return new;
end;
$$;

revoke all on function public.remove_follows_on_block() from public, anon, authenticated;

drop trigger if exists blocks_remove_follows on public.blocks;
create trigger blocks_remove_follows
  after insert on public.blocks
  for each row execute function public.remove_follows_on_block();

-- --------------------------------------------------------- aggregate RPCs
create or replace function public.post_social_counts(p_post_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.post_is_visible(p_post_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'reactions', (
      select jsonb_build_object(
        'like', count(*) filter (where kind = 'like'),
        'insightful', count(*) filter (where kind = 'insightful'),
        'support', count(*) filter (where kind = 'support'),
        'total', count(*)
      )
      from public.post_reactions
      where post_id = p_post_id
        and not public.pair_blocked(user_id)
    ),
    'comment_count', (
      select count(*)
      from public.post_comments c
      join public.profiles author on author.id = c.author_id
      where c.post_id = p_post_id
        and c.status = 'published'
        and author.username is not null
        and not public.pair_blocked(c.author_id)
    ),
    'my_reaction', (
      select kind from public.post_reactions
      where post_id = p_post_id and user_id = v_uid
    ),
    'my_saved', exists (
      select 1 from public.post_saves
      where post_id = p_post_id and user_id = v_uid
    )
  );
end;
$$;

revoke all on function public.post_social_counts(uuid) from public;
grant execute on function public.post_social_counts(uuid) to anon, authenticated;

create or replace function public.profile_follow_counts(p_profile_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_profile_id
      and (p.username is not null or p.id = v_uid)
  ) then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'followers', (
      select count(*)
      from public.follows f
      join public.profiles p on p.id = f.follower_id
      where f.followee_id = p_profile_id and p.username is not null
    ),
    'following', (
      select count(*)
      from public.follows f
      join public.profiles p on p.id = f.followee_id
      where f.follower_id = p_profile_id and p.username is not null
    ),
    'my_following', exists (
      select 1 from public.follows
      where follower_id = v_uid and followee_id = p_profile_id
    )
  );
end;
$$;

revoke all on function public.profile_follow_counts(uuid) from public;
grant execute on function public.profile_follow_counts(uuid) to anon, authenticated;

-- --------------------------------------------------------------- reports
-- Extend target types with comment/quiz/poll. The constraint name is
-- located by definition (as in 20261219121000) instead of guessed.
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
      'series', 'lesson', 'post_media', 'comment', 'quiz', 'poll'
    )
  );

-- Same visible-target rule as 20261219121000, plus the new targets.
-- post_media keeps its owner-column check from that migration.
-- Sweep every legacy INSERT policy on reports (permissive policies OR
-- together; a manually named one would bypass the visible-target rule).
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
      -- job/service/request keep the previous behaviour in this slice.
      else true
    end
  );

drop trigger if exists reports_rate_limit on public.reports;
create trigger reports_rate_limit
  before insert on public.reports
  for each row execute function public.enforce_rate_limit('reporter_id', '20', '86400');

commit;

notify pgrst, 'reload schema';

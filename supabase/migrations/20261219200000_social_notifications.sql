-- Social notifications (Preview / Mihni Test only).
-- Apply after 20261219193000_social_reactions_comments_saves_follows.sql.
-- Rows are written only by SECURITY DEFINER triggers; clients keep no
-- insert grant, so notifications cannot be forged. Self-actions and
-- blocked pairs never notify. target_id is the post id for comment /
-- reaction and the follower profile id for follow.

begin;

-- Drop any existing type check by definition, whatever its live name.
do $$
declare c record;
begin
  for c in
    select conname from pg_catalog.pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_catalog.pg_get_constraintdef(oid) ilike '%type%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('message', 'review', 'comment', 'reaction', 'follow'));

-- Re-assert the no-forgery surface regardless of live drift.
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select (id, user_id, actor_id, type, target_id, read_at, created_at)
  on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
drop policy if exists "users can read their notifications" on public.notifications;
create policy "users can read their notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "users can mark their notifications read" on public.notifications;
create policy "users can mark their notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient uuid;
begin
  select p.author_id into recipient
  from public.posts p where p.id = new.post_id;
  if recipient is not null
     and recipient <> new.author_id
     and not exists (
       select 1 from public.blocks b
       where (b.blocker_id = recipient and b.blocked_id = new.author_id)
          or (b.blocker_id = new.author_id and b.blocked_id = recipient))
     and not exists (
       select 1 from public.notifications n
       where n.user_id = recipient and n.actor_id = new.author_id
         and n.type = 'comment' and n.target_id = new.post_id
         and n.created_at > pg_catalog.now() - interval '24 hours') then
    insert into public.notifications (user_id, actor_id, type, target_id)
    values (recipient, new.author_id, 'comment', new.post_id);
  end if;
  return new;
end;
$$;

create or replace function public.notify_post_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient uuid;
begin
  select p.author_id into recipient
  from public.posts p where p.id = new.post_id;
  if recipient is not null
     and recipient <> new.user_id
     and not exists (
       select 1 from public.blocks b
       where (b.blocker_id = recipient and b.blocked_id = new.user_id)
          or (b.blocker_id = new.user_id and b.blocked_id = recipient))
     and not exists (
       select 1 from public.notifications n
       where n.user_id = recipient and n.actor_id = new.user_id
         and n.type = 'reaction' and n.target_id = new.post_id
         and n.created_at > pg_catalog.now() - interval '24 hours') then
    insert into public.notifications (user_id, actor_id, type, target_id)
    values (recipient, new.user_id, 'reaction', new.post_id);
  end if;
  return new;
end;
$$;

create or replace function public.notify_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.followee_id <> new.follower_id
     and not exists (
       select 1 from public.blocks b
       where (b.blocker_id = new.followee_id and b.blocked_id = new.follower_id)
          or (b.blocker_id = new.follower_id and b.blocked_id = new.followee_id))
     and not exists (
       select 1 from public.notifications n
       where n.user_id = new.followee_id and n.actor_id = new.follower_id
         and n.type = 'follow'
         and n.created_at > pg_catalog.now() - interval '24 hours') then
    insert into public.notifications (user_id, actor_id, type, target_id)
    values (new.followee_id, new.follower_id, 'follow', new.follower_id);
  end if;
  return new;
end;
$$;

revoke all on function public.notify_post_comment() from public, anon, authenticated;
revoke all on function public.notify_post_reaction() from public, anon, authenticated;
revoke all on function public.notify_follow() from public, anon, authenticated;

drop trigger if exists post_comments_notify on public.post_comments;
create trigger post_comments_notify
  after insert on public.post_comments
  for each row execute function public.notify_post_comment();

drop trigger if exists post_reactions_notify on public.post_reactions;
create trigger post_reactions_notify
  after insert on public.post_reactions
  for each row execute function public.notify_post_reaction();

drop trigger if exists follows_notify on public.follows;
create trigger follows_notify
  after insert on public.follows
  for each row execute function public.notify_follow();

commit;

notify pgrst, 'reload schema';

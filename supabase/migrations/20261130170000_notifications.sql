-- Notifications v1: in-app notifications for new messages and reviews.
-- Rows are written only by triggers; users can read and mark their own.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('message', 'review')),
  target_id uuid not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select (id, user_id, actor_id, type, target_id, read_at, created_at)
  on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "users can read their notifications"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

create policy "users can mark their notifications read"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.notify_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient uuid;
begin
  select case when c.user_a = new.sender_id then c.user_b else c.user_a end
    into recipient
  from public.conversations c
  where c.id = new.conversation_id;
  if recipient is not null then
    insert into public.notifications (user_id, actor_id, type, target_id)
    values (recipient, new.sender_id, 'message', new.conversation_id);
  end if;
  return new;
end;
$$;

create trigger messages_notify
  after insert on public.messages
  for each row execute function public.notify_message();

create or replace function public.notify_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, actor_id, type, target_id)
  values (new.reviewee_id, new.reviewer_id, 'review', new.id);
  return new;
end;
$$;

create trigger reviews_notify
  after insert on public.reviews
  for each row execute function public.notify_review();

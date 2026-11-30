-- Messages v1: 1:1 conversations between published profiles.
-- Participants-only access; nothing here is publicly readable.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  a_last_read_at timestamptz,
  b_last_read_at timestamptz,
  check (user_a < user_b),
  unique (user_a, user_b)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at);
create index conversations_user_a_idx on public.conversations (user_a);
create index conversations_user_b_idx on public.conversations (user_b);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on public.conversations from anon, authenticated;
revoke all on public.messages from anon, authenticated;
grant select (id, user_a, user_b, created_at, last_message_at, a_last_read_at, b_last_read_at)
  on public.conversations to authenticated;
grant insert (user_a, user_b) on public.conversations to authenticated;
grant update (last_message_at, a_last_read_at, b_last_read_at)
  on public.conversations to authenticated;
grant select (id, conversation_id, sender_id, body, created_at)
  on public.messages to authenticated;
grant insert (conversation_id, sender_id, body) on public.messages to authenticated;

create policy "participants can read their conversations"
  on public.conversations for select
  to authenticated
  using (auth.uid() in (user_a, user_b));

create policy "published profiles can start conversations"
  on public.conversations for insert
  to authenticated
  with check (
    auth.uid() in (user_a, user_b)
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.username is not null
    )
    and exists (
      select 1 from public.profiles p
      where p.id = (case when user_a = auth.uid() then user_b else user_a end)
        and p.username is not null
    )
  );

create policy "participants can update read state"
  on public.conversations for update
  to authenticated
  using (auth.uid() in (user_a, user_b))
  with check (auth.uid() in (user_a, user_b));

create policy "participants can read messages"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b)
    )
  );

create policy "participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b)
    )
  );

-- Keep conversation ordering current without client cooperation.
create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

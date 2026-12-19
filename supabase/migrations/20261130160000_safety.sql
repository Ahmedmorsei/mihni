-- Safety v1: blocking and reporting.
-- Blocks are private to the blocker. Reports are visible only to the
-- reporter through the API; review happens manually in Supabase.
-- Blocking is enforced in RLS for conversations, messages, and reviews.

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('profile', 'post', 'job', 'service', 'request')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'abuse', 'fake', 'other')),
  details text check (details is null or char_length(btrim(details)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index reports_target_idx on public.reports (target_type, target_id);

alter table public.blocks enable row level security;
alter table public.reports enable row level security;

revoke all on public.blocks from anon, authenticated;
revoke all on public.reports from anon, authenticated;
grant select (blocker_id, blocked_id, created_at) on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;
grant delete on public.blocks to authenticated;
grant select (id, reporter_id, target_type, target_id, reason, details, created_at) on public.reports to authenticated;
grant insert (reporter_id, target_type, target_id, reason, details) on public.reports to authenticated;

create policy "users can read their blocks"
  on public.blocks for select
  to authenticated
  using (blocker_id = auth.uid());

create policy "users can block as themselves"
  on public.blocks for insert
  to authenticated
  with check (blocker_id = auth.uid());

create policy "users can remove their blocks"
  on public.blocks for delete
  to authenticated
  using (blocker_id = auth.uid());

create policy "reporters can read their reports"
  on public.reports for select
  to authenticated
  using (reporter_id = auth.uid());

create policy "users can report as themselves"
  on public.reports for insert
  to authenticated
  with check (reporter_id = auth.uid());

-- Block enforcement: a blocked pair (either direction) cannot start
-- conversations, send messages, or review each other.
drop policy "published profiles can start conversations" on public.conversations;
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
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = user_a and b.blocked_id = user_b)
         or (b.blocker_id = user_b and b.blocked_id = user_a)
    )
  );

drop policy "participants can send messages" on public.messages;
create policy "participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b)
    )
    and not exists (
      select 1 from public.blocks b
      join public.conversations c on c.id = conversation_id
      where (b.blocker_id = c.user_a and b.blocked_id = c.user_b)
         or (b.blocker_id = c.user_b and b.blocked_id = c.user_a)
    )
  );

-- The insert policy created by 20261130150000 is named
-- "published profiles can review others"; dropping any other name breaks
-- a fresh migration chain. It is recreated below as
-- "reviewers can add reviews" with block enforcement added.
drop policy "published profiles can review others" on public.reviews;
create policy "reviewers can add reviews"
  on public.reviews for insert
  to authenticated
  with check (
    reviewer_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = reviewee_id and p.username is not null
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = reviewer_id and b.blocked_id = reviewee_id)
         or (b.blocker_id = reviewee_id and b.blocked_id = reviewer_id)
    )
  );

drop policy "reviewers can update their reviews" on public.reviews;
create policy "reviewers can update their reviews"
  on public.reviews for update
  to authenticated
  using (reviewer_id = auth.uid())
  with check (
    reviewer_id = auth.uid()
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = reviewer_id and b.blocked_id = reviewee_id)
         or (b.blocker_id = reviewee_id and b.blocked_id = reviewer_id)
    )
  );

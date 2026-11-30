-- Create v1: professional posts.
-- Text-only posts by published profiles. Public read; authors manage
-- their own rows. No engagement counters exist yet, so none are stored.

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index posts_author_created_idx
  on public.posts (author_id, created_at desc);
create index posts_created_idx
  on public.posts (created_at desc);

alter table public.posts enable row level security;

-- Narrow column grants, matching the profiles pattern: only the public
-- post fields are readable, and writes go through RLS below.
revoke all on public.posts from anon, authenticated;
grant select (id, author_id, body, created_at) on public.posts to anon, authenticated;
grant insert (author_id, body) on public.posts to authenticated;
grant delete on public.posts to authenticated;

create policy "posts are publicly readable"
  on public.posts for select
  to anon, authenticated
  using (true);

create policy "published profiles can post"
  on public.posts for insert
  to authenticated
  with check (
    auth.uid() = author_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.username is not null
    )
  );

create policy "authors can delete their posts"
  on public.posts for delete
  to authenticated
  using (auth.uid() = author_id);

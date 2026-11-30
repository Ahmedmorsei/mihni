-- Services, requests, and reviews v1.
-- Listings are publicly readable while open; reviews are real rows only,
-- one per reviewer/reviewee pair, never self-reviews.

create table public.services (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  category text not null check (category in ('Technology','Technical Trades','Business')),
  price_note text check (price_note is null or char_length(btrim(price_note)) between 1 and 120),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  category text not null check (category in ('Technology','Technical Trades','Business')),
  location text check (location is null or char_length(btrim(location)) between 1 and 120),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  reviewee_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text check (body is null or char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  check (reviewer_id <> reviewee_id),
  unique (reviewer_id, reviewee_id)
);

create index services_open_created_idx on public.services (status, created_at desc);
create index services_provider_idx on public.services (provider_id);
create index requests_open_created_idx on public.requests (status, created_at desc);
create index requests_requester_idx on public.requests (requester_id);
create index reviews_reviewee_idx on public.reviews (reviewee_id, created_at desc);

alter table public.services enable row level security;
alter table public.requests enable row level security;
alter table public.reviews enable row level security;

revoke all on public.services from anon, authenticated;
revoke all on public.requests from anon, authenticated;
revoke all on public.reviews from anon, authenticated;

grant select (id, provider_id, title, description, category, price_note, status, created_at) on public.services to anon, authenticated;
grant insert (provider_id, title, description, category, price_note) on public.services to authenticated;
grant update (status) on public.services to authenticated;
grant delete on public.services to authenticated;

grant select (id, requester_id, title, description, category, location, status, created_at) on public.requests to anon, authenticated;
grant insert (requester_id, title, description, category, location) on public.requests to authenticated;
grant update (status) on public.requests to authenticated;
grant delete on public.requests to authenticated;

grant select (id, reviewer_id, reviewee_id, rating, body, created_at) on public.reviews to anon, authenticated;
grant insert (reviewer_id, reviewee_id, rating, body) on public.reviews to authenticated;
grant update (rating, body) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

create policy "open services are publicly readable" on public.services for select to anon, authenticated using (status = 'open' or auth.uid() = provider_id);
create policy "published profiles can offer services" on public.services for insert to authenticated with check (auth.uid() = provider_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.username is not null));
create policy "providers can update their services" on public.services for update to authenticated using (auth.uid() = provider_id) with check (auth.uid() = provider_id);
create policy "providers can delete their services" on public.services for delete to authenticated using (auth.uid() = provider_id);

create policy "open requests are publicly readable" on public.requests for select to anon, authenticated using (status = 'open' or auth.uid() = requester_id);
create policy "published profiles can post requests" on public.requests for insert to authenticated with check (auth.uid() = requester_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.username is not null));
create policy "requesters can update their requests" on public.requests for update to authenticated using (auth.uid() = requester_id) with check (auth.uid() = requester_id);
create policy "requesters can delete their requests" on public.requests for delete to authenticated using (auth.uid() = requester_id);

create policy "reviews are publicly readable" on public.reviews for select to anon, authenticated using (true);
create policy "published profiles can review others" on public.reviews for insert to authenticated with check (auth.uid() = reviewer_id and reviewer_id <> reviewee_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.username is not null) and exists (select 1 from public.profiles p where p.id = reviewee_id and p.username is not null));
create policy "reviewers can update their reviews" on public.reviews for update to authenticated using (auth.uid() = reviewer_id) with check (auth.uid() = reviewer_id);
create policy "reviewers can delete their reviews" on public.reviews for delete to authenticated using (auth.uid() = reviewer_id);

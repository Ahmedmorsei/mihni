-- Jobs v1: work opportunities posted by published profiles.
-- Public read of open jobs; posters manage their own rows. No
-- application pipeline yet (that depends on Messages), so none is stored.

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  poster_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  job_type text not null check (job_type in ('full_time','part_time','freelance','temporary','daily','hourly')),
  work_mode text not null check (work_mode in ('onsite','hybrid','remote')),
  location text check (location is null or char_length(btrim(location)) between 1 and 120),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create index jobs_open_created_idx
  on public.jobs (status, created_at desc);
create index jobs_poster_idx
  on public.jobs (poster_id, created_at desc);

alter table public.jobs enable row level security;

revoke all on public.jobs from anon, authenticated;
grant select (id, poster_id, title, description, job_type, work_mode, location, status, created_at)
  on public.jobs to anon, authenticated;
grant insert (poster_id, title, description, job_type, work_mode, location)
  on public.jobs to authenticated;
grant update (status) on public.jobs to authenticated;
grant delete on public.jobs to authenticated;

create policy "open jobs are publicly readable"
  on public.jobs for select
  to anon, authenticated
  using (status = 'open' or auth.uid() = poster_id);

create policy "published profiles can post jobs"
  on public.jobs for insert
  to authenticated
  with check (
    auth.uid() = poster_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.username is not null
    )
  );

create policy "posters can update their jobs"
  on public.jobs for update
  to authenticated
  using (auth.uid() = poster_id)
  with check (auth.uid() = poster_id);

create policy "posters can delete their jobs"
  on public.jobs for delete
  to authenticated
  using (auth.uid() = poster_id);

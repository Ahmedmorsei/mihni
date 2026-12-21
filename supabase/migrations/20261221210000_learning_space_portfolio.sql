-- Learning space + portfolio (Preview / Mihni Test only).
--
-- NOT applied by this change: apply on Mihni Test first, run the
-- two-account RLS checks, and only then seek Production approval.
-- The profile page already tolerates the absence of public.projects
-- (query error hides the portfolio section), so Preview can ship
-- before this file lands on an environment.
--
-- What this adds:
--   * lesson_progress.updated_at, stamped by trigger on every update
--     (never client-writable: excluded from insert/update grants).
--   * user_interests / series_saves / lesson_notes: strictly private
--     to their owner (authenticated only, no anon surface at all).
--   * projects: public read for published rows of published profiles
--     only (blocked pairs hidden), owner-only writes. Publishing
--     requires a published profile (profiles.username not null).
--   * skill_evidence: owner-claimed links from a skill to the owner's
--     own project/post. It is a self-claim, nothing more: there is
--     deliberately no trust/approval column of any kind, and the UI
--     must never present a row as proof of ability.
--   * post_social_counts_batch(uuid[]): set-based twin of
--     post_social_counts(uuid) for feed/profile lists.
--
-- Idempotent where practical (create if not exists, drop policy /
-- trigger if exists before create, additive grants) inside one
-- transaction, so a failed run leaves nothing half-applied.
--
-- Rollback (Test only): drop tables skill_evidence, projects,
-- lesson_notes, series_saves, user_interests; drop function
-- post_social_counts_batch(uuid[]); drop trigger
-- lesson_progress_updated_at on lesson_progress; alter table
-- lesson_progress drop column updated_at; drop function
-- learning_space_set_updated_at().

begin;

-- Fail closed with a clear message if prerequisites are missing,
-- instead of applying policy SQL against a different schema.
do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.skills') is null
     or to_regclass('public.posts') is null
     or to_regclass('public.content_series') is null
     or to_regclass('public.lessons') is null
     or to_regclass('public.lesson_progress') is null
     or to_regclass('public.post_reactions') is null
     or to_regclass('public.post_comments') is null
     or to_regclass('public.post_saves') is null
     or to_regprocedure('public.pair_blocked(uuid)') is null
     or to_regprocedure('public.post_is_visible(uuid)') is null
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'content_series'
         and column_name = 'author_id'
     )
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'lessons'
         and column_name = 'author_id'
     )
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'profiles'
         and column_name = 'username'
     ) then
    raise exception 'learning space/portfolio schema mismatch: apply earlier migrations first';
  end if;
end
$$;

-- Generic updated_at stamper. SECURITY INVOKER is enough: it only
-- rewrites NEW, reads nothing. search_path is locked anyway.
create or replace function public.learning_space_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.learning_space_set_updated_at()
  from public, anon, authenticated;

-- ------------------------------------------------- lesson_progress.updated_at
alter table public.lesson_progress
  add column if not exists updated_at timestamptz;
update public.lesson_progress
  set updated_at = coalesce(completed_at, started_at, pg_catalog.now())
  where updated_at is null;
alter table public.lesson_progress
  alter column updated_at set default pg_catalog.now(),
  alter column updated_at set not null;

-- Readable by the learner; absent from insert/update grants so the
-- trigger below is the only writer.
grant select (updated_at) on public.lesson_progress to authenticated;

drop trigger if exists lesson_progress_updated_at on public.lesson_progress;
create trigger lesson_progress_updated_at
  before insert or update on public.lesson_progress
  for each row execute function public.learning_space_set_updated_at();

-- ------------------------------------------------------------ user_interests
create table if not exists public.user_interests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (
    topic = btrim(topic) and char_length(topic) between 1 and 80
  ),
  created_at timestamptz not null default now(),
  primary key (user_id, topic)
);

create index if not exists user_interests_user_created_idx
  on public.user_interests (user_id, created_at desc);

alter table public.user_interests enable row level security;
revoke all on public.user_interests from public, anon, authenticated;
grant select (user_id, topic, created_at)
  on public.user_interests to authenticated;
grant insert (user_id, topic) on public.user_interests to authenticated;
grant delete on public.user_interests to authenticated;
-- No update grant/policy: change an interest by delete + insert.

drop policy if exists "users read only their own interests"
  on public.user_interests;
create policy "users read only their own interests"
  on public.user_interests for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "users add only their own interests"
  on public.user_interests;
create policy "users add only their own interests"
  on public.user_interests for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "users remove only their own interests"
  on public.user_interests;
create policy "users remove only their own interests"
  on public.user_interests for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- -------------------------------------------------------------- series_saves
create table if not exists public.series_saves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  series_id uuid not null
    references public.content_series (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, series_id)
);

create index if not exists series_saves_series_idx
  on public.series_saves (series_id);
create index if not exists series_saves_user_created_idx
  on public.series_saves (user_id, created_at desc);

alter table public.series_saves enable row level security;
revoke all on public.series_saves from public, anon, authenticated;
grant select (user_id, series_id, created_at)
  on public.series_saves to authenticated;
grant insert (user_id, series_id) on public.series_saves to authenticated;
grant delete on public.series_saves to authenticated;

drop policy if exists "users read only their own series saves"
  on public.series_saves;
create policy "users read only their own series saves"
  on public.series_saves for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Saving requires the series to be visible to the saver (own series,
-- or published with no blocked pair), so draft/removed series ids
-- cannot be probed or bookmarked into existence.
drop policy if exists "users save only visible series"
  on public.series_saves;
create policy "users save only visible series"
  on public.series_saves for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.content_series s
      where s.id = series_id
        and (
          s.author_id = (select auth.uid())
          or (s.status = 'published' and not public.pair_blocked(s.author_id))
        )
    )
  );

drop policy if exists "users remove only their own series saves"
  on public.series_saves;
create policy "users remove only their own series saves"
  on public.series_saves for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- -------------------------------------------------------------- lesson_notes
create table if not exists public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, lesson_id)
);

create index if not exists lesson_notes_user_updated_idx
  on public.lesson_notes (user_id, updated_at desc);

alter table public.lesson_notes enable row level security;
revoke all on public.lesson_notes from public, anon, authenticated;
grant select (id, user_id, lesson_id, body, created_at, updated_at)
  on public.lesson_notes to authenticated;
grant insert (user_id, lesson_id, body)
  on public.lesson_notes to authenticated;
-- user_id/lesson_id absent: a note cannot be moved or re-attributed.
grant update (body) on public.lesson_notes to authenticated;
grant delete on public.lesson_notes to authenticated;

drop policy if exists "users read only their own lesson notes"
  on public.lesson_notes;
create policy "users read only their own lesson notes"
  on public.lesson_notes for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Same visibility rule as lesson_progress inserts: notes only on a
-- lesson the learner can actually see (or their own lesson).
drop policy if exists "users note only visible lessons"
  on public.lesson_notes;
create policy "users note only visible lessons"
  on public.lesson_notes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and (
          l.author_id = (select auth.uid())
          or (
            l.status = 'published'
            and not public.pair_blocked(l.author_id)
            and exists (
              select 1 from public.content_series s
              where s.id = l.series_id and s.status = 'published'
            )
          )
        )
    )
  );

drop policy if exists "users edit only their own lesson notes"
  on public.lesson_notes;
create policy "users edit only their own lesson notes"
  on public.lesson_notes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "users delete only their own lesson notes"
  on public.lesson_notes;
create policy "users delete only their own lesson notes"
  on public.lesson_notes for delete
  to authenticated
  using (user_id = (select auth.uid()));

drop trigger if exists lesson_notes_set_updated_at on public.lesson_notes;
create trigger lesson_notes_set_updated_at
  before insert or update on public.lesson_notes
  for each row execute function public.learning_space_set_updated_at();

-- ------------------------------------------------------------------ projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (
    description is null or char_length(description) <= 1000
  ),
  url text check (
    url is null or (url ~ '^https://' and char_length(url) <= 2048)
  ),
  image_url text check (
    image_url is null
    or (image_url ~ '^https://' and char_length(image_url) <= 2048)
  ),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_owner_published_created_idx
  on public.projects (owner_id, is_published, created_at desc);
create index if not exists projects_published_created_idx
  on public.projects (created_at desc)
  where is_published;

alter table public.projects enable row level security;
revoke all on public.projects from public, anon, authenticated;
grant select (
  id, owner_id, title, description, url, image_url, is_published,
  created_at, updated_at
) on public.projects to anon, authenticated;
grant insert (owner_id, title, description, url, image_url, is_published)
  on public.projects to authenticated;
-- owner_id absent: a project cannot change hands through the API.
grant update (title, description, url, image_url, is_published)
  on public.projects to authenticated;
grant delete on public.projects to authenticated;

drop policy if exists "published projects of published profiles are readable"
  on public.projects;
create policy "published projects of published profiles are readable"
  on public.projects for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      is_published
      and not public.pair_blocked(owner_id)
      and exists (
        select 1 from public.profiles p
        where p.id = owner_id and p.username is not null
      )
    )
  );

drop policy if exists "owners create their own projects"
  on public.projects;
create policy "owners create their own projects"
  on public.projects for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      not is_published
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.username is not null
      )
    )
  );

drop policy if exists "owners edit their own projects"
  on public.projects;
create policy "owners edit their own projects"
  on public.projects for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (
      not is_published
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.username is not null
      )
    )
  );

drop policy if exists "owners delete their own projects"
  on public.projects;
create policy "owners delete their own projects"
  on public.projects for delete
  to authenticated
  using (owner_id = (select auth.uid()));

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before insert or update on public.projects
  for each row execute function public.learning_space_set_updated_at();

-- ------------------------------------------------------------ skill_evidence
-- Owner-claimed evidence links only. No trust/approval column exists
-- by design; a row says "the owner points at this work", nothing else.
create table if not exists public.skill_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  post_id uuid references public.posts (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists skill_evidence_owner_created_idx
  on public.skill_evidence (owner_id, created_at desc);
create index if not exists skill_evidence_skill_idx
  on public.skill_evidence (skill_id);

alter table public.skill_evidence enable row level security;
revoke all on public.skill_evidence from public, anon, authenticated;
grant select (id, owner_id, skill_id, project_id, post_id, note, created_at)
  on public.skill_evidence to anon, authenticated;
grant insert (owner_id, skill_id, project_id, post_id, note)
  on public.skill_evidence to authenticated;
grant update (skill_id, project_id, post_id, note)
  on public.skill_evidence to authenticated;
grant delete on public.skill_evidence to authenticated;

-- Public only while the owner is a published profile, the viewer is
-- not in a blocked pair with them, and any linked project/post is
-- itself publicly visible (an unpublished project id must not leak
-- through an evidence row).
drop policy if exists "evidence of published profiles is readable"
  on public.skill_evidence;
create policy "evidence of published profiles is readable"
  on public.skill_evidence for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      not public.pair_blocked(owner_id)
      and exists (
        select 1 from public.profiles p
        where p.id = owner_id and p.username is not null
      )
      and (
        project_id is null
        or exists (
          select 1 from public.projects pr
          where pr.id = project_id
            and pr.owner_id = owner_id
            and pr.is_published
        )
      )
      and (post_id is null or public.post_is_visible(post_id))
    )
  );

-- Evidence may only point at the owner's OWN project/post: attaching
-- someone else's work to your skill is exactly what this must prevent.
drop policy if exists "owners claim evidence from their own work"
  on public.skill_evidence;
create policy "owners claim evidence from their own work"
  on public.skill_evidence for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      project_id is null
      or exists (
        select 1 from public.projects pr
        where pr.id = project_id and pr.owner_id = (select auth.uid())
      )
    )
    and (
      post_id is null
      or exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select auth.uid())
      )
    )
  );

drop policy if exists "owners edit their own evidence"
  on public.skill_evidence;
create policy "owners edit their own evidence"
  on public.skill_evidence for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (
      project_id is null
      or exists (
        select 1 from public.projects pr
        where pr.id = project_id and pr.owner_id = (select auth.uid())
      )
    )
    and (
      post_id is null
      or exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select auth.uid())
      )
    )
  );

drop policy if exists "owners delete their own evidence"
  on public.skill_evidence;
create policy "owners delete their own evidence"
  on public.skill_evidence for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- ------------------------------------------------- post_social_counts_batch
-- Set-based twin of post_social_counts(uuid) with identical counting
-- rules: reactions/comments from a blocked pair with the viewer are
-- excluded, comments must be published by published profiles, and a
-- post only appears when post_is_visible() holds for the viewer.
--
-- SECURITY DEFINER is required, exactly as in the single-post RPC:
-- post_reactions rows are readable only by their author and
-- post_saves only by the saver under RLS, so an invoker function
-- would undercount reactions for everyone and could not aggregate
-- at all for anon. The definer surface stays narrow: search_path is
-- locked, every row is gated by post_is_visible/pair_blocked, and
-- the only per-user fields returned are the CALLER's own
-- my_reaction/my_saved. Invisible or unknown ids are omitted from
-- the result object (batch callers render lists; one hidden post
-- must not fail the whole batch, unlike the single-post RPC which
-- raises post_not_found). Input is capped at 100 distinct ids.
create or replace function public.post_social_counts_batch(p_post_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
begin
  select array_agg(distinct id) into v_ids
  from unnest(coalesce(p_post_ids, '{}'::uuid[])) as id
  where id is not null;
  if v_ids is null then
    return '{}'::jsonb;
  end if;
  if array_length(v_ids, 1) > 100 then
    raise exception 'too_many_posts' using errcode = '22023';
  end if;

  return coalesce((
    select jsonb_object_agg(v.post_id::text, jsonb_build_object(
      'reactions', jsonb_build_object(
        'like', coalesce(r.like_count, 0),
        'insightful', coalesce(r.insightful_count, 0),
        'support', coalesce(r.support_count, 0),
        'total', coalesce(r.total_count, 0)
      ),
      'comment_count', coalesce(c.comment_count, 0),
      'my_reaction', mine.kind,
      'my_saved', mine_saved.post_id is not null
    ))
    from unnest(v_ids) as v(post_id)
    left join lateral (
      select
        count(*) filter (where kind = 'like') as like_count,
        count(*) filter (where kind = 'insightful') as insightful_count,
        count(*) filter (where kind = 'support') as support_count,
        count(*) as total_count
      from public.post_reactions
      where post_id = v.post_id
        and not public.pair_blocked(user_id)
    ) r on true
    left join lateral (
      select count(*) as comment_count
      from public.post_comments cm
      join public.profiles author on author.id = cm.author_id
      where cm.post_id = v.post_id
        and cm.status = 'published'
        and author.username is not null
        and not public.pair_blocked(cm.author_id)
    ) c on true
    left join public.post_reactions mine
      on mine.post_id = v.post_id and mine.user_id = v_uid
    left join public.post_saves mine_saved
      on mine_saved.post_id = v.post_id and mine_saved.user_id = v_uid
    where public.post_is_visible(v.post_id)
  ), '{}'::jsonb);
end;
$$;

revoke all on function public.post_social_counts_batch(uuid[]) from public;
grant execute on function public.post_social_counts_batch(uuid[])
  to anon, authenticated;

commit;

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache.
notify pgrst, 'reload schema';

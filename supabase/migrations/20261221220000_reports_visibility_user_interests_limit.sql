-- Reports visibility hardening + database-enforced 12-interest cap
-- (Preview / Mihni Test only).
--
-- NOT applied by this change: apply on Mihni Test first, run the
-- two-account RLS checks, and only then seek Production approval.
--
-- Two defects fixed, nothing else:
--
-- 1. reports INSERT policy (last rewritten by
--    20261221210000_learning_space_portfolio.sql) checked some targets
--    by bare existence (series, lesson), some by existence + not-own
--    only (comment, quiz, poll, project, skill_evidence), let
--    job/service/request through unconditionally, and allowed
--    reporting your own post/profile/series/lesson/job/service/
--    request/post_media. Whether a draft/removed/closed/blocked
--    target was reportable therefore depended on the target table's
--    SELECT RLS filtering the policy subquery, not on the policy
--    itself. The policy below states the rule explicitly for every
--    target type in reports_target_type_check: the target must exist,
--    be published/public under the same visibility rule its own
--    SELECT policy uses, not be in a blocked pair with the reporter,
--    and not belong to the reporter. Unknown target types fail
--    closed. Note this deliberately removes the earlier exception
--    that let a blocked user report the blocker's profile: under
--    this rule a blocked pair cannot report each other at all.
--
-- 2. The 12-interest cap existed only in the UI
--    (src/lib/learningSpace.ts MAX_INTERESTS); the API could insert
--    past it, and a plain count check would race under concurrent
--    inserts. A BEFORE INSERT trigger now takes a per-user
--    transaction-scoped advisory lock before counting, so concurrent
--    inserts for the same user serialize and each count sees the
--    previous transaction's committed rows (default READ COMMITTED,
--    as used by PostgREST). An AFTER INSERT statement-level guard
--    re-checks the total, so a single multi-row INSERT cannot slip
--    past the per-row check either. Existing rows are never deleted
--    by this migration: a user already above 12 simply cannot add
--    another interest until they drop below the cap.
--
-- Rollback (Test only): drop triggers
-- user_interests_limit_before_insert and
-- user_interests_limit_after_insert on public.user_interests; drop
-- functions public.enforce_user_interests_limit() and
-- public.assert_user_interests_limit(); restore the reports INSERT
-- policy from 20261221210000_learning_space_portfolio.sql.

begin;

-- Fail closed with a clear message if prerequisites are missing,
-- instead of applying policy SQL against a different schema.
do $$
declare
  missing text;
begin
  if to_regprocedure('public.pair_blocked(uuid)') is null
     or to_regprocedure('public.post_is_visible(uuid)') is null then
    raise exception 'reports/interests hardening schema mismatch: apply earlier migrations first';
  end if;

  select string_agg(v.expected, ', ') into missing
  from (values
    ('profiles.id'), ('profiles.username'),
    ('posts.id'), ('posts.author_id'),
    ('jobs.id'), ('jobs.poster_id'), ('jobs.status'),
    ('services.id'), ('services.provider_id'), ('services.status'),
    ('requests.id'), ('requests.requester_id'), ('requests.status'),
    ('content_series.id'), ('content_series.author_id'),
    ('content_series.status'),
    ('lessons.id'), ('lessons.series_id'), ('lessons.author_id'),
    ('lessons.status'),
    ('post_media.id'), ('post_media.post_id'), ('post_media.owner_id'),
    ('post_comments.id'), ('post_comments.post_id'),
    ('post_comments.author_id'), ('post_comments.status'),
    ('quizzes.id'), ('quizzes.owner_id'), ('quizzes.lesson_id'),
    ('quizzes.status'),
    ('polls.id'), ('polls.owner_id'), ('polls.lesson_id'),
    ('polls.status'),
    ('stories.id'), ('stories.author_id'), ('stories.expires_at'),
    ('projects.id'), ('projects.owner_id'), ('projects.is_published'),
    ('skill_evidence.id'), ('skill_evidence.owner_id'),
    ('skill_evidence.project_id'), ('skill_evidence.post_id'),
    ('skill_evidence.is_published'),
    ('reports.reporter_id'), ('reports.target_type'),
    ('reports.target_id'),
    ('user_interests.user_id'), ('user_interests.topic')
  ) as v(expected)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = split_part(v.expected, '.', 1)
      and c.column_name = split_part(v.expected, '.', 2)
  );
  if missing is not null then
    raise exception 'reports/interests hardening schema mismatch: %', missing;
  end if;
end
$$;

-- --------------------------------------------------------------- reports
-- Keep the exact target-type list from 20261221210000; re-adding it
-- here means an unknown type can never reach the policy's CASE even
-- if the constraint was lost in a manual partial application.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.reports'::regclass and contype = 'c'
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
      'series', 'lesson', 'post_media', 'comment', 'quiz', 'poll',
      'story', 'project', 'skill_evidence'
    )
  );

alter table public.reports enable row level security;

-- Sweep every legacy INSERT policy first (permissive policies OR
-- together; a manually named one would bypass the rule below).
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'reports'
      and cmd in ('INSERT', 'ALL')
  loop
    execute format('drop policy %I on public.reports', pol.policyname);
  end loop;
end;
$$;

-- One rule for every target: exists, published/public under its own
-- SELECT visibility rule, reporter not in a blocked pair with the
-- owner, and not the reporter's own. Each branch states the full
-- predicate instead of relying on the target table's RLS to filter
-- the subquery, so a future SELECT-policy change cannot silently
-- turn reports into an existence probe for drafts. A report against
-- a nonexistent, draft, removed, closed, expired, blocked, or own
-- target all fail the same way: the INSERT is rejected.
create policy "users can report visible targets as themselves"
  on public.reports for insert
  to authenticated
  with check (
    reporter_id = (select auth.uid())
    and case target_type
      when 'profile' then exists (
        select 1 from public.profiles p
        where p.id = target_id
          and p.id <> (select auth.uid())
          and p.username is not null
          and not public.pair_blocked(p.id)
      )
      when 'post' then exists (
        select 1
        from public.posts p
        join public.profiles author on author.id = p.author_id
        where p.id = target_id
          and p.author_id <> (select auth.uid())
          and author.username is not null
          and not public.pair_blocked(p.author_id)
      )
      when 'job' then exists (
        select 1 from public.jobs j
        where j.id = target_id
          and j.poster_id <> (select auth.uid())
          and j.status = 'open'
          and not public.pair_blocked(j.poster_id)
      )
      when 'service' then exists (
        select 1 from public.services s
        where s.id = target_id
          and s.provider_id <> (select auth.uid())
          and s.status = 'open'
          and not public.pair_blocked(s.provider_id)
      )
      when 'request' then exists (
        select 1 from public.requests r
        where r.id = target_id
          and r.requester_id <> (select auth.uid())
          and r.status = 'open'
          and not public.pair_blocked(r.requester_id)
      )
      when 'series' then exists (
        select 1 from public.content_series s
        where s.id = target_id
          and s.author_id <> (select auth.uid())
          and s.status = 'published'
          and not public.pair_blocked(s.author_id)
      )
      when 'lesson' then exists (
        select 1
        from public.lessons l
        join public.content_series s on s.id = l.series_id
        where l.id = target_id
          and l.author_id <> (select auth.uid())
          and l.status = 'published'
          and s.status = 'published'
          and not public.pair_blocked(l.author_id)
          and not public.pair_blocked(s.author_id)
      )
      when 'post_media' then exists (
        select 1
        from public.post_media m
        join public.posts p on p.id = m.post_id
        join public.profiles author on author.id = p.author_id
        where m.id = target_id
          and m.owner_id <> (select auth.uid())
          and p.author_id = m.owner_id
          and author.username is not null
          and not public.pair_blocked(m.owner_id)
      )
      when 'comment' then exists (
        select 1
        from public.post_comments c
        join public.profiles author on author.id = c.author_id
        where c.id = target_id
          and c.author_id <> (select auth.uid())
          and c.status = 'published'
          and author.username is not null
          and not public.pair_blocked(c.author_id)
          and public.post_is_visible(c.post_id)
      )
      when 'quiz' then exists (
        select 1 from public.quizzes q
        where q.id = target_id
          and q.owner_id <> (select auth.uid())
          and q.status = 'published'
          and not public.pair_blocked(q.owner_id)
          and (
            q.lesson_id is null
            or exists (
              select 1
              from public.lessons l
              join public.content_series s on s.id = l.series_id
              where l.id = q.lesson_id
                and l.status = 'published'
                and s.status = 'published'
                and not public.pair_blocked(l.author_id)
                and not public.pair_blocked(s.author_id)
            )
          )
      )
      when 'poll' then exists (
        select 1 from public.polls p
        where p.id = target_id
          and p.owner_id <> (select auth.uid())
          and p.status = 'published'
          and not public.pair_blocked(p.owner_id)
          and (
            p.lesson_id is null
            or exists (
              select 1
              from public.lessons l
              join public.content_series s on s.id = l.series_id
              where l.id = p.lesson_id
                and l.status = 'published'
                and s.status = 'published'
                and not public.pair_blocked(l.author_id)
                and not public.pair_blocked(s.author_id)
            )
          )
      )
      when 'story' then exists (
        select 1
        from public.stories s
        join public.profiles author on author.id = s.author_id
        where s.id = target_id
          and s.author_id <> (select auth.uid())
          and s.expires_at > now()
          and author.username is not null
          and not public.pair_blocked(s.author_id)
      )
      when 'project' then exists (
        select 1
        from public.projects pr
        join public.profiles owner on owner.id = pr.owner_id
        where pr.id = target_id
          and pr.owner_id <> (select auth.uid())
          and pr.is_published
          and owner.username is not null
          and not public.pair_blocked(pr.owner_id)
      )
      when 'skill_evidence' then exists (
        select 1
        from public.skill_evidence ev
        join public.profiles owner on owner.id = ev.owner_id
        where ev.id = target_id
          and ev.owner_id <> (select auth.uid())
          and ev.is_published
          and owner.username is not null
          and not public.pair_blocked(ev.owner_id)
          and (
            ev.project_id is null
            or exists (
              select 1 from public.projects pr
              where pr.id = ev.project_id
                and pr.owner_id = ev.owner_id
                and pr.is_published
            )
          )
          and (ev.post_id is null or public.post_is_visible(ev.post_id))
      )
      else false
    end
  );

-- --------------------------------------------------------- user_interests
-- Cap of 12 interests per user, enforced in the database.
--
-- SECURITY DEFINER so the count is the true row count, not the
-- caller's RLS-filtered view (same pattern as enforce_rate_limit).
-- The definer surface stays narrow: search_path is locked, the only
-- rows counted are the inserting user's, and an authenticated caller
-- inserting for someone else returns early so the limit error can
-- never reveal another user's count -- the insert policy rejects
-- that row anyway. A null auth.uid() means a privileged/server-side
-- insert, which is still capped.
create or replace function public.enforce_user_interests_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null and new.user_id <> v_uid then
    return new;
  end if;

  -- Serialize concurrent inserts for this user until the
  -- transaction ends; without the lock, two transactions could both
  -- count 11 and both insert a 12th and 13th row. The key is
  -- namespaced so it cannot collide with other advisory-lock users
  -- except by hash collision, which would only over-serialize.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'mihni:user_interests:' || new.user_id::text, 0
    )
  );

  -- Re-inserting an existing topic creates no new row (unique
  -- violation, or a no-op under ON CONFLICT DO NOTHING), so it must
  -- not trip the cap for a user already at 12.
  if exists (
    select 1 from public.user_interests ui
    where ui.user_id = new.user_id and ui.topic = new.topic
  ) then
    return new;
  end if;

  if (
    select pg_catalog.count(*)
    from public.user_interests ui
    where ui.user_id = new.user_id
  ) >= 12 then
    raise exception 'user_interests_limit_exceeded'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_user_interests_limit()
  from public, anon, authenticated;

-- Statement-level backstop: whatever the per-row trigger saw, the
-- committed total for any user touched by the statement may not
-- exceed 12. This closes the single multi-row INSERT path, where
-- rows inserted earlier in the same statement might not be visible
-- to the per-row count. Raising here aborts the statement (and the
-- transaction, absent a savepoint), so no partial batch survives.
create or replace function public.assert_user_interests_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_user_id uuid;
begin
  for v_user_id in
    select distinct nr.user_id
    from new_rows nr
    where v_uid is null or nr.user_id = v_uid
  loop
    if (
      select pg_catalog.count(*)
      from public.user_interests ui
      where ui.user_id = v_user_id
    ) > 12 then
      raise exception 'user_interests_limit_exceeded'
        using errcode = '23514';
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.assert_user_interests_limit()
  from public, anon, authenticated;

alter table public.user_interests enable row level security;

drop trigger if exists user_interests_limit_before_insert
  on public.user_interests;
create trigger user_interests_limit_before_insert
  before insert on public.user_interests
  for each row execute function public.enforce_user_interests_limit();

drop trigger if exists user_interests_limit_after_insert
  on public.user_interests;
create trigger user_interests_limit_after_insert
  after insert on public.user_interests
  referencing new table as new_rows
  for each statement execute function public.assert_user_interests_limit();

commit;

-- Manual SQL Editor DDL can leave PostgREST serving a stale schema cache.
notify pgrst, 'reload schema';

-- Quiz grading + poll voting/results (Preview / Mihni Test only).
--
-- Applies immediately after 20261219122000_quizzes_polls_schema.sql.
-- Until this file is applied, quiz answering and poll voting must stay
-- out of the UI: 122000 alone has no safe grading or aggregate path.
--
-- Security shape:
-- * quiz_options.is_correct and quiz_questions.explanation have no
--   client SELECT grant (122000). grade_quiz() is SECURITY DEFINER,
--   reads the answer key server-side, stores the attempt, and returns
--   only the caller's score, per-question correctness, and explanations.
--   It never returns the correct option id. This is a learning quiz,
--   not a certification exam: explanations after answering are intended,
--   attempts are capped at 10 per user per quiz per day, and a score
--   here must never be presented as a verified skill or badge.
-- * Poll votes are one row per user per poll (PK in 122000), written
--   only through cast_poll_vote() (direct client writes are revoked
--   below). poll_results() returns aggregates computed from real vote
--   rows plus the caller's own choice; individual votes of other users
--   are never readable. Vote changes are capped at 20 per day.
-- * Publishing is guarded: a published quiz needs >=1 question, every
--   question >=2 options with exactly 1 correct; a published poll needs
--   >=2 options. Questions/options can only be edited while the parent
--   quiz/poll is a draft, so a live answer key cannot change under
--   learners who already attempted it. Unpublish to edit.
-- * Lesson attachment is tightened to the lesson author. The live
--   Mihni Test schema names that column author_id while the repo
--   learning migration used owner_id, so the column is detected at
--   apply time instead of being hard-coded either way.
--
-- Rollback (Test only): drop functions grade_quiz, cast_poll_vote,
-- poll_results, quiz_is_visible, poll_is_visible; drop table
-- quiz_attempts; restore 122000 policies/grants if needed.

begin;

-- Fail before changing anything if this is not the expected schema.
do $$
begin
  if to_regclass('public.quizzes') is null
     or to_regclass('public.quiz_questions') is null
     or to_regclass('public.quiz_options') is null
     or to_regclass('public.polls') is null
     or to_regclass('public.poll_options') is null
     or to_regclass('public.poll_votes') is null
     or to_regclass('public.lessons') is null
     or to_regclass('public.content_series') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.blocks') is null
     or to_regprocedure('public.pair_blocked(uuid)') is null then
    raise exception 'quiz/poll grading schema mismatch: apply 20261219122000 first';
  end if;
end
$$;

-- ------------------------------------------------- lesson-author attach
-- Recreate quiz/poll insert+update policies with a lesson-author check
-- using whichever author column the live lessons table actually has.
do $$
declare
  author_col text;
begin
  select column_name into author_col
  from information_schema.columns
  where table_schema = 'public' and table_name = 'lessons'
    and column_name in ('author_id', 'owner_id')
  order by case column_name when 'author_id' then 0 else 1 end
  limit 1;
  if author_col is null then
    raise exception 'lessons author column not found (expected author_id or owner_id)';
  end if;

  execute 'drop policy if exists "owners manage their quizzes (insert)" on public.quizzes';
  execute format(
    'create policy "owners manage their quizzes (insert)" on public.quizzes '
    'for insert to authenticated with check ('
    '  owner_id = (select auth.uid())'
    '  and status in (''draft'', ''published'')'
    '  and (lesson_id is null or exists ('
    '    select 1 from public.lessons l'
    '    where l.id = lesson_id and l.%I = (select auth.uid())'
    '  ))'
    ')', author_col);

  execute 'drop policy if exists "owners manage their quizzes (update)" on public.quizzes';
  execute format(
    'create policy "owners manage their quizzes (update)" on public.quizzes '
    'for update to authenticated '
    'using (owner_id = (select auth.uid()) and status <> ''removed'') '
    'with check ('
    '  owner_id = (select auth.uid())'
    '  and status in (''draft'', ''published'')'
    '  and (lesson_id is null or exists ('
    '    select 1 from public.lessons l'
    '    where l.id = lesson_id and l.%I = (select auth.uid())'
    '  ))'
    ')', author_col);

  execute 'drop policy if exists "owners manage their polls (insert)" on public.polls';
  execute format(
    'create policy "owners manage their polls (insert)" on public.polls '
    'for insert to authenticated with check ('
    '  owner_id = (select auth.uid())'
    '  and status in (''draft'', ''published'')'
    '  and (lesson_id is null or exists ('
    '    select 1 from public.lessons l'
    '    where l.id = lesson_id and l.%I = (select auth.uid())'
    '  ))'
    ')', author_col);

  execute 'drop policy if exists "owners manage their polls (update)" on public.polls';
  execute format(
    'create policy "owners manage their polls (update)" on public.polls '
    'for update to authenticated '
    'using (owner_id = (select auth.uid()) and status <> ''removed'') '
    'with check ('
    '  owner_id = (select auth.uid())'
    '  and status in (''draft'', ''published'')'
    '  and (lesson_id is null or exists ('
    '    select 1 from public.lessons l'
    '    where l.id = lesson_id and l.%I = (select auth.uid())'
    '  ))'
    ')', author_col);
end
$$;

-- ------------------------------------------------------- publish guards
create or replace function public.validate_quiz_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' then
    if not exists (
      select 1 from public.quiz_questions q where q.quiz_id = new.id
    ) then
      raise exception 'quiz_needs_questions' using errcode = '23514';
    end if;
    if exists (
      select 1
      from public.quiz_questions q
      left join public.quiz_options o on o.question_id = q.id
      where q.quiz_id = new.id
      group by q.id
      having count(o.id) < 2
          or count(o.id) filter (where o.is_correct) <> 1
    ) then
      raise exception 'quiz_question_needs_two_options_one_correct'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.validate_poll_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and (
    select count(*) from public.poll_options o where o.poll_id = new.id
  ) < 2 then
    raise exception 'poll_needs_two_options' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_quiz_publish() from public, anon, authenticated;
revoke all on function public.validate_poll_publish() from public, anon, authenticated;

drop trigger if exists quizzes_validate_publish on public.quizzes;
create trigger quizzes_validate_publish
  before insert or update on public.quizzes
  for each row execute function public.validate_quiz_publish();

drop trigger if exists polls_validate_publish on public.polls;
create trigger polls_validate_publish
  before insert or update on public.polls
  for each row execute function public.validate_poll_publish();

-- ------------------------------------------- edit only while parent draft
drop policy if exists "owners manage quiz questions (insert)" on public.quiz_questions;
create policy "owners manage quiz questions (insert)"
  on public.quiz_questions for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_id
        and q.owner_id = (select auth.uid())
        and q.status = 'draft'
    )
  );

drop policy if exists "owners manage quiz questions (update)" on public.quiz_questions;
create policy "owners manage quiz questions (update)"
  on public.quiz_questions for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.status = 'draft'
    )
  )
  with check (owner_id = (select auth.uid()));

drop policy if exists "owners manage quiz questions (delete)" on public.quiz_questions;
create policy "owners manage quiz questions (delete)"
  on public.quiz_questions for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.status = 'draft'
    )
  );

drop policy if exists "owners manage quiz options (insert)" on public.quiz_options;
create policy "owners manage quiz options (insert)"
  on public.quiz_options for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id
        and qq.owner_id = (select auth.uid())
        and q.status = 'draft'
    )
  );

drop policy if exists "owners manage quiz options (update)" on public.quiz_options;
create policy "owners manage quiz options (update)"
  on public.quiz_options for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id and q.status = 'draft'
    )
  )
  with check (owner_id = (select auth.uid()));

drop policy if exists "owners manage quiz options (delete)" on public.quiz_options;
create policy "owners manage quiz options (delete)"
  on public.quiz_options for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id and q.status = 'draft'
    )
  );

drop policy if exists "owners manage poll options (insert)" on public.poll_options;
create policy "owners manage poll options (insert)"
  on public.poll_options for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.owner_id = (select auth.uid())
        and p.status = 'draft'
    )
  );

drop policy if exists "owners manage poll options (update)" on public.poll_options;
create policy "owners manage poll options (update)"
  on public.poll_options for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id and p.status = 'draft'
    )
  )
  with check (owner_id = (select auth.uid()));

drop policy if exists "owners manage poll options (delete)" on public.poll_options;
create policy "owners manage poll options (delete)"
  on public.poll_options for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id and p.status = 'draft'
    )
  );

create index if not exists quizzes_lesson_status_idx
  on public.quizzes (lesson_id, status);
create index if not exists polls_lesson_status_idx
  on public.polls (lesson_id, status);
create index if not exists poll_votes_option_idx
  on public.poll_votes (option_id);

-- ------------------------------------------------------------- attempts
create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Chosen option per question, as submitted. Private to the learner;
  -- not in any client grant (the RPC result is the read path).
  answers jsonb not null,
  score integer not null check (score >= 0),
  total integer not null check (total > 0),
  created_at timestamptz not null default now(),
  check (score <= total)
);

create index quiz_attempts_user_quiz_idx
  on public.quiz_attempts (user_id, quiz_id, created_at desc);

alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_attempts from anon, authenticated;
-- Learners may read their own attempt history (score/total only).
-- Writes happen exclusively inside grade_quiz().
grant select (id, quiz_id, score, total, created_at)
  on public.quiz_attempts to authenticated;
create policy "learners read only their own attempts"
  on public.quiz_attempts for select
  to authenticated
  using (user_id = (select auth.uid()));

-- --------------------------------------------------- visibility helpers
-- SECURITY DEFINER so the lesson/series checks are not distorted by the
-- caller's row visibility; returns a boolean only. The lesson author
-- column is never referenced: attachment already guarantees the quiz/
-- poll owner authored the lesson, so pair_blocked(owner) covers blocks.
create or replace function public.quiz_is_visible(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.quizzes q
    where q.id = p_quiz_id
      and (
        q.owner_id = (select auth.uid())
        or (
          q.status = 'published'
          and exists (select 1 from public.profiles pr where pr.id = q.owner_id and pr.username is not null)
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
            )
          )
        )
      )
  );
$$;

create or replace function public.poll_is_visible(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.polls p
    where p.id = p_poll_id
      and (
        p.owner_id = (select auth.uid())
        or (
          p.status = 'published'
          and exists (select 1 from public.profiles pr where pr.id = p.owner_id and pr.username is not null)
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
            )
          )
        )
      )
  );
$$;

revoke all on function public.quiz_is_visible(uuid) from public;
revoke all on function public.poll_is_visible(uuid) from public;
grant execute on function public.quiz_is_visible(uuid) to anon, authenticated;
grant execute on function public.poll_is_visible(uuid) to anon, authenticated;

-- -------------------------------------------------------------- grading
-- p_answers: jsonb object mapping question_id -> chosen option_id.
-- Unanswered questions count as incorrect. Unknown question/option ids
-- are rejected so a forged payload cannot probe the answer key.
create or replace function public.grade_quiz(p_quiz_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_quiz public.quizzes%rowtype;
  v_total integer;
  v_score integer;
  v_attempt_id uuid;
  v_results jsonb;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'answers_must_be_object' using errcode = '22023';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found or v_quiz.status = 'removed' then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  -- Owner may grade a draft (preview); everyone else needs a visible
  -- published quiz. Blocked pairs get the same error as missing.
  if v_quiz.owner_id <> v_uid
     and (v_quiz.status <> 'published' or not public.quiz_is_visible(p_quiz_id)) then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;

  select count(*) into v_total
  from public.quiz_questions where quiz_id = p_quiz_id;
  if v_total = 0 then
    raise exception 'quiz_has_no_questions' using errcode = '23514';
  end if;
  if (select count(*) from jsonb_object_keys(p_answers)) > v_total then
    raise exception 'too_many_answers' using errcode = '22023';
  end if;

  -- Every submitted pair must reference a real question of this quiz and
  -- a real option of that question.
  if exists (
    select 1
    from jsonb_each_text(p_answers) a(question_key, option_key)
    where a.question_key !~ '^[0-9a-fA-F-]{36}$'
       or a.option_key !~ '^[0-9a-fA-F-]{36}$'
       or not exists (
         select 1
         from public.quiz_questions q
         join public.quiz_options o on o.question_id = q.id
         where q.quiz_id = p_quiz_id
           and q.id = a.question_key::uuid
           and o.id = a.option_key::uuid
       )
  ) then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;

  if (
    select count(*) from public.quiz_attempts
    where user_id = v_uid and quiz_id = p_quiz_id
      and created_at > now() - interval '1 day'
  ) >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  select
    count(*) filter (where chosen.is_correct),
    jsonb_agg(
      jsonb_build_object(
        'question_id', q.id,
        'is_correct', coalesce(chosen.is_correct, false),
        'explanation', q.explanation
      ) order by q.position
    )
  into v_score, v_results
  from public.quiz_questions q
  left join public.quiz_options chosen
    on chosen.question_id = q.id
   and chosen.id = nullif(p_answers ->> q.id::text, '')::uuid
  where q.quiz_id = p_quiz_id;

  insert into public.quiz_attempts (quiz_id, user_id, answers, score, total)
  values (p_quiz_id, v_uid, p_answers, v_score, v_total)
  returning id into v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'score', v_score,
    'total', v_total,
    'results', coalesce(v_results, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.grade_quiz(uuid, jsonb) from public, anon;
grant execute on function public.grade_quiz(uuid, jsonb) to authenticated;

-- ------------------------------------------------------------ poll RPCs
alter table public.poll_votes
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists change_count integer not null default 0;

-- Votes are written only through cast_poll_vote(); direct writes would
-- bypass the open/visible checks and the change cap.
revoke insert, update, delete on public.poll_votes from authenticated;
drop policy if exists "users vote on open visible polls" on public.poll_votes;
drop policy if exists "users can change their own vote while open" on public.poll_votes;
drop policy if exists "users can retract their own vote" on public.poll_votes;

create or replace function public.poll_results(p_poll_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  if not public.poll_is_visible(p_poll_id) then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  select jsonb_build_object(
    'total', coalesce(sum(v.votes), 0),
    'my_option_id', (
      select pv.option_id from public.poll_votes pv
      where pv.poll_id = p_poll_id and pv.user_id = v_uid
    ),
    'options', coalesce(
      jsonb_agg(
        jsonb_build_object('option_id', o.id, 'votes', v.votes)
        order by o.position
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.poll_options o
  left join lateral (
    select count(*)::bigint as votes
    from public.poll_votes pv
    where pv.poll_id = p_poll_id and pv.option_id = o.id
  ) v on true
  where o.poll_id = p_poll_id;
  return v_result;
end;
$$;

revoke all on function public.poll_results(uuid) from public;
grant execute on function public.poll_results(uuid) to anon, authenticated;

-- p_option_id null retracts the caller's vote. Returns poll_results().
create or replace function public.cast_poll_vote(p_poll_id uuid, p_option_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_poll public.polls%rowtype;
  v_existing public.poll_votes%rowtype;
  v_has_existing boolean;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select * into v_poll from public.polls where id = p_poll_id;
  if not found
     or v_poll.status <> 'published'
     or not public.poll_is_visible(p_poll_id) then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  if v_poll.closes_at is not null and v_poll.closes_at <= now() then
    raise exception 'poll_closed' using errcode = '23514';
  end if;
  if p_option_id is not null and not exists (
    select 1 from public.poll_options o
    where o.id = p_option_id and o.poll_id = p_poll_id
  ) then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  select * into v_existing
  from public.poll_votes
  where poll_id = p_poll_id and user_id = v_uid
  for update;
  v_has_existing := found;

  if p_option_id is null then
    delete from public.poll_votes
    where poll_id = p_poll_id and user_id = v_uid;
  elsif not v_has_existing then
    insert into public.poll_votes (poll_id, option_id, user_id)
    values (p_poll_id, p_option_id, v_uid);
  elsif v_existing.option_id <> p_option_id then
    if v_existing.updated_at <= now() - interval '1 day' then
      update public.poll_votes
      set option_id = p_option_id, change_count = 1, updated_at = now()
      where poll_id = p_poll_id and user_id = v_uid;
    elsif v_existing.change_count >= 20 then
      raise exception 'rate_limited' using errcode = '54000';
    else
      update public.poll_votes
      set option_id = p_option_id,
          change_count = v_existing.change_count + 1,
          updated_at = now()
      where poll_id = p_poll_id and user_id = v_uid;
    end if;
  end if;

  return public.poll_results(p_poll_id);
end;
$$;

revoke all on function public.cast_poll_vote(uuid, uuid) from public, anon;
grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

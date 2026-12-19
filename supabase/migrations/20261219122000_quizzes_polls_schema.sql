-- Phase 1E schema (Preview / Mihni Test only): quizzes and polls.
--
-- HARDENED BY 20261219192000_quiz_poll_grading.sql, which must be applied
-- immediately after this file in the same maintenance window: it adds
-- server-side grading (grade_quiz), aggregate poll results
-- (poll_results / cast_poll_vote), quiz_attempts, publish guards, and
-- locks question/option editing once a quiz/poll is published. Do not
-- expose quiz answering or poll voting in UI until 192000 is applied.
--
-- Live-schema note: Mihni Test lessons/content_series use author_id
-- (see 20261219180000_learning_read_repair.sql), while the repo learning
-- migration used owner_id. This file therefore never references the
-- lesson author column by name; lesson attachment is checked through
-- RLS-filtered visibility here and tightened to "lesson author only" by
-- 192000, which detects the live column name dynamically.
--
-- Security shape:
-- * quiz_options.is_correct is NEVER granted to anon/authenticated, so the
--   answer key cannot be read through the API. Grading must happen in a
--   server-side function/route that reads it with elevated rights and
--   returns only the learner's own result. Until that exists, do not
--   expose quiz answering in UI and do not claim scores are saved.
-- * Poll votes are private rows (one per user per poll); only aggregate
--   counts computed from real rows may ever be displayed. No stored
--   counters, so counts cannot be forged by editing a number.
-- * Visibility mirrors lessons: published quiz/poll attached to a visible
--   lesson (or standalone published), hidden from blocked pairs.
--
-- Rollback (Test only): drop table public.poll_votes, public.poll_options,
-- public.polls, public.quiz_options, public.quiz_questions, public.quizzes;

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null check (position between 1 and 50),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 500),
  explanation text check (
    explanation is null or char_length(btrim(explanation)) between 1 and 1000
  ),
  constraint quiz_questions_position_unique
    unique (quiz_id, position) deferrable initially deferred
);

create table public.quiz_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null
    references public.quiz_questions (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null check (position between 1 and 6),
  label text not null check (char_length(btrim(label)) between 1 and 200),
  -- Answer key. Deliberately absent from every client grant below.
  is_correct boolean not null default false,
  constraint quiz_options_position_unique
    unique (question_id, position) deferrable initially deferred
);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 300),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'removed')),
  closes_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at is null or closes_at > created_at)
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null check (position between 1 and 6),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  constraint poll_options_position_unique
    unique (poll_id, position) deferrable initially deferred
);

create table public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_options enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

revoke all on public.quizzes, public.quiz_questions, public.quiz_options,
  public.polls, public.poll_options, public.poll_votes
  from anon, authenticated;

grant select (id, owner_id, lesson_id, title, status, created_at, updated_at)
  on public.quizzes to anon, authenticated;
grant insert (owner_id, lesson_id, title, status)
  on public.quizzes to authenticated;
grant update (title, status, lesson_id) on public.quizzes to authenticated;
grant delete on public.quizzes to authenticated;

grant select (id, quiz_id, owner_id, position, prompt)
  on public.quiz_questions to anon, authenticated;
-- explanation is revealed only after answering; keep it owner-only until
-- the grading endpoint exists. Owners read it via the owner policy below
-- only if granted, so grant it but the select policy restricts rows --
-- column grants cannot vary per row, therefore explanation is NOT granted
-- to clients at all in this slice.
grant insert (quiz_id, owner_id, position, prompt, explanation)
  on public.quiz_questions to authenticated;
grant update (position, prompt, explanation)
  on public.quiz_questions to authenticated;
grant delete on public.quiz_questions to authenticated;

grant select (id, question_id, owner_id, position, label)
  on public.quiz_options to anon, authenticated;
grant insert (question_id, owner_id, position, label, is_correct)
  on public.quiz_options to authenticated;
grant update (position, label, is_correct)
  on public.quiz_options to authenticated;
grant delete on public.quiz_options to authenticated;

grant select (id, owner_id, lesson_id, question, status, closes_at, created_at, updated_at)
  on public.polls to anon, authenticated;
grant insert (owner_id, lesson_id, question, status, closes_at)
  on public.polls to authenticated;
grant update (question, status, closes_at, lesson_id)
  on public.polls to authenticated;
grant delete on public.polls to authenticated;

grant select (id, poll_id, owner_id, position, label)
  on public.poll_options to anon, authenticated;
grant insert (poll_id, owner_id, position, label)
  on public.poll_options to authenticated;
grant update (position, label) on public.poll_options to authenticated;
grant delete on public.poll_options to authenticated;

-- Votes: a user can see and change only their own vote. Aggregates need a
-- separate server-side/definer read path designed with the UI slice.
grant select (poll_id, option_id, user_id, created_at)
  on public.poll_votes to authenticated;
grant insert (poll_id, option_id, user_id)
  on public.poll_votes to authenticated;
grant update (option_id) on public.poll_votes to authenticated;
grant delete on public.poll_votes to authenticated;

-- Visibility helper pattern (repeated inline): published, not blocked,
-- and attached lesson (if any) visible under lessons RLS.
create policy "published quizzes are readable"
  on public.quizzes for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      status = 'published'
      and not public.pair_blocked(owner_id)
      and (lesson_id is null or exists (
        select 1 from public.lessons l where l.id = lesson_id
      ))
    )
  );

create policy "owners manage their quizzes (insert)"
  on public.quizzes for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
    and (lesson_id is null or exists (
      -- RLS-filtered: the caller can only see their own drafts and
      -- published lessons. 192000 tightens this to lesson-author-only
      -- once it can detect the live author column name.
      select 1 from public.lessons l where l.id = lesson_id
    ))
  );

create policy "owners manage their quizzes (update)"
  on public.quizzes for update
  to authenticated
  using (owner_id = (select auth.uid()) and status <> 'removed')
  with check (owner_id = (select auth.uid()) and status in ('draft', 'published'));

create policy "owners manage their quizzes (delete)"
  on public.quizzes for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "quiz questions follow quiz visibility"
  on public.quiz_questions for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.quizzes q where q.id = quiz_id)
  );

create policy "owners manage quiz questions (insert)"
  on public.quiz_questions for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.owner_id = (select auth.uid())
    )
  );

create policy "owners manage quiz questions (update)"
  on public.quiz_questions for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners manage quiz questions (delete)"
  on public.quiz_questions for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "quiz options follow question visibility"
  on public.quiz_options for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.quiz_questions qq where qq.id = question_id
    )
  );

create policy "owners manage quiz options (insert)"
  on public.quiz_options for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.quiz_questions qq
      where qq.id = question_id and qq.owner_id = (select auth.uid())
    )
  );

create policy "owners manage quiz options (update)"
  on public.quiz_options for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners manage quiz options (delete)"
  on public.quiz_options for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "published polls are readable"
  on public.polls for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or (
      status = 'published'
      and not public.pair_blocked(owner_id)
      and (lesson_id is null or exists (
        select 1 from public.lessons l where l.id = lesson_id
      ))
    )
  );

create policy "owners manage their polls (insert)"
  on public.polls for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status in ('draft', 'published')
    and (lesson_id is null or exists (
      -- RLS-filtered: the caller can only see their own drafts and
      -- published lessons. 192000 tightens this to lesson-author-only
      -- once it can detect the live author column name.
      select 1 from public.lessons l where l.id = lesson_id
    ))
  );

create policy "owners manage their polls (update)"
  on public.polls for update
  to authenticated
  using (owner_id = (select auth.uid()) and status <> 'removed')
  with check (owner_id = (select auth.uid()) and status in ('draft', 'published'));

create policy "owners manage their polls (delete)"
  on public.polls for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "poll options follow poll visibility"
  on public.poll_options for select
  to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.polls p where p.id = poll_id)
  );

create policy "owners manage poll options (insert)"
  on public.poll_options for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id and p.owner_id = (select auth.uid())
    )
  );

create policy "owners manage poll options (update)"
  on public.poll_options for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners manage poll options (delete)"
  on public.poll_options for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "users read only their own vote"
  on public.poll_votes for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Vote only on a visible, published, still-open poll, for an option that
-- belongs to that poll. The polls/options subqueries are RLS-filtered.
create policy "users vote on open visible polls"
  on public.poll_votes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.status = 'published'
        and (p.closes_at is null or p.closes_at > now())
    )
    and exists (
      select 1 from public.poll_options o
      where o.id = option_id and o.poll_id = poll_votes.poll_id
    )
  );

create policy "users can change their own vote while open"
  on public.poll_votes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.status = 'published'
        and (p.closes_at is null or p.closes_at > now())
    )
    and exists (
      select 1 from public.poll_options o
      where o.id = option_id and o.poll_id = poll_votes.poll_id
    )
  );

create policy "users can retract their own vote"
  on public.poll_votes for delete
  to authenticated
  using (user_id = (select auth.uid()));

create trigger quizzes_set_updated_at
  before update on public.quizzes
  for each row execute function public.set_profile_updated_at();
create trigger polls_set_updated_at
  before update on public.polls
  for each row execute function public.set_profile_updated_at();

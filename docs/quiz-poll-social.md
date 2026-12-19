# Quiz / Poll + Social v1 — apply & verification guide

Status: **implemented and tested locally; NOT applied to Mihni Test,
NOT merged, NOT deployed.** Apply on Mihni Test only, after Gate 0.2
decisions, in this exact order in one maintenance window:

1. `supabase/migrations/20261219122000_quizzes_polls_schema.sql`
   (adapted: it no longer references `lessons.owner_id`, which does not
   exist on the live `author_id` schema)
2. `supabase/migrations/20261219192000_quiz_poll_grading.sql`
3. `supabase/migrations/20261219193000_social_reactions_comments_saves_follows.sql`

Each file fails early with a clear exception if its prerequisites are
missing. 192000 detects whether `lessons` uses `author_id` (live) or
`owner_id` (repo migration) and builds the lesson-attach policies
accordingly — do not hand-edit that detection.

## What ships

- **Quiz**: questions/options readable when published; `is_correct` and
  `explanation` have no client SELECT grant. `grade_quiz(quiz_id,
  answers jsonb)` (authenticated, SECURITY DEFINER) grades server-side,
  stores a `quiz_attempts` row, returns score + per-question
  correctness + explanations, never the correct option id.
  Cap: 10 attempts/user/quiz/day. Learning quiz only — a score is
  **not** a verified skill, badge, or trust signal.
- **Poll**: one vote per user (`poll_votes` PK), written only via
  `cast_poll_vote(poll_id, option_id)` (`null` retracts; max 20 vote
  changes/day). `poll_results(poll_id)` returns aggregates from real
  rows + the caller's own choice; other users' votes are unreadable.
- **Publish guards**: published quiz needs ≥1 question, each with ≥2
  options and exactly 1 correct; published poll needs ≥2 options.
  Questions/options are editable only while the parent is a draft.
- **Social**: `post_reactions` (like/insightful/support, one per
  user/post, no self-reactions), `post_comments` (1–1000 chars, post
  author can delete comments on their post), `post_saves` (private),
  `follows` (no self-follow). Counts only via aggregate RPCs
  (`post_social_counts`, `profile_follow_counts`); no stored counters.
- **Safety**: blocked pairs cannot see/react/comment/follow/grade/vote;
  blocking deletes follow edges both ways. Reports accept
  `comment`/`quiz`/`poll` targets (visible, not own). DB rate limits:
  comments 10/10min, reactions 60/h, follows 60/h, saves 120/h,
  reports 20/day.
- **UI**: quiz/poll cards under each published lesson
  (`/learn/[seriesId]`), reaction/save/comment bar on home + profile
  post cards, follow button + counts on `/pro/[username]`. If the
  migrations are not applied yet, these components render nothing and
  existing pages behave exactly as before.

## Seeding a quiz/poll (until a creation UI exists)

Creation must go draft → content → publish (the publish guard rejects
empty content). As the lesson author, through the API or SQL editor
with the author's `owner_id`:

```sql
-- quiz
insert into public.quizzes (owner_id, lesson_id, title)
values ('<author-uuid>', '<lesson-uuid>', 'اختبار الدرس') returning id;
insert into public.quiz_questions (quiz_id, owner_id, position, prompt, explanation)
values ('<quiz-uuid>', '<author-uuid>', 1, 'السؤال؟', 'الشرح بعد الإجابة') returning id;
insert into public.quiz_options (question_id, owner_id, position, label, is_correct)
values ('<question-uuid>', '<author-uuid>', 1, 'اختيار أ', true),
       ('<question-uuid>', '<author-uuid>', 2, 'اختيار ب', false);
update public.quizzes set status = 'published' where id = '<quiz-uuid>';

-- poll
insert into public.polls (owner_id, lesson_id, question)
values ('<author-uuid>', '<lesson-uuid>', 'سؤال الاستطلاع؟') returning id;
insert into public.poll_options (poll_id, owner_id, position, label)
values ('<poll-uuid>', '<author-uuid>', 1, 'أ'),
       ('<poll-uuid>', '<author-uuid>', 2, 'ب');
update public.polls set status = 'published' where id = '<poll-uuid>';
```

## Verification after applying (Mihni Test, two real accounts)

1. As learner B: `select is_correct from quiz_options` → permission
   denied. Same for `explanation` on `quiz_questions`.
2. B grades a quiz → score returned, one `quiz_attempts` row, B cannot
   read A's attempts, B cannot insert an attempt directly.
3. B votes, changes vote → `poll_results` total stays 1; direct
   `insert into poll_votes` → permission denied.
4. B reacts/comments/saves/follows A; counts RPCs match real rows;
   A cannot react to A's own post.
5. A blocks B → follow edges gone; B cannot see/grade/vote/comment/
   react/follow; B can still report nothing of A's (targets invisible).
6. Spam 11 comments in 10 minutes → 11th rejected `rate_limited`.

Local evidence before handoff: the three migrations were applied to
real Postgres (PGlite) on both `author_id` and `owner_id` lesson
shapes with a 3-account RLS/RPC harness — 94/94 checks passed —
plus unit tests, typecheck, and lint. That does **not** replace the
two-account check on Mihni Test above.

## Known limits / blockers (do not promise these)

- **No creation UI** for quizzes/polls yet; content is seeded as above.
  Standalone (non-lesson) quizzes/polls exist in schema but have no UI
  surface; only lesson-attached ones render.
- **No notifications** for follows/comments/reactions/quiz results.
  Needs its own trigger-written design; nothing in UI promises it.
- Comments load the first 100, no pagination or threading; comment
  `removed` status is manual moderation only (no admin UI).
- No realtime updates; counts refresh after the viewer's own actions.
- Quiz explanations are revealed after answering by design (learning),
  so retakes can reach full score; never present scores as verified.

-- Gate 0.2 Migration B: restore the reviewer-published condition that the
-- safety migration (20261130160000) dropped from the review insert policy,
-- preserving reviewee-published and block enforcement in both directions.
-- Apply to Mihni Test first; Production only after Gate 0.2 closure and a
-- separate explicit owner approval.
--
-- Both historical policy names are dropped with IF EXISTS because the
-- services migration created "published profiles can review others" while
-- the safety migration recreated the policy as "reviewers can add reviews";
-- whichever name a given database actually holds, exactly one insert
-- policy remains after this migration.

drop policy if exists "reviewers can add reviews" on public.reviews;
drop policy if exists "published profiles can review others" on public.reviews;

create policy "reviewers can add reviews"
  on public.reviews for insert
  to authenticated
  with check (
    reviewer_id = auth.uid()
    and reviewer_id <> reviewee_id
    and exists (
      select 1 from public.profiles p
      where p.id = reviewer_id and p.username is not null
    )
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

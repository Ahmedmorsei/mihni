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
--
-- Verified schema (20261130150000 + app code): public.reviews has
-- reviewer_id/reviewee_id/rating/body; there is no course_id, title,
-- updated_at, or is_published column. "Published" means
-- profiles.username is not null. The preflight below fails loudly with a
-- schema-mismatch message instead of applying policy SQL against a
-- different reviews table; it changes no data.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reviews'
      and column_name = 'reviewer_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reviews'
      and column_name = 'reviewee_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'username'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'blocks'
      and column_name = 'blocker_id'
  ) then
    raise exception 'reviews schema mismatch: expected reviewer_id/reviewee_id, profiles.username, blocks.blocker_id';
  end if;
end
$$;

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

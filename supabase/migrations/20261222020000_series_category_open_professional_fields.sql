-- Open series categories to every professional field.
--
-- Evidence (Mihni Test logs, 2026-12-22): 11 series inserts failed with
-- SQLSTATE 23514 on content_series_category_check. That manually-created
-- live constraint only allowed learning/quran/fiqh/seerah/family/other,
-- while the column default is 'general' and the UI sends free professional
-- categories (e.g. "Web Development") or an empty category normalised to
-- 'general' -- so every real insert was rejected. Mihni is a professional
-- learning space for all fields, not a single-topic catalogue.
--
-- This migration drops only that narrow category enumeration. It keeps
-- the category length rule (1..60 after trim) and the 'general' default,
-- normalises blank optional text already stored, and deliberately does
-- not touch the live RLS policies or grants. Apply on Mihni Test first.
-- No Production change is authorized by this file.

begin;

-- Fail closed if this is not the documented author_id schema.
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'content_series'
      and column_name = 'category'
  ) then
    raise exception 'series category schema mismatch: content_series.category missing';
  end if;
end
$$;

-- The narrow enumeration is the confirmed blocker; drop only it.
alter table public.content_series
  drop constraint if exists content_series_category_check;

-- Normalise stored blanks so the length rule below can never fail on
-- legacy rows: blank category becomes the default, blank optional
-- description/cover become NULL (cover_url must be https or NULL).
update public.content_series
set category = 'general'
where category is null or btrim(category) = '';

update public.content_series
set category = btrim(category)
where category <> btrim(category);

update public.content_series
set description = null
where description is not null and btrim(description) = '';

update public.content_series
set cover_url = null
where cover_url is not null and btrim(cover_url) = '';

-- Keep the deterministic default and the 1..60 length rule; categories
-- stay free text so any professional field can be named.
alter table public.content_series
  alter column category set default 'general',
  alter column category set not null;

alter table public.content_series
  drop constraint if exists content_series_category_length_check;

alter table public.content_series
  add constraint content_series_category_length_check
    check (char_length(btrim(category)) between 1 and 60);

commit;

notify pgrst, 'reload schema';

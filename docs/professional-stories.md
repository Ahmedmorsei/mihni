# Professional Stories v1 (Preview / Mihni Test only)

Familiar 24-hour image/text stories on Home, in Mihni's pastel
identity, Arabic RTL + English LTR. No view counts, no seen-by list,
no fake rings or numbers.

## What shipped in this slice

- Migration `20261219211000_professional_stories.sql` (apply after
  `20261219210000_profile_cover_follow_lists.sql`, Mihni Test first):
  - `public.stories`: `kind` image/text, body/caption ≤ 280 chars,
    mandatory alt text for images, fixed pastel `background` palette.
  - Lifetime is exactly 24 hours, stamped by a BEFORE INSERT trigger
    from the server clock; `created_at`/`expires_at` are not in any
    client grant, and a check constraint pins
    `expires_at = created_at + 24h`.
  - Private `story-media` bucket (jpeg/png/webp, 5 MiB, no SVG/video).
    Objects live under `{author_id}/…`; reads require a linked ACTIVE
    story by a published author and no blocked pair, so orphan and
    expired objects stay owner-only. Display uses signed URLs whose
    TTL never outlives the soonest expiry in the batch (≤ 1h).
  - RLS: active + published author + not blocked to read; published
    profile to publish (image rows must reference an existing object
    under the author's own prefix); owner-only delete; no UPDATE
    anywhere (stories are immutable). 30 stories/day/author rate
    limit in the database.
  - Reports gain the `story` target (active, visible, not own),
    preserving all previous targets.
- `src/lib/stories.ts`: validation mirroring the DB, grouping
  (own first, then latest), fetch + signed URLs, publish with
  rollback, owner delete (row, then object).
- `src/components/StoriesBar.tsx`: tray with add tile, full-screen
  viewer (progress segments, auto-advance with pause, tap zones,
  keyboard with RTL-aware arrows, Escape), composer (text with
  pastel backgrounds; image re-encoded client-side via the post-media
  helper so EXIF/GPS is stripped before upload, alt text required).
  Owner delete, report, and block live in the viewer; blocking hides
  the author's stories immediately after reload.
- Home: `StoriesBar` in the central feed replaces the old
  stories-like profile row and the desktop "faces" rail section;
  suggestions now use the full profile list.
- i18n: `stories.*` namespace in Arabic and English;
  `ReportButton`/`BlockButton` gained optional label props
  (defaults unchanged) so the viewer is fully localized.

## Honest limits

- Expired rows/objects become unreadable at expiry but are not
  physically deleted by SQL (cascade cannot delete storage objects).
  Owners can delete their own at any time; a periodic cleanup job
  (service role) should purge expired rows + objects. Until then
  they are owner-only orphans, never public.
- No story replies, reactions, highlights, close-friends, or
  seen-by in v1. No notifications for stories.
- Static migration tests pin the security surface; real RLS behavior
  still needs the two-account harness on Mihni Test after applying
  the migration (blocked pair, expired story, report own story,
  delete other's story, signed URL after expiry).

## Rollback (Test only)

Drop `public.stories` and `public.stamp_story_expiry()`, delete the
`story-media` bucket, restore the reports constraint/policy from
`20261219193000`, and revert this slice's code.

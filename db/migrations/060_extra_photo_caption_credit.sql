-- 060: Caption + credit for each additional photo.
-- ----------------------------------------------------------------------------
-- Additional photos now run through the article body rather than sitting in a
-- gallery below the fold, so each one needs its own caption and credit the way
-- the hero already has photo_caption / photo_credit. A photo dropped into the
-- middle of a story with no credit under it is a problem for the photographer
-- as much as for the reader.
--
-- Three parallel arrays rather than one jsonb blob: extra_photo_urls is already
-- text[] and is read in a dozen places, so this is purely additive and nothing
-- existing has to be migrated or re-parsed. Both write paths zip the three
-- arrays together BEFORE dropping blank rows (zipPhotoRows in
-- lib/story-photos.ts), so index i of each array always describes the same
-- photo. Readers tolerate a short captions/credits array anyway - a story
-- saved before this migration simply has none.
--
-- Idempotent + manual-apply (Supabase SQL editor), same style as 002-059.
-- ----------------------------------------------------------------------------

alter table public.stories
  add column if not exists extra_photo_captions text[] not null default '{}',
  add column if not exists extra_photo_credits  text[] not null default '{}';

alter table public.admin_stories
  add column if not exists extra_photo_captions text[] not null default '{}',
  add column if not exists extra_photo_credits  text[] not null default '{}';

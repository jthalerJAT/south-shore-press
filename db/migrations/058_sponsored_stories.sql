-- 058: Sponsored stories.
-- A paid-placement flag on stories (and admin drafts). When true, the byline
-- renders "Sponsored Story by ..." on the public article page and in the
-- Newspaper Creator / press PDF. The flag is copied into np_items.data when a
-- story is placed on a newspaper page, so existing placed stories are
-- unaffected until re-placed or toggled in the page editor.

alter table public.stories
  add column if not exists sponsored boolean not null default false;

alter table public.admin_stories
  add column if not exists sponsored boolean not null default false;

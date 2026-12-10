-- =====================================================================
-- 0002_create_card_images_bucket.sql
--
-- What: a private place to keep the card photos, and one small security
--       fix for the tables made in 0001.
-- Why:  card photos show people's phone numbers and emails, so they must
--       not be open to anyone who guesses a link.
--
-- Creates / changes:
--   1. storage bucket card-images   private, WebP only, max 2 MB per file
--   2. security fix                 our server can no longer TRUNCATE
--                                   (empty) the cards or industries table
--
-- Safe to run again.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Photo bucket
--    File paths: cards/<card_id>/front.webp, front-thumb.webp,
--                cards/<card_id>/back.webp,  back-thumb.webp
--
--    There are deliberately NO policies on storage.objects: with RLS on
--    and no policy, the browser key can't list, read or upload photos.
--    Our server (service_role) uploads them and hands out short-lived
--    signed links.
--
--    "do update" (not "do nothing"): if a bucket with this name already
--    exists, it must still end up private with these limits.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-images', 'card-images', false, 2097152, array['image/webp'])  -- 2097152 bytes = 2 MB
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- ---------------------------------------------------------------------
-- 2. Security fix
--    Supabase gives service_role TRUNCATE on new tables by default.
--    Cards use soft delete, so nothing in the app should be able to
--    wipe a whole table.
-- ---------------------------------------------------------------------
revoke truncate on table public.cards      from service_role;
revoke truncate on table public.industries from service_role;

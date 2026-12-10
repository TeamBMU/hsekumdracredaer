-- =====================================================================
-- 0004_make_card_name_optional.sql
--
-- What: lets a card be saved without a person's name.
-- Why:  many cards only carry a company. The app now requires the
--       company and phone instead, and shows the company as the title.
--
-- Changes:
--   1. public.cards.name  may now be empty (null)
--
-- Company and phone are required by the app, not here, because cards
-- saved earlier may not have them.
--
-- Safe to run again: dropping "not null" twice does nothing.
-- =====================================================================

alter table public.cards alter column name drop not null;

comment on column public.cards.name is 'Person on the card. Null when the card has no name: the app then shows the company.';

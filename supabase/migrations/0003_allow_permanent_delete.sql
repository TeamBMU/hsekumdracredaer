-- =====================================================================
-- 0003_allow_permanent_delete.sql
--
-- What: lets our server erase a card for good, but only a card that is
--       already in the "Deleted cards" list (deleted_at is set).
-- Why:  staff can now "Delete forever", and deleted cards are erased
--       automatically after 30 days. The lock below means a bug in the
--       app can never erase a card that is still in use.
--
-- Creates / changes:
--   1. public.block_active_card_delete()  trigger function: the lock
--   2. cards_block_active_delete          trigger on public.cards
--   3. DELETE grant on public.cards       for our server only
--
-- Safe to run again.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. The lock: refuse to erase a card that isn't in the deleted list.
--    This also applies in the Supabase dashboard (Table Editor).
-- ---------------------------------------------------------------------
create or replace function public.block_active_card_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is null then
    raise exception 'This card is still active. Move it to the deleted list first (set deleted_at).';
  end if;
  return old;
end;
$$;

revoke execute on function public.block_active_card_delete() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. Attach the lock to the cards table
-- ---------------------------------------------------------------------
drop trigger if exists cards_block_active_delete on public.cards;
create trigger cards_block_active_delete
  before delete on public.cards
  for each row execute function public.block_active_card_delete();


-- ---------------------------------------------------------------------
-- 3. Only now give our server the DELETE permission
--    (0001 left it out on purpose). The browser still gets nothing.
-- ---------------------------------------------------------------------
grant delete on table public.cards to service_role;

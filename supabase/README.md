# Supabase rules: BMU Card Scanner

Every database change in this project follows these rules. Read this before writing a migration.

**Current setup:** there's no login. The browser never talks to the database. All reads and writes go
through our Next.js server code using the secret key (`SUPABASE_SERVICE_ROLE_KEY`).

## How to apply a migration

1. Open Supabase Dashboard → **SQL Editor** → **New query**.
2. Paste the whole migration file from `supabase/migrations/` and click **Run**.
3. Run the files in number order (`0001`, then `0002`, and so on). Each file is safe to run again.

## Migrations

1. **One numbered SQL file per change:** `0001_short_name.sql`, `0002_...`. Never edit a migration
   after it's applied; add a new, higher-numbered one instead.
2. **Every file starts with a plain-English comment header:** what it does, why, and a numbered list
   of what it creates.
3. **Every migration is safe to run again:**
   - Tables: `create table if not exists`
   - Functions: `create or replace`
   - Triggers and policies: `drop ... if exists` right before `create ...`
   - Seed data: `insert ... on conflict (key) do nothing` (never overwrite live data)
4. **Additive only.** Never drop or change a column, table, function or policy that someone else or
   an earlier migration owns. If a change would need that, stop and ask first.

## Every table

5. **snake_case**, descriptive table and column names (`industry_slug`, not `ind`).
6. **Primary key** on every table: `id uuid default gen_random_uuid()`, or a natural `text` key
   (for example `industries.slug`).
7. **Two timestamps:** `created_at` and `updated_at`, both `timestamptz not null default now()`.
8. **One shared trigger fills `updated_at`:** `public.set_updated_at()`, attached to each table.
9. **All times are `timestamptz`** (stored in UTC). Convert to `Asia/Kolkata` only for display.
10. **Constraints:** `check` for fixed rules (name not empty, text length limits) and foreign keys for
    lists (for example, a card's industry must exist in `industries`).
11. **Comment** any column whose purpose isn't obvious: `comment on column ... is '...';`
12. **Index** the columns we filter or sort by.
13. **Soft delete:** a `deleted_at timestamptz` column. Deleting sets the time, normal lists hide those
    rows, and the row can be restored.

## Security (every table, never skip)

14. **Row Level Security on** for every table.
15. **No grants to `anon` or `authenticated`.** Grant only what the server needs, to `service_role`.
16. **All reads and writes go through Next.js server code** with the secret key, never from the browser.
    The secret key bypasses RLS, so it stays server-only (no `NEXT_PUBLIC_` prefix).
17. **Every function is locked:** `revoke execute on function ... from public, anon, authenticated;`
    Set `search_path` on every function.
18. **Storage bucket `card-images`:** private, WebP only, max 2 MB per file. Paths:
    `cards/<card_id>/front.webp`, `front-thumb.webp`, `back.webp`, `back-thumb.webp`.
    Images are shown with short-lived signed links.
19. **Personal data** (phone, email) only travels through our server and is never written to logs.

## Habits

20. Comments explain **why**, in plain English.
21. **Never print, paste or commit secrets.** They stay in `.env.local` or the host's settings.
22. **Read the existing migrations first,** so new SQL matches the naming and security style. Reuse
    shared functions; don't duplicate them.

## Later, when login is added

- A `created_by` column on `cards`.
- RLS policies and grants for `authenticated` users.
- Browser writes go through `security definer` functions (internal logic in a `private` schema).

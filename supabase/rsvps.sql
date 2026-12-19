-- =========================================================
-- Nada & Ahmed — RSVP table
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- Before running, replace couple@example.com (near the bottom) with the
-- email of the Supabase user who should see the responses
-- (create it in Authentication → Users → Add user).
-- =========================================================

create table if not exists public.rsvps (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  attending   boolean not null,
  message     text check (message is null or char_length(message) <= 1000),
  lang        text check (lang in ('en', 'ar'))
);

alter table public.rsvps enable row level security;

-- the invitation page (anyone with the link) may only ADD a reply
grant insert on public.rsvps to anon, authenticated;
drop policy if exists "guests can send an rsvp" on public.rsvps;
create policy "guests can send an rsvp"
  on public.rsvps for insert
  to anon, authenticated
  with check (true);

-- only the couple's signed-in account may READ the replies (rsvp.html)
grant select on public.rsvps to authenticated;
drop policy if exists "hosts can read rsvps" on public.rsvps;
create policy "hosts can read rsvps"
  on public.rsvps for select
  to authenticated
  using ((auth.jwt() ->> 'email') in ('couple@example.com'));

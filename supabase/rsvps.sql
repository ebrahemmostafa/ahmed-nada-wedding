-- =========================================================
-- Nada & Ahmed — RSVP table + passcode-protected reading
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- Everything is namespaced "nada_ahmed" so it can live in a project shared
-- with other weddings without touching their tables.
--
-- Then set the passcode for rsvp.html in a separate query (don't commit it):
--   select nada_ahmed_private.set_passcode('your-passcode');
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- replies ----------
create table public.nada_ahmed_rsvps (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  attending   boolean not null,
  message     text check (message is null or char_length(message) <= 1000),
  lang        text check (lang in ('en', 'ar'))
);
alter table public.nada_ahmed_rsvps enable row level security;

-- the invitation page (anyone with the link) may only ADD a reply;
-- nobody can read the table directly through the API
grant insert on public.nada_ahmed_rsvps to anon, authenticated;
create policy "guests can send an rsvp"
  on public.nada_ahmed_rsvps for insert
  to anon, authenticated
  with check (true);

-- ---------- passcode (private schema: not reachable through the API) ----------
create schema nada_ahmed_private;
revoke all on schema nada_ahmed_private from public, anon, authenticated;

create table nada_ahmed_private.settings (
  id            boolean primary key default true check (id),
  passcode_hash text not null
);
create table nada_ahmed_private.attempts (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  client  text not null,
  ok      boolean not null
);
-- belt and braces: the schema is already closed to the API
alter table nada_ahmed_private.settings enable row level security;
alter table nada_ahmed_private.attempts enable row level security;

create function nada_ahmed_private.set_passcode(new_passcode text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into nada_ahmed_private.settings (id, passcode_hash)
  values (true, extensions.crypt(new_passcode, extensions.gen_salt('bf')))
  on conflict (id) do update set passcode_hash = excluded.passcode_hash;
$$;
revoke all on function nada_ahmed_private.set_passcode(text) from public, anon, authenticated;

-- ---------- rsvp.html calls this with the passcode ----------
-- returns {"ok":true,"rows":[...]}, or {"ok":false,"error":"wrong"|"locked"}.
-- Limits: 5 wrong tries per connection in 15 minutes, and 20 wrong tries in
-- total per hour (the overall cap is what really bounds guessing, since the
-- connection address comes from request headers). Checks run one at a time,
-- so parallel requests can't slip past the count.
create or replace function public.nada_ahmed_rsvp_list(passcode text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  headers  json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  v_client text := coalesce(
    headers ->> 'cf-connecting-ip',
    headers ->> 'x-real-ip',
    nullif(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), ''),
    'unknown');
  v_ok     boolean;
begin
  -- one passcode check at a time (released when the call ends)
  perform pg_advisory_xact_lock(hashtext('nada_ahmed_rsvp_list'));

  delete from nada_ahmed_private.attempts where at < now() - interval '1 day';

  if (select count(*) from nada_ahmed_private.attempts a
        where not a.ok and a.at > now() - interval '15 minutes' and a.client = v_client) >= 5
     or (select count(*) from nada_ahmed_private.attempts a
        where not a.ok and a.at > now() - interval '1 hour') >= 20 then
    return json_build_object('ok', false, 'error', 'locked');
  end if;

  select exists (
    select 1 from nada_ahmed_private.settings s
    where s.passcode_hash = extensions.crypt(coalesce(passcode, ''), s.passcode_hash)
  ) into v_ok;

  insert into nada_ahmed_private.attempts (client, ok) values (v_client, v_ok);

  if not v_ok then
    return json_build_object('ok', false, 'error', 'wrong');
  end if;

  return json_build_object('ok', true, 'rows', coalesce((
    select json_agg(r order by r.created_at desc)
    from (select id, created_at, name, attending, message, lang
          from public.nada_ahmed_rsvps) r
  ), '[]'::json));
end;
$$;
revoke all on function public.nada_ahmed_rsvp_list(text) from public;
grant execute on function public.nada_ahmed_rsvp_list(text) to anon, authenticated;

-- ============================================================
-- Baby Name Reveal — Supabase schema
-- Run this in the Supabase SQL editor (or via `supabase db push`)
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- EVENTS ----------
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  state text not null default 'PREDICTIONS_OPEN'
    check (state in ('PREDICTIONS_OPEN','PREDICTIONS_LOCKED','REVEAL_PLAYING','NAME_REVEALED','WINNER_REVEALED')),
  tie_handling text not null default 'ALL_EXACT_WINNERS'
    check (tie_handling in ('ALL_EXACT_WINNERS','EARLIEST_EXACT_SUBMISSION')),
  similarity_threshold numeric not null default 0.55, -- 0..1, min similarity to count as "closest match"
  name_meaning text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- PREDICTIONS ----------
create table if not exists predictions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  guest_id text not null,              -- random id generated in guest's browser (localStorage)
  guest_name text not null,
  original_prediction text not null,   -- as typed, for display
  normalized_prediction text not null, -- lowercased/trimmed/punctuation-stripped, for matching
  submitted_at timestamptz not null default now()
);
create index if not exists predictions_event_idx on predictions(event_id);
create unique index if not exists predictions_guest_unique on predictions(event_id, guest_id);

-- ---------- SECRET (never exposed to anon/authenticated roles) ----------
create table if not exists event_secret (
  event_id uuid primary key references events(id) on delete cascade,
  secret_name text not null
);

-- ---------- WINNERS (published only once organizer announces) ----------
create table if not exists winners (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  result_type text not null check (result_type in ('EXACT','CLOSEST')),
  winners jsonb not null, -- [{guest_name, original_prediction, similarity}]
  announced_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security
-- All writes happen through server API routes using the
-- service-role key, which bypasses RLS. Anonymous browser
-- clients only ever get read access to the tables below,
-- and NEVER get any access at all to event_secret.
-- ============================================================

alter table events enable row level security;
alter table predictions enable row level security;
alter table event_secret enable row level security;
alter table winners enable row level security;

-- events: public read only
drop policy if exists "events_read" on events;
create policy "events_read" on events for select using (true);

-- predictions: public read only (no direct inserts/updates/deletes from browsers)
drop policy if exists "predictions_read" on predictions;
create policy "predictions_read" on predictions for select using (true);

-- event_secret: NO policies for anon/authenticated -> effectively no access.
-- (Only the service-role key, which bypasses RLS entirely, can read this table.)

-- winners: public read only
drop policy if exists "winners_read" on winners;
create policy "winners_read" on winners for select using (true);

-- Enable realtime for live updates on the projector/guest screens
alter publication supabase_realtime add table events;
alter publication supabase_realtime add table predictions;
alter publication supabase_realtime add table winners;

-- ============================================================
-- Seed: the LIVE event + its secret name.
-- Replace the id below with the same value you put in
-- NEXT_PUBLIC_EVENT_ID, and set the real secret name.
-- ============================================================
insert into events (id, state)
values ('00000000-0000-0000-0000-000000000001', 'PREDICTIONS_OPEN')
on conflict (id) do nothing;

insert into event_secret (event_id, secret_name)
values ('00000000-0000-0000-0000-000000000001', 'EMAYA')
on conflict (event_id) do update set secret_name = excluded.secret_name;

-- ============================================================
-- Seed: a separate REHEARSAL event, completely isolated from the
-- live event above (its own row, its own predictions, its own
-- winners — everything is scoped by event_id everywhere in the
-- app). Organizers use this to rehearse the full flow without
-- ever touching live guest data. Its id is read server-side only
-- from REHEARSAL_EVENT_ID and is never sent to guest/display
-- clients, so it's never guessable from the browser.
--
-- The rehearsal secret is set to the same real name on purpose —
-- it exists only so the organizer (who already knows the real
-- name) can rehearse case-insensitive exact-match detection with
-- realistic sample guesses. It is never exposed to any
-- unauthenticated client; the same RLS + server-side gating that
-- protects the live secret protects this row too.
-- ============================================================
insert into events (id, state)
values ('00000000-0000-0000-0000-000000000002', 'PREDICTIONS_OPEN')
on conflict (id) do nothing;

insert into event_secret (event_id, secret_name)
values ('00000000-0000-0000-0000-000000000002', 'EMAYA')
on conflict (event_id) do update set secret_name = excluded.secret_name;

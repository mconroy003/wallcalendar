-- Migration 002: two-way Google Calendar sync.
-- Run this in the Supabase SQL editor if you already ran schema.sql.
-- (schema.sql has been updated too, so a fresh project doesn't need this.)

-- Which Google calendar a source maps to, and whether we're allowed to write
-- back to it. Read-only sources (a spouse's shared calendar, a school
-- calendar) stay writable = false so we never try to push into them.
alter table calendar_sources
  add column if not exists google_calendar_id text,
  add column if not exists writable boolean not null default false;

-- 'google' sources use the API (two-way). 'ics' stays one-way read.
alter table calendar_sources
  drop constraint if exists calendar_sources_kind_check;
alter table calendar_sources
  add constraint calendar_sources_kind_check
  check (kind in ('ics', 'email', 'manual', 'google'));

-- Per-event sync bookkeeping.
--   synced          -- matches Google, nothing to do
--   pending_create  -- created here, not yet pushed
--   pending_update  -- edited here, not yet pushed
--   pending_delete  -- deleted here, not yet pushed (row kept until confirmed)
--   local           -- intentionally never pushed (no writable source)
alter table events
  add column if not exists google_event_id text,
  add column if not exists sync_state text not null default 'local',
  add column if not exists last_error text;

alter table events
  drop constraint if exists events_sync_state_check;
alter table events
  add constraint events_sync_state_check
  check (sync_state in ('synced', 'pending_create', 'pending_update', 'pending_delete', 'local'));

create index if not exists events_pending_idx
  on events (household_id, sync_state)
  where sync_state in ('pending_create', 'pending_update', 'pending_delete');

create unique index if not exists events_google_event_id
  on events (source_id, google_event_id)
  where google_event_id is not null;

-- Keep updated_at honest so "who changed it last" conflict handling works.
create or replace function touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists events_touch_updated_at on events;
create trigger events_touch_updated_at
  before update on events
  for each row execute function touch_updated_at();

-- Incremental pull bookkeeping. Google hands back a syncToken on each full
-- listing; passing it next time returns only what changed since.
alter table calendar_sources
  add column if not exists google_sync_token text;

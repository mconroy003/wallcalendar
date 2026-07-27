-- Migration 008: two-way Apple/iCloud Calendar sync via CalDAV.
-- Run this in the Supabase SQL editor if you already ran schema.sql.
-- (schema.sql has been updated too, so a fresh project doesn't need this.)

-- Which CalDAV collection a source maps to. No username/password columns
-- here -- those are secrets and live in sync/.env (ICLOUD_USERNAME /
-- ICLOUD_APP_PASSWORD), matching how the IMAP and Google credentials are
-- already kept out of the database.
alter table calendar_sources
  add column if not exists caldav_url text;

alter table calendar_sources
  drop constraint if exists calendar_sources_kind_check;
alter table calendar_sources
  add constraint calendar_sources_kind_check
  check (kind in ('ics', 'email', 'manual', 'google', 'icloud'));

-- No new event columns needed: `external_uid` already holds the iCalendar
-- UID (shared with the ICS/email paths), and the `caldav` library can look
-- an event up by UID directly, so that's also all an 'icloud' source needs
-- to update or delete a specific event -- no separate href/etag tracking
-- required. The existing events_source_external_uid unique index already
-- covers it.

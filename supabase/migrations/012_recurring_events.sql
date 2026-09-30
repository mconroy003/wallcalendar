-- Recurring events: a compact iCal-subset rule on the "master" row, plus
-- per-occurrence exception rows for "this event only" edits/cancellations.
-- Deliberately local-only (see src/lib/recurrence.js and
-- src/hooks/useCalendarData.js) -- the Pi's push_pending jobs
-- (icloud_sync.py, google_sync.py) push each pending row as one
-- standalone VEVENT with no RRULE support, so any row carrying
-- recurrence_rule/recurrence_id must never get a source_id or a pending_*
-- sync_state, or every override would duplicate onto the real calendar.
-- Pull-side ICS/Google/iCloud sync never sets these columns either -- an
-- externally recurring event still collapses onto one row via its
-- (source_id, external_uid) upsert, a pre-existing limitation this
-- migration doesn't fix.

alter table events add column if not exists recurrence_rule text;
alter table events add column if not exists recurrence_id uuid references events(id) on delete cascade;
alter table events add column if not exists recurrence_original_start timestamptz;
alter table events add column if not exists recurrence_cancelled boolean not null default false;

-- FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n;BYDAY=MO,TU,...;UNTIL=YYYY-MM-DD;COUNT=n
-- parsed/generated entirely by src/lib/recurrence.js -- kept as a loose
-- text column (not modeled in SQL) since only the client ever reads it.
comment on column events.recurrence_rule is
  'Compact RRULE-subset string. Null = not a recurring master.';
comment on column events.recurrence_id is
  'Set on an exception row (override or cancellation); points at its master.';
comment on column events.recurrence_original_start is
  'For an exception row: the on-schedule occurrence datetime it replaces.';
comment on column events.recurrence_cancelled is
  'True on an exception row = this occurrence is skipped entirely (a tombstone, not a real edit).';

create index if not exists events_recurrence_id_idx
  on events (recurrence_id) where recurrence_id is not null;

create index if not exists events_recurrence_rule_idx
  on events (household_id) where recurrence_rule is not null;

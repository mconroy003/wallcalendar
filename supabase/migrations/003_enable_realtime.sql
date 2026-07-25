-- Migration 003: turn on Realtime for the tables the app subscribes to.
-- Run this in the Supabase SQL editor if you already ran schema.sql.
-- (schema.sql has been updated too, so a fresh project doesn't need this.)
--
-- Supabase projects don't put tables in the realtime publication by
-- default. Without this, every write (deleting an event, checking off a
-- list item, toggling a chore) succeeds in the database but the app has no
-- way to find out -- the UI just sits there looking unchanged until
-- something else forces a full reload, which reads as "delete/checkbox
-- doesn't work" even though the data did change.
alter publication supabase_realtime add table
  events, tasks, task_completions, lists, list_items, settings, people, calendar_sources;

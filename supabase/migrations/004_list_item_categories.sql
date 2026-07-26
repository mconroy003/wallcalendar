-- Migration 004: grocery item categories.
-- Run this in the Supabase SQL editor if you already ran schema.sql.
-- (schema.sql has been updated too, so a fresh project doesn't need this.)

alter table list_items add column if not exists category text;

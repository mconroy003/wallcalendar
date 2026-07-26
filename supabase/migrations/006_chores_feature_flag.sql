-- Per-household feature flag to hide the Chores tab for households that
-- don't want it, without losing any existing tasks/completions data.
alter table settings add column if not exists chores_enabled boolean not null default true;

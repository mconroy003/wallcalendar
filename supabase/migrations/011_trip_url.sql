-- A link at the trip level itself (e.g. a shared planning doc, a hotel
-- booking page), same idea as the per-activity link already on
-- trip_activities.

alter table trips add column if not exists url text;

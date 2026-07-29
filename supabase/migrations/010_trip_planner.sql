-- Trip planner: track vacations under consideration with a tentative
-- timeline, grouped by how firm the plan is, plus a flat checklist of
-- activities (typed notes and/or a link) per trip.

create table trips (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  title text not null,
  destination text,
  -- Both nullable -- a trip can just be an idea with no dates decided yet.
  start_date date,
  end_date date,
  status text not null default 'idea' check (status in ('idea', 'planning', 'booked', 'done')),
  notes text,
  created_at timestamptz not null default now()
);

create table trip_activities (
  id uuid primary key default uuid_generate_v4(),
  trip_id uuid references trips(id) on delete cascade not null,
  title text not null,
  url text,
  notes text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table trips enable row level security;
alter table trip_activities enable row level security;

create policy "read own household" on trips for select using (is_household_member(household_id));
create policy "edit own household" on trips for insert with check (can_edit_household(household_id));
create policy "update own household" on trips for update using (can_edit_household(household_id));
create policy "delete own household" on trips for delete using (can_edit_household(household_id));

-- trip_activities inherits access via its parent trip's household, same
-- pattern as recipe_ingredients/list_items.
create policy "read trip activities" on trip_activities for select using (
  exists (select 1 from trips where trips.id = trip_activities.trip_id and is_household_member(trips.household_id))
);
create policy "write trip activities" on trip_activities for all using (
  exists (select 1 from trips where trips.id = trip_activities.trip_id and can_edit_household(trips.household_id))
);

alter publication supabase_realtime add table trips, trip_activities;

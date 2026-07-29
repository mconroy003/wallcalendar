-- Wall Calendar schema
-- Run this in the Supabase SQL editor on a fresh project.

create extension if not exists "uuid-ossp";

-- One household per physical calendar setup. Everything else hangs off this
-- so Device Linking (multiple Pis) and Share Access (invite family members)
-- both just come down to "who belongs to which household".
create table households (
  id uuid primary key default uuid_generate_v4(),
  name text not null default 'My household',
  created_at timestamptz not null default now()
);

create table household_members (
  household_id uuid references households(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'edit' check (role in ('admin', 'edit', 'view')),
  invited_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Family members for color-coding (distinct from auth users -- a toddler
-- can have a color without having a login).
create table people (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  name text not null,
  color text not null default '#1a73e8',
  created_at timestamptz not null default now()
);

-- One row per external calendar being synced in (Google/Apple/Outlook/etc via ICS,
-- or a dedicated inbox address for email-to-calendar).
create table calendar_sources (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  person_id uuid references people(id) on delete set null,
  label text not null,
  -- 'google' and 'icloud' are two-way (Calendar API / CalDAV). 'ics' is
  -- one-way read. 'email' is the inbound mailbox. 'manual' means events
  -- live only here.
  kind text not null check (kind in ('ics', 'email', 'manual', 'google', 'icloud')),
  ics_url text,
  google_calendar_id text,
  -- Returned by Google on each pull; passing it next time makes the pull
  -- incremental instead of re-listing the whole window.
  google_sync_token text,
  -- The specific CalDAV collection URL for an 'icloud' source. No
  -- username/password columns here -- those are secrets and live in
  -- sync/.env (ICLOUD_USERNAME / ICLOUD_APP_PASSWORD), matching how the
  -- IMAP and Google credentials are already kept out of the database.
  caldav_url text,
  -- Only push events into sources explicitly marked writable, so a shared
  -- school or in-law calendar can be read without us ever writing to it.
  writable boolean not null default false,
  last_synced_at timestamptz,
  sync_error text,
  created_at timestamptz not null default now()
);

create table events (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  source_id uuid references calendar_sources(id) on delete set null,
  person_id uuid references people(id) on delete set null,
  external_uid text,
  title text not null,
  location text,
  notes text,
  start_time timestamptz not null,
  end_time timestamptz,
  all_day boolean not null default false,
  google_event_id text,
  -- synced | pending_create | pending_update | pending_delete | local
  sync_state text not null default 'local'
    check (sync_state in ('synced', 'pending_create', 'pending_update', 'pending_delete', 'local')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index events_pending_idx
  on events (household_id, sync_state)
  where sync_state in ('pending_create', 'pending_update', 'pending_delete');

create unique index events_google_event_id
  on events (source_id, google_event_id)
  where google_event_id is not null;

create function touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger events_touch_updated_at
  before update on events
  for each row execute function touch_updated_at();

-- Prevent duplicate imports on repeated sync runs.
create unique index events_source_external_uid
  on events (source_id, external_uid)
  where external_uid is not null;

create table tasks (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  person_id uuid references people(id) on delete set null,
  title text not null,
  recurrence text not null default 'daily' check (recurrence in ('once', 'daily', 'weekly')),
  weekly_days int[],
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table task_completions (
  id uuid primary key default uuid_generate_v4(),
  task_id uuid references tasks(id) on delete cascade not null,
  for_date date not null,
  completed_by uuid references people(id),
  completed_at timestamptz not null default now(),
  unique (task_id, for_date)
);

create table lists (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  name text not null,
  kind text not null default 'todo' check (kind in ('grocery', 'todo')),
  created_at timestamptz not null default now()
);

-- User-defined stores to assign grocery items to, so the list can be
-- grouped by store (in addition to category) -- useful when a shopping
-- trip covers more than one store.
create table stores (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  name text not null,
  created_at timestamptz not null default now()
);

create table list_items (
  id uuid primary key default uuid_generate_v4(),
  list_id uuid references lists(id) on delete cascade not null,
  text text not null,
  done boolean not null default false,
  -- Only meaningful for grocery-kind lists (Produce/Dairy & Eggs/Pantry/
  -- Household/etc); null groups under "Other" in the UI.
  category text,
  store_id uuid references stores(id) on delete set null,
  created_at timestamptz not null default now()
);

create table recipes (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  title text not null,
  source_url text,
  image_url text,
  servings text,
  instructions text,
  created_at timestamptz not null default now()
);

create table recipe_ingredients (
  id uuid primary key default uuid_generate_v4(),
  recipe_id uuid references recipes(id) on delete cascade not null,
  position int not null default 0,
  text text not null
);

-- One row per dish assigned to a day/slot -- not unique on (date, meal_type)
-- since a slot can hold more than one thing (a main plus a side).
create table meal_plan (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  for_date date not null,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid references recipes(id) on delete cascade,
  -- Free-text meal name when there's no recipe behind it ("leftovers").
  title text,
  created_at timestamptz not null default now(),
  check (recipe_id is not null or title is not null)
);

create index meal_plan_household_date_idx on meal_plan (household_id, for_date);

-- House Projects tab: a to-do list for bigger household projects, tagged by
-- size and priority instead of grocery-style aisle categories.
create table house_projects (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  title text not null,
  size text not null default 'medium' check (size in ('small', 'medium', 'large')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

-- Trip planner: track vacations under consideration with a tentative
-- timeline, grouped by how firm the plan is, plus a flat checklist of
-- activities (typed notes and/or a link) per trip.
create table trips (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  title text not null,
  destination text,
  -- A link at the trip level itself (a shared planning doc, a booking
  -- page), same idea as the per-activity link below.
  url text,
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

-- Singleton-ish per-household config: sleep schedule, parental lock PIN hash,
-- weather location. Keeping this as key/value keeps future additions cheap.
create table settings (
  household_id uuid references households(id) on delete cascade primary key,
  sleep_start time,
  sleep_end time,
  parental_pin_hash text,
  weather_lat numeric,
  weather_lon numeric,
  -- Per-household feature flags. Just chores for now -- add more columns
  -- here as other tabs need to be optional, rather than a config table,
  -- since this is a low-cardinality "does this household use this?" set.
  chores_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Devices (each Pi that's linked in) purely for status/"last seen" display.
create table devices (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  name text not null,
  last_seen_at timestamptz
);

-- Tables aren't in the realtime publication by default. Without this, every
-- write (deleting an event, checking off a list item...) succeeds but the
-- app has no way to hear about it and the UI just sits there unchanged.
alter publication supabase_realtime add table
  events, tasks, task_completions, lists, list_items, settings, people, calendar_sources,
  recipes, recipe_ingredients, meal_plan, house_projects, stores, trips, trip_activities;

-- === Row Level Security ===
-- Every table is scoped to households the logged-in user belongs to.
-- 'view' role can read everything but the app UI should hide edit controls;
-- true write-blocking for view-only members happens in the edit/delete policies.

alter table households enable row level security;
alter table household_members enable row level security;
alter table people enable row level security;
alter table calendar_sources enable row level security;
alter table events enable row level security;
alter table tasks enable row level security;
alter table task_completions enable row level security;
alter table lists enable row level security;
alter table list_items enable row level security;
alter table settings enable row level security;
alter table devices enable row level security;
alter table recipes enable row level security;
alter table recipe_ingredients enable row level security;
alter table meal_plan enable row level security;
alter table house_projects enable row level security;
alter table stores enable row level security;
alter table trips enable row level security;
alter table trip_activities enable row level security;

create function is_household_member(hid uuid) returns boolean as $$
  select exists (
    select 1 from household_members
    where household_id = hid and user_id = auth.uid()
  );
$$ language sql stable security definer;

create function can_edit_household(hid uuid) returns boolean as $$
  select exists (
    select 1 from household_members
    where household_id = hid and user_id = auth.uid() and role in ('admin', 'edit')
  );
$$ language sql stable security definer;

create policy "members can read their household" on households
  for select using (is_household_member(id));

create policy "members can see other members" on household_members
  for select using (is_household_member(household_id));

create policy "admins can manage members" on household_members
  for all using (
    exists (
      select 1 from household_members m
      where m.household_id = household_members.household_id
        and m.user_id = auth.uid() and m.role = 'admin'
    )
  );

-- Repeat the same read/write pattern for every household-scoped table.
do $$
declare
  t text;
begin
  foreach t in array array['people', 'calendar_sources', 'events', 'tasks', 'lists', 'settings', 'devices', 'recipes', 'meal_plan', 'house_projects', 'stores', 'trips']
  loop
    execute format('create policy "read own household" on %I for select using (is_household_member(household_id));', t);
    execute format('create policy "edit own household" on %I for insert with check (can_edit_household(household_id));', t);
    execute format('create policy "update own household" on %I for update using (can_edit_household(household_id));', t);
    execute format('create policy "delete own household" on %I for delete using (can_edit_household(household_id));', t);
  end loop;
end $$;

-- task_completions and list_items inherit access via their parent's household.
create policy "read completions" on task_completions for select using (
  exists (select 1 from tasks where tasks.id = task_completions.task_id and is_household_member(tasks.household_id))
);
create policy "write completions" on task_completions for all using (
  exists (select 1 from tasks where tasks.id = task_completions.task_id and can_edit_household(tasks.household_id))
);

create policy "read list items" on list_items for select using (
  exists (select 1 from lists where lists.id = list_items.list_id and is_household_member(lists.household_id))
);
create policy "write list items" on list_items for all using (
  exists (select 1 from lists where lists.id = list_items.list_id and can_edit_household(lists.household_id))
);

-- recipe_ingredients inherits access via its parent recipe's household.
create policy "read recipe ingredients" on recipe_ingredients for select using (
  exists (select 1 from recipes where recipes.id = recipe_ingredients.recipe_id and is_household_member(recipes.household_id))
);
create policy "write recipe ingredients" on recipe_ingredients for all using (
  exists (select 1 from recipes where recipes.id = recipe_ingredients.recipe_id and can_edit_household(recipes.household_id))
);

-- trip_activities inherits access via its parent trip's household.
create policy "read trip activities" on trip_activities for select using (
  exists (select 1 from trips where trips.id = trip_activities.trip_id and is_household_member(trips.household_id))
);
create policy "write trip activities" on trip_activities for all using (
  exists (select 1 from trips where trips.id = trip_activities.trip_id and can_edit_household(trips.household_id))
);

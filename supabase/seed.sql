-- Run this AFTER schema.sql, and after you've signed up your first user
-- through Supabase Auth (Authentication -> Users -> Add user).
--
-- Replace the email below with that user's email, and edit the people/chores
-- to match your household. Everything else is wired up automatically.

do $$
declare
  v_user_id uuid;
  v_household_id uuid;
  v_grocery_id uuid;
  v_person_a uuid;
  v_person_b uuid;
begin
  -- 1. Find the user who will own this household.
  select id into v_user_id from auth.users where email = 'you@example.com' limit 1;
  if v_user_id is null then
    raise exception 'No auth user found -- create one in Authentication -> Users first';
  end if;

  -- 2. Create the household and make that user its admin.
  insert into households (name) values ('Our house') returning id into v_household_id;
  insert into household_members (household_id, user_id, role)
    values (v_household_id, v_user_id, 'admin');

  -- 3. Family members. These colors drive the color coding everywhere.
  insert into people (household_id, name, color)
    values (v_household_id, 'Mason', '#1a73e8') returning id into v_person_a;
  insert into people (household_id, name, color)
    values (v_household_id, 'Partner', '#33b679') returning id into v_person_b;
  insert into people (household_id, name, color)
    values (v_household_id, 'Kid', '#8e24aa');

  -- 4. Default lists (Skylight ships a grocery list by default, so do we).
  insert into lists (household_id, name, kind)
    values (v_household_id, 'Grocery list', 'grocery') returning id into v_grocery_id;
  insert into lists (household_id, name, kind)
    values (v_household_id, 'To do', 'todo');

  insert into list_items (list_id, text) values
    (v_grocery_id, 'Milk'),
    (v_grocery_id, 'Eggs'),
    (v_grocery_id, 'Coffee');

  -- 5. Starter chores.
  insert into tasks (household_id, person_id, title, recurrence) values
    (v_household_id, v_person_a, 'Feed the dog', 'daily'),
    (v_household_id, v_person_b, 'Take out recycling', 'weekly'),
    (v_household_id, null, 'Tidy the living room', 'daily');

  -- 6. Settings: sleep 10pm-7am, weather for Batavia IL. Change as needed.
  insert into settings (household_id, sleep_start, sleep_end, weather_lat, weather_lon)
    values (v_household_id, '22:00', '07:00', 41.8461, -88.3084);

  -- 7. Placeholder for your writable Google calendar. Fill in the calendar id
  --    after running `python sync/google_auth.py`, which prints your calendar
  --    ids. This is the source new events get written into, which is what
  --    makes this app the single place you add things.
  insert into calendar_sources (household_id, label, kind, google_calendar_id, writable)
    values (v_household_id, 'Family', 'google', 'REPLACE_WITH_CALENDAR_ID', true);

  -- 8. Register this screen.
  insert into devices (household_id, name) values (v_household_id, 'Kitchen wall');

  raise notice 'Household created: %', v_household_id;
  raise notice 'Put this in .env.local as VITE_HOUSEHOLD_ID';
end $$;

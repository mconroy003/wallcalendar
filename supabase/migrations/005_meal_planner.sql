-- Meal planner: saved recipes (with ingredients) and a weekly meal grid
-- that references them.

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

alter table recipes enable row level security;
alter table recipe_ingredients enable row level security;
alter table meal_plan enable row level security;

create policy "read own household" on recipes for select using (is_household_member(household_id));
create policy "edit own household" on recipes for insert with check (can_edit_household(household_id));
create policy "update own household" on recipes for update using (can_edit_household(household_id));
create policy "delete own household" on recipes for delete using (can_edit_household(household_id));

create policy "read own household" on meal_plan for select using (is_household_member(household_id));
create policy "edit own household" on meal_plan for insert with check (can_edit_household(household_id));
create policy "update own household" on meal_plan for update using (can_edit_household(household_id));
create policy "delete own household" on meal_plan for delete using (can_edit_household(household_id));

-- recipe_ingredients inherits access via its parent recipe's household.
create policy "read recipe ingredients" on recipe_ingredients for select using (
  exists (select 1 from recipes where recipes.id = recipe_ingredients.recipe_id and is_household_member(recipes.household_id))
);
create policy "write recipe ingredients" on recipe_ingredients for all using (
  exists (select 1 from recipes where recipes.id = recipe_ingredients.recipe_id and can_edit_household(recipes.household_id))
);

alter publication supabase_realtime add table recipes, recipe_ingredients, meal_plan;

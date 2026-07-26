-- House Projects tab: a to-do list for bigger household projects, tagged
-- by size and priority instead of grocery-style aisle categories.

create table house_projects (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  title text not null,
  size text not null default 'medium' check (size in ('small', 'medium', 'large')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table house_projects enable row level security;

create policy "read own household" on house_projects for select using (is_household_member(household_id));
create policy "edit own household" on house_projects for insert with check (can_edit_household(household_id));
create policy "update own household" on house_projects for update using (can_edit_household(household_id));
create policy "delete own household" on house_projects for delete using (can_edit_household(household_id));

alter publication supabase_realtime add table house_projects;

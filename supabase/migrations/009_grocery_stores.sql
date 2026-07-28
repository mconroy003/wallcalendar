-- Grocery stores: user-defined stores to assign grocery items to, so the
-- list can be grouped by store (in addition to the existing category
-- grouping) -- useful when a shopping trip covers more than one store.

create table stores (
  id uuid primary key default uuid_generate_v4(),
  household_id uuid references households(id) on delete cascade not null,
  name text not null,
  created_at timestamptz not null default now()
);

alter table stores enable row level security;

create policy "read own household" on stores for select using (is_household_member(household_id));
create policy "edit own household" on stores for insert with check (can_edit_household(household_id));
create policy "update own household" on stores for update using (can_edit_household(household_id));
create policy "delete own household" on stores for delete using (can_edit_household(household_id));

alter publication supabase_realtime add table stores;

alter table list_items
  add column if not exists store_id uuid references stores(id) on delete set null;

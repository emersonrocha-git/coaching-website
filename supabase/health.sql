-- Health data: one row per member per day (steps, sleep, resting heart rate, active energy).
-- Run after schema.sql (and rig.sql). Safe to run again. Also included in setup-all-in-one.sql.
--
-- A member types a day in, or imports an Apple Health export. The export file is read in the member's own
-- browser and never uploaded: only these daily totals are saved. Weigh-ins stay in public.nutrition_logs.
--
-- Who can do what (row-level security):
--   * The coach reads and changes everything.
--   * A member reads, adds, changes and deletes only their own days, and can't save a day in the future.
--     Rows are removed with the client.

create table if not exists public.health_days (
  client_id    uuid not null references public.clients (id) on delete cascade,
  day          date not null check (day >= date '2000-01-01'),
  steps        int check (steps is null or steps between 0 and 200000),
  sleep_hours  numeric(4,2) check (sleep_hours is null or sleep_hours between 0 and 24),
  resting_hr   int check (resting_hr is null or resting_hr between 20 and 250),
  active_kcal  int check (active_kcal is null or active_kcal between 0 and 20000),
  source       text not null default 'manual' check (source in ('manual','apple')),
  updated_at   timestamptz not null default now(),
  primary key (client_id, day),
  constraint health_days_not_empty check (steps is not null or sleep_hours is not null or resting_hr is not null or active_kcal is not null)
);

create or replace function public.health_days_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists health_days_touch on public.health_days;
create trigger health_days_touch before update on public.health_days
  for each row execute function public.health_days_touch();

alter table public.health_days enable row level security;
drop policy if exists health_days_coach on public.health_days;
create policy health_days_coach on public.health_days for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
drop policy if exists health_days_client_read on public.health_days;
create policy health_days_client_read on public.health_days for select to authenticated
  using (client_id = public.my_client_id());
-- "+ 1" because the database's day (UTC) can be a day behind the member's
drop policy if exists health_days_client_insert on public.health_days;
create policy health_days_client_insert on public.health_days for insert to authenticated
  with check (client_id = public.my_client_id() and day <= current_date + 1);
drop policy if exists health_days_client_update on public.health_days;
create policy health_days_client_update on public.health_days for update to authenticated
  using (client_id = public.my_client_id()) with check (client_id = public.my_client_id() and day <= current_date + 1);
drop policy if exists health_days_client_delete on public.health_days;
create policy health_days_client_delete on public.health_days for delete to authenticated
  using (client_id = public.my_client_id());

grant select, insert, update, delete on public.health_days to authenticated;
notify pgrst, 'reload schema';

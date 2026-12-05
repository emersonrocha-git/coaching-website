-- Client details (height, birth date, sex, dominant side, training experience, injuries, preferred units)
-- and the weight used in each form video. Run after schema.sql (and rig.sql). Safe to run again.
--
-- Weigh-ins stay in public.nutrition_logs (bodyweight + bw_unit), so the daily check-ins, the bodyweight
-- chart and the details card all read the same numbers. BMI is worked out in the browser from height and
-- the latest weigh-in; it isn't stored.
--
-- Who can do what (row-level security):
--   * The coach reads and changes everything.
--   * A member reads, adds and updates only their own details. The row is removed with the client.

-- ---------------------------------------------------------------- client details
create table if not exists public.client_profiles (
  client_id      uuid primary key references public.clients (id) on delete cascade,
  height_cm      numeric check (height_cm is null or height_cm between 50 and 260),
  birth_date     date check (birth_date is null or birth_date >= date '1900-01-01'),
  sex            text check (sex is null or sex in ('female','male','other')),
  dominant_side  text check (dominant_side is null or dominant_side in ('left','right','both')),
  experience     text check (experience is null or experience in ('beginner','intermediate','advanced')),
  injuries       text check (injuries is null or length(injuries) <= 2000),
  units          text not null default 'imperial' check (units in ('metric','imperial')),
  updated_at     timestamptz not null default now()
);

create or replace function public.client_profiles_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists client_profiles_touch on public.client_profiles;
create trigger client_profiles_touch before update on public.client_profiles
  for each row execute function public.client_profiles_touch();

alter table public.client_profiles enable row level security;
drop policy if exists client_profiles_coach on public.client_profiles;
create policy client_profiles_coach on public.client_profiles for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
drop policy if exists client_profiles_client_read on public.client_profiles;
create policy client_profiles_client_read on public.client_profiles for select to authenticated
  using (client_id = public.my_client_id());
drop policy if exists client_profiles_client_insert on public.client_profiles;
create policy client_profiles_client_insert on public.client_profiles for insert to authenticated
  with check (client_id = public.my_client_id());
drop policy if exists client_profiles_client_update on public.client_profiles;
create policy client_profiles_client_update on public.client_profiles for update to authenticated
  using (client_id = public.my_client_id()) with check (client_id = public.my_client_id());

-- ---------------------------------------------------------------- weight used in a form video
-- Per hand for dumbbells and single-arm work, total for a barbell. Stored in kg; the website converts.
-- Members can set it when they upload and change it until Emerson reviews the video (the existing
-- form_videos policies and guard already allow that).
alter table public.form_videos add column if not exists load_kg numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'form_videos_load_kg_check') then
    alter table public.form_videos add constraint form_videos_load_kg_check check (load_kg is null or load_kg between 0 and 1000);
  end if;
end $$;

grant select, insert, update, delete on public.client_profiles to authenticated;
notify pgrst, 'reload schema';

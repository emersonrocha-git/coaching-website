-- Emerson Rocha Performance: client workflow database
-- Run this whole file once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again; it only creates what is missing.
--
-- Who can see what (enforced by row-level security, not by the website).
-- Everyone must log in with a password AND an authenticator-app code (AAL2):
--   * The coach (any email listed in public.coaches) can read and change everything.
--   * A client can read only their own records, once they sign in with the email
--     the coach added them under. Clients can add their own nutrition logs and
--     form videos, and update progress on their own goals. Nothing else.
--   * Anyone else who signs in sees nothing.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- coaches
create table if not exists public.coaches (
  email text primary key check (email = lower(email))
);
alter table public.coaches enable row level security;
-- No policies: the coaches list is managed only from the Supabase dashboard / SQL editor.

-- Every read and write needs the authenticator-app step (AAL2), not just a password.
create or replace function public.mfa_passed() returns boolean
language sql stable as $$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.coaches c
    where c.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  ) and public.mfa_passed();
$$;

-- ---------------------------------------------------------------- clients
create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique check (email = lower(email)),
  full_name   text not null,
  user_id     uuid unique references auth.users (id) on delete set null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.clients enable row level security;

-- Called by the client page after sign-in: links the signed-in account to the
-- client record the coach created for that email.
create or replace function public.link_client() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or mail = '' or not public.mfa_passed() then return null; end if;
  update public.clients set user_id = auth.uid()
   where email = mail and (user_id is null or user_id = auth.uid())
   returning id into cid;
  return cid;
end $$;
revoke all on function public.link_client() from public, anon;
grant execute on function public.link_client() to authenticated;

create or replace function public.my_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.clients where user_id = auth.uid() and active and public.mfa_passed();
$$;

drop policy if exists clients_coach on public.clients;
create policy clients_coach on public.clients for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
drop policy if exists clients_self_read on public.clients;
create policy clients_self_read on public.clients for select to authenticated
  using (user_id = auth.uid() and public.mfa_passed());

-- ---------------------------------------------------------------- workouts
create table if not exists public.workouts (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  performed_on  date not null default current_date,
  title         text not null default 'Session',
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists workouts_client_idx on public.workouts (client_id, performed_on desc);

create table if not exists public.workout_sets (
  id          uuid primary key default gen_random_uuid(),
  workout_id  uuid not null references public.workouts (id) on delete cascade,
  position    int  not null default 0,
  exercise    text not null,
  reps        int  check (reps is null or reps between 0 and 1000),
  weight      numeric(7,2) check (weight is null or weight >= 0),
  unit        text not null default 'lb' check (unit in ('lb','kg','bw')),
  rpe         numeric(3,1) check (rpe is null or rpe between 1 and 10),
  note        text
);
create index if not exists workout_sets_workout_idx on public.workout_sets (workout_id, position);

-- ---------------------------------------------------------------- routines
create table if not exists public.routines (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  name        text not null,
  body        text not null default '',
  position    int  not null default 0,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- nutrition
create table if not exists public.nutrition_targets (
  client_id   uuid primary key references public.clients (id) on delete cascade,
  calories    int,
  protein_g   int,
  carbs_g     int,
  fat_g       int,
  notes       text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.nutrition_logs (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  logged_on     date not null default current_date,
  calories      int check (calories is null or calories between 0 and 20000),
  protein_g     int check (protein_g is null or protein_g between 0 and 2000),
  bodyweight    numeric(6,1),
  bw_unit       text not null default 'lb' check (bw_unit in ('lb','kg')),
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists nutrition_logs_client_idx on public.nutrition_logs (client_id, logged_on desc);

-- ---------------------------------------------------------------- goals
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  title         text not null,
  start_value   numeric(8,2),
  current_value numeric(8,2),
  target_value  numeric(8,2),
  unit          text,
  due_on        date,
  status        text not null default 'active' check (status in ('active','achieved','paused')),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- form videos
create table if not exists public.form_videos (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  storage_path  text not null unique,
  exercise      text not null,
  recorded_on   date not null default current_date,
  tracking      jsonb,          -- pose keypoints + measurements from the in-browser tracker
  status        text not null default 'uploaded' check (status in ('uploaded','tracked','reviewed')),
  coach_notes   text,
  created_at    timestamptz not null default now()
);
create index if not exists form_videos_client_idx on public.form_videos (client_id, created_at desc);

-- ---------------------------------------------------------------- policies
do $$
declare t text;
begin
  foreach t in array array['workouts','routines','nutrition_targets','nutrition_logs','goals','form_videos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_coach', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_coach()) with check (public.is_coach())', t || '_coach', t);
    execute format('drop policy if exists %I on public.%I', t || '_client_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (client_id = public.my_client_id())', t || '_client_read', t);
  end loop;
end $$;

alter table public.workout_sets enable row level security;
drop policy if exists workout_sets_coach on public.workout_sets;
create policy workout_sets_coach on public.workout_sets for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
drop policy if exists workout_sets_client_read on public.workout_sets;
create policy workout_sets_client_read on public.workout_sets for select to authenticated
  using (exists (select 1 from public.workouts w where w.id = workout_id and w.client_id = public.my_client_id()));

-- What clients may write themselves
drop policy if exists nutrition_logs_client_write on public.nutrition_logs;
create policy nutrition_logs_client_write on public.nutrition_logs for insert to authenticated
  with check (client_id = public.my_client_id());
drop policy if exists nutrition_logs_client_delete on public.nutrition_logs;
create policy nutrition_logs_client_delete on public.nutrition_logs for delete to authenticated
  using (client_id = public.my_client_id());

drop policy if exists form_videos_client_insert on public.form_videos;
create policy form_videos_client_insert on public.form_videos for insert to authenticated
  with check (client_id = public.my_client_id() and status in ('uploaded','tracked') and coach_notes is null);

-- Recordings save first and get their tracking a few seconds later, so a client may update
-- their own unreviewed video, but only its tracking, exercise and status (trigger below).
drop policy if exists form_videos_client_track on public.form_videos;
create policy form_videos_client_track on public.form_videos for update to authenticated
  using (client_id = public.my_client_id() and status <> 'reviewed')
  with check (client_id = public.my_client_id() and status in ('uploaded','tracked'));

create or replace function public.form_videos_client_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() then
    if new.client_id is distinct from old.client_id or new.storage_path is distinct from old.storage_path
       or new.coach_notes is distinct from old.coach_notes or new.recorded_on is distinct from old.recorded_on then
      raise exception 'Clients can only add tracking to their own videos';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists form_videos_client_guard on public.form_videos;
create trigger form_videos_client_guard before update on public.form_videos
  for each row execute function public.form_videos_client_guard();

-- Clients can update only their goal's current value (enforced by the trigger below).
drop policy if exists goals_client_progress on public.goals;
create policy goals_client_progress on public.goals for update to authenticated
  using (client_id = public.my_client_id()) with check (client_id = public.my_client_id());

create or replace function public.goals_client_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() then
    if new.title is distinct from old.title or new.start_value is distinct from old.start_value
       or new.target_value is distinct from old.target_value or new.unit is distinct from old.unit
       or new.due_on is distinct from old.due_on or new.status is distinct from old.status
       or new.client_id is distinct from old.client_id then
      raise exception 'Clients can only update the current value of a goal';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists goals_client_guard on public.goals;
create trigger goals_client_guard before update on public.goals
  for each row execute function public.goals_client_guard();

-- ---------------------------------------------------------------- messages
-- One thread per client. Clients send and read their own thread; the coach sees every thread.
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  sender      text not null check (sender in ('client','coach')),
  body        text not null check (length(btrim(body)) between 1 and 4000),
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists messages_client_idx on public.messages (client_id, created_at);
alter table public.messages enable row level security;
drop policy if exists messages_coach on public.messages;
create policy messages_coach on public.messages for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
drop policy if exists messages_client_read on public.messages;
create policy messages_client_read on public.messages for select to authenticated
  using (client_id = public.my_client_id());
drop policy if exists messages_client_send on public.messages;
create policy messages_client_send on public.messages for insert to authenticated
  with check (client_id = public.my_client_id() and sender = 'client' and read_at is null);
-- clients may only mark the coach's messages as read
drop policy if exists messages_client_mark_read on public.messages;
create policy messages_client_mark_read on public.messages for update to authenticated
  using (client_id = public.my_client_id() and sender = 'coach')
  with check (client_id = public.my_client_id() and sender = 'coach');
create or replace function public.messages_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() and (new.body is distinct from old.body or new.sender is distinct from old.sender
     or new.client_id is distinct from old.client_id or new.created_at is distinct from old.created_at) then
    raise exception 'Messages can only be marked as read';
  end if;
  return new;
end $$;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before update on public.messages for each row execute function public.messages_guard();
-- live delivery (Supabase Realtime), when available
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end $$;

-- ---------------------------------------------------------------- consult applications
-- Submitted from the homepage by anyone (anon key); only the coach can read or change them.
create table if not exists public.applications (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  full_name   text not null check (length(full_name) between 1 and 120),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  focus       text[] not null default '{}',
  goal        text check (length(goal) <= 4000),
  experience  text check (length(experience) <= 100),
  plan        text check (length(plan) <= 100),
  timezone    text check (length(timezone) <= 100),
  call_times  text[] not null default '{}',
  website     text,          -- honeypot: real people never fill this in
  status      text not null default 'new' check (status in ('new','deposit_paid','booked','joined','declined','refunded')),
  coach_notes text
);
alter table public.applications enable row level security;
drop policy if exists applications_public_insert on public.applications;
create policy applications_public_insert on public.applications for insert to anon, authenticated
  with check (status = 'new' and coach_notes is null and coalesce(website, '') = ''
              and coalesce(array_length(focus, 1), 0) <= 10 and coalesce(array_length(call_times, 1), 0) <= 5);
drop policy if exists applications_coach on public.applications;
create policy applications_coach on public.applications for all to authenticated
  using (public.is_coach()) with check (public.is_coach());

-- ---------------------------------------------------------------- video storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('form-videos', 'form-videos', false, 209715200, array['video/mp4','video/quicktime','video/webm'])
on conflict (id) do nothing;

-- Files live at form-videos/<client id>/<file>. Clients upload and read only their own folder.
drop policy if exists form_videos_obj_coach on storage.objects;
create policy form_videos_obj_coach on storage.objects for all to authenticated
  using (bucket_id = 'form-videos' and public.is_coach())
  with check (bucket_id = 'form-videos' and public.is_coach());
drop policy if exists form_videos_obj_client_read on storage.objects;
create policy form_videos_obj_client_read on storage.objects for select to authenticated
  using (bucket_id = 'form-videos' and (storage.foldername(name))[1] = public.my_client_id()::text);
drop policy if exists form_videos_obj_client_insert on storage.objects;
create policy form_videos_obj_client_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'form-videos' and (storage.foldername(name))[1] = public.my_client_id()::text);

-- ---------------------------------------------------------------- add yourself as coach
-- Replace the address below with the email you will sign in with, then run this line:
-- insert into public.coaches (email) values (lower('you@example.com')) on conflict do nothing;

-- ---------------------------------------------------------------- table access
-- Newer Supabase projects don't give the website access to new tables automatically.
-- Row-level security above still decides which rows each person can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant insert on public.applications to anon;

-- ---------------------------------------------------------------- client details (same as profile.sql)
-- Height, birth date, sex, dominant side, experience, injuries and preferred units, plus the weight used
-- in each form video. Weigh-ins stay in nutrition_logs. BMI is worked out in the browser, not stored.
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

-- ---------------------------------------------------------------- RIG free analysis (same as rig-demo.sql)
-- One FormTrackCheck.Ai exercise analysis per email before subscribing (/rig/try). api/rig-demo.js writes here
-- with the service key; emails are lower-cased and trimmed. The analysis runs on the visitor's own
-- device, so no video is stored. Only the coach can read these rows (Table Editor -> rig_demos).
create table if not exists public.rig_demos (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  exercise    text
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rig_demos_email_check') then
    alter table public.rig_demos add constraint rig_demos_email_check
      check (email = lower(btrim(email)) and length(email) between 3 and 200);
  end if;
end $$;
alter table public.rig_demos enable row level security;
drop policy if exists rig_demos_coach on public.rig_demos;
create policy rig_demos_coach on public.rig_demos for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
revoke all on public.rig_demos from anon;
grant select, insert, update, delete on public.rig_demos to authenticated;
grant select, insert, update, delete on public.rig_demos to service_role;

-- ---------------------------------------------------------------- program builder (supabase/program.sql)
-- One row per FormTrackCheck.Ai program build attempt, written by api/program.js with the service key, so the
-- daily limit also counts failed builds and parallel requests can't slip past it. Only the coach can read them.
create table if not exists public.program_builds (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  started_at  timestamptz not null default now(),
  ok          boolean not null default false
);
create index if not exists program_builds_client_idx on public.program_builds (client_id, started_at desc);

alter table public.program_builds enable row level security;
drop policy if exists program_builds_coach on public.program_builds;
create policy program_builds_coach on public.program_builds for select to authenticated
  using (public.is_coach());
revoke all on public.program_builds from anon, authenticated;
grant select on public.program_builds to authenticated;
grant select, insert, update, delete on public.program_builds to service_role;

-- Takes one build for a member: {"id": <new row>} when they may build, or {"id": null, "reason": "built"}
-- (p_max_ok programs saved in the last 24 hours) or "tries" (p_max_tries attempts in the last 24 hours).
-- Locking the member's row makes parallel requests wait for each other, so they can't all pass.
create or replace function public.take_program_build(p_client uuid, p_max_ok int, p_max_tries int)
returns json language plpgsql security definer set search_path = public as $$
declare
  bid uuid; n_ok int; n_all int;
begin
  perform 1 from public.clients where id = p_client for update;
  if not found then return json_build_object('id', null, 'reason', 'member'); end if;
  delete from public.program_builds where client_id = p_client and started_at < now() - interval '30 days';
  select count(*) filter (where ok), count(*) into n_ok, n_all
    from public.program_builds where client_id = p_client and started_at > now() - interval '24 hours';
  if n_ok >= p_max_ok then return json_build_object('id', null, 'reason', 'built'); end if;
  if n_all >= p_max_tries then return json_build_object('id', null, 'reason', 'tries'); end if;
  insert into public.program_builds (client_id) values (p_client) returning id into bid;
  return json_build_object('id', bid, 'reason', 'ok');
end $$;
revoke all on function public.take_program_build(uuid, int, int) from public, anon, authenticated;
grant execute on function public.take_program_build(uuid, int, int) to service_role;

-- ---------------------------------------------------------------- health data (same as health.sql)
-- One row per member per day: steps, sleep, resting heart rate, active energy. Typed in by the member or
-- imported from an Apple Health export that is read in their own browser (the file is never uploaded).
-- The coach reads everything; a member reads and changes only their own days.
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

-- ---------------------------------------------------------------- you as the coach
insert into public.coaches (email) values (lower('emersonrocha0349@gmail.com')) on conflict do nothing;

-- refresh the website's view of the tables
notify pgrst, 'reload schema';

select 'Setup complete' as result;

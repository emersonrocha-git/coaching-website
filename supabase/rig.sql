-- RIG standalone membership ($19.99/month, self-guided) + self-logging for every member.
-- Run after schema.sql. Safe to run again.
--
-- Two kinds of member, both rows in public.clients:
--   * plan = 'coaching': added by Emerson. Access while active. RIG is included.
--   * plan = 'rig':      created automatically by Stripe checkout (api/stripe-webhook.js).
--                        Access only while the subscription is trialing, active or past_due.
-- Everyone can log their own workouts, goals and habits. Only coaching clients can message Emerson.

alter table public.clients add column if not exists plan text not null default 'coaching';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_plan_check') then
    alter table public.clients add constraint clients_plan_check check (plan in ('coaching','rig'));
  end if;
end $$;
alter table public.clients add column if not exists sub_status text;              -- Stripe subscription status
alter table public.clients add column if not exists stripe_customer_id text unique;
alter table public.clients add column if not exists stripe_subscription_id text unique;
alter table public.clients add column if not exists trial_ends_at timestamptz;
alter table public.clients add column if not exists period_ends_at timestamptz;
alter table public.clients add column if not exists cancel_at_period_end boolean not null default false;

-- Members only reach their data while their membership is live.
create or replace function public.my_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.clients
   where user_id = auth.uid() and active and public.mfa_passed()
     and (plan = 'coaching' or sub_status in ('trialing','active','past_due'));
$$;

create or replace function public.my_coaching_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.clients where id = public.my_client_id() and plan = 'coaching';
$$;

create or replace function public.my_plan() returns text
language sql stable security definer set search_path = public as $$
  select plan from public.clients where id = public.my_client_id();
$$;

-- Membership fields are set only by Stripe (service role) or the coach.
create or replace function public.clients_member_guard() returns trigger
language plpgsql as $$
begin
  if current_user = 'authenticated' and not public.is_coach() then
    raise exception 'Only Emerson can change memberships';
  end if;
  return new;
end $$;
drop trigger if exists clients_member_guard on public.clients;
create trigger clients_member_guard before update on public.clients
  for each row execute function public.clients_member_guard();
-- link_client() runs as its owner, so it can still attach a new login to the right row.

-- ------------------------------------------------ self-logged workouts
alter table public.workouts add column if not exists created_by text not null default 'coach';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'workouts_created_by_check') then
    alter table public.workouts add constraint workouts_created_by_check check (created_by in ('coach','client'));
  end if;
end $$;
drop policy if exists workouts_client_insert on public.workouts;
create policy workouts_client_insert on public.workouts for insert to authenticated
  with check (client_id = public.my_client_id() and created_by = 'client');
drop policy if exists workouts_client_update on public.workouts;
create policy workouts_client_update on public.workouts for update to authenticated
  using (client_id = public.my_client_id() and created_by = 'client')
  with check (client_id = public.my_client_id() and created_by = 'client');
drop policy if exists workouts_client_delete on public.workouts;
create policy workouts_client_delete on public.workouts for delete to authenticated
  using (client_id = public.my_client_id() and created_by = 'client');

drop policy if exists workout_sets_client_write on public.workout_sets;
create policy workout_sets_client_write on public.workout_sets for all to authenticated
  using (exists (select 1 from public.workouts w where w.id = workout_id and w.client_id = public.my_client_id() and w.created_by = 'client'))
  with check (exists (select 1 from public.workouts w where w.id = workout_id and w.client_id = public.my_client_id() and w.created_by = 'client'));

-- ------------------------------------------------ self-set goals
alter table public.goals add column if not exists created_by text not null default 'coach';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'goals_created_by_check') then
    alter table public.goals add constraint goals_created_by_check check (created_by in ('coach','client'));
  end if;
end $$;
drop policy if exists goals_client_insert on public.goals;
create policy goals_client_insert on public.goals for insert to authenticated
  with check (client_id = public.my_client_id() and created_by = 'client');
drop policy if exists goals_client_delete on public.goals;
create policy goals_client_delete on public.goals for delete to authenticated
  using (client_id = public.my_client_id() and created_by = 'client');

-- A member's own goals are fully editable; on goals Emerson set, only the current value.
create or replace function public.goals_client_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() then
    if new.client_id is distinct from old.client_id or new.created_by is distinct from old.created_by then
      raise exception 'Goals cannot be moved';
    end if;
    if old.created_by = 'coach' and (new.title is distinct from old.title or new.start_value is distinct from old.start_value
       or new.target_value is distinct from old.target_value or new.unit is distinct from old.unit
       or new.due_on is distinct from old.due_on or new.status is distinct from old.status) then
      raise exception 'Clients can only update the current value of a goal';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ------------------------------------------------ RIG members set their own nutrition targets
drop policy if exists nutrition_targets_rig_write on public.nutrition_targets;
create policy nutrition_targets_rig_write on public.nutrition_targets for insert to authenticated
  with check (client_id = public.my_client_id() and public.my_plan() = 'rig');
drop policy if exists nutrition_targets_rig_update on public.nutrition_targets;
create policy nutrition_targets_rig_update on public.nutrition_targets for update to authenticated
  using (client_id = public.my_client_id() and public.my_plan() = 'rig')
  with check (client_id = public.my_client_id() and public.my_plan() = 'rig');

-- ------------------------------------------------ habits
create table if not exists public.habits (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  title       text not null check (length(btrim(title)) between 1 and 120),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists habits_client_idx on public.habits (client_id, created_at);
create table if not exists public.habit_checks (
  habit_id    uuid not null references public.habits (id) on delete cascade,
  done_on     date not null,
  primary key (habit_id, done_on)
);
alter table public.habits enable row level security;
alter table public.habit_checks enable row level security;
drop policy if exists habits_coach on public.habits;
create policy habits_coach on public.habits for all to authenticated using (public.is_coach()) with check (public.is_coach());
drop policy if exists habits_client on public.habits;
create policy habits_client on public.habits for all to authenticated
  using (client_id = public.my_client_id()) with check (client_id = public.my_client_id());
drop policy if exists habit_checks_coach on public.habit_checks;
create policy habit_checks_coach on public.habit_checks for all to authenticated using (public.is_coach()) with check (public.is_coach());
drop policy if exists habit_checks_client on public.habit_checks;
create policy habit_checks_client on public.habit_checks for all to authenticated
  using (exists (select 1 from public.habits x where x.id = habit_id and x.client_id = public.my_client_id()))
  with check (exists (select 1 from public.habits x where x.id = habit_id and x.client_id = public.my_client_id()));

-- ------------------------------------------------ messaging is part of coaching only
drop policy if exists messages_client_read on public.messages;
create policy messages_client_read on public.messages for select to authenticated
  using (client_id = public.my_coaching_client_id());
drop policy if exists messages_client_send on public.messages;
create policy messages_client_send on public.messages for insert to authenticated
  with check (client_id = public.my_coaching_client_id() and sender = 'client' and read_at is null);
drop policy if exists messages_client_mark_read on public.messages;
create policy messages_client_mark_read on public.messages for update to authenticated
  using (client_id = public.my_coaching_client_id() and sender = 'coach')
  with check (client_id = public.my_coaching_client_id() and sender = 'coach');

grant select, insert, update, delete on public.habits, public.habit_checks to authenticated;
notify pgrst, 'reload schema';

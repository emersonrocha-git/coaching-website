-- RIG free analysis: one FormTrackCheck.Ai exercise analysis per email, before subscribing (/rig/try).
-- Run after schema.sql. Safe to run again. Also included in setup-all-in-one.sql.
--
-- api/rig-demo.js writes here with the service key. One row per email (lower-cased and trimmed);
-- used_at is set once the visitor's analysis has succeeded. The analysis runs on their own device,
-- so no video is stored. Nobody else can read or change these rows, except the coach
-- (Supabase Table Editor -> rig_demos lists who tried it, and when).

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

-- No access for visitors (anon). Signed-in people pass row-level security only if they're the coach.
revoke all on public.rig_demos from anon;
grant select, insert, update, delete on public.rig_demos to authenticated;
grant select, insert, update, delete on public.rig_demos to service_role;

notify pgrst, 'reload schema';

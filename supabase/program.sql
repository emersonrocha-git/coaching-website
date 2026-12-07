-- FormTrackCheck.ai program builder: one row per build attempt, so the daily limit also counts builds that
-- failed after Claude was called, and two requests at the same moment can't both get past it.
-- Run after schema.sql and rig.sql. Safe to run again. Also included in setup-all-in-one.sql.
--
-- api/program.js calls take_program_build() with the service key before it asks Claude for a program,
-- and marks the row ok once the program is saved. Members can't read or change these rows; the coach
-- can read them (Supabase Table Editor -> program_builds shows who built a program, and when).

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

notify pgrst, 'reload schema';

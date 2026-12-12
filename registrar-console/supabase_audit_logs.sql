-- Run this in your Supabase SQL Editor to create or upgrade the audit_logs table
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor text not null,
  actor_role text not null default 'registrar',
  console text not null default 'Registrar Console',
  club_id text,
  club_name text,
  action text not null,
  target_type text,
  target_id text,
  result text not null default 'success',
  reason text,
  old_value text,
  new_value text,
  summary text not null,
  details jsonb not null default '{}'::jsonb
);

-- If the table already existed from an earlier version, add any missing columns safely:
alter table public.audit_logs add column if not exists console text not null default 'Registrar Console';
alter table public.audit_logs add column if not exists club_id text;
alter table public.audit_logs add column if not exists club_name text;
alter table public.audit_logs add column if not exists result text not null default 'success';
alter table public.audit_logs add column if not exists reason text;
alter table public.audit_logs add column if not exists old_value text;
alter table public.audit_logs add column if not exists new_value text;

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_action_idx
  on public.audit_logs (action);

create index if not exists audit_logs_club_id_idx
  on public.audit_logs (club_id);

alter table public.audit_logs enable row level security;

drop policy if exists "Allow anon read audit_logs" on public.audit_logs;
create policy "Allow anon read audit_logs"
  on public.audit_logs for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon insert audit_logs" on public.audit_logs;
create policy "Allow anon insert audit_logs"
  on public.audit_logs for insert
  to anon, authenticated
  with check (true);

grant select, insert on public.audit_logs to anon, authenticated;
notify pgrst, 'reload schema';

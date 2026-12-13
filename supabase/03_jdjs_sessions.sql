-- Run in the Club project's database. Only the registrar server uses this table.
create table if not exists public.jdjs_sessions (
  id text primary key,
  user_id text not null,
  access_token text not null,
  expires_at timestamptz not null
);
alter table public.jdjs_sessions enable row level security;
revoke all on public.jdjs_sessions from public, anon, authenticated;
grant select, insert, delete on public.jdjs_sessions to service_role;
create index if not exists jdjs_sessions_expiry on public.jdjs_sessions(expires_at);
create or replace function public.clear_expired_jdjs_sessions()
returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.jdjs_sessions where expires_at <= now();
  return null;
end;
$$;
drop trigger if exists cleanup_jdjs_sessions on public.jdjs_sessions;
create trigger cleanup_jdjs_sessions after insert on public.jdjs_sessions
for each statement execute function public.clear_expired_jdjs_sessions();

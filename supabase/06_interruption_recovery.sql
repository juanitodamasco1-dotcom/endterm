-- A completed verification can be retried for two minutes after a lost response.
-- Only the server can create or look up these HMAC-bound receipts.
create table if not exists public.email_receipts (
  id text primary key, email text not null, purpose text not null,
  expires_at timestamptz not null default now() + interval '2 minutes'
);
alter table public.email_receipts enable row level security;
revoke all on public.email_receipts from public, anon, authenticated;
grant select,insert,delete on public.email_receipts to service_role;

create or replace function public.confirm_email_code_retry(address text, action text,
  proof text, credential text, session_key text)
returns boolean language plpgsql set search_path=public as $$
begin
  -- Serialize identical retries, including requests arriving simultaneously.
  perform pg_advisory_xact_lock(hashtextextended(session_key,0));
  delete from email_receipts where expires_at <= now();
  if exists(select 1 from email_receipts where id=session_key
    and email=address and purpose=action and expires_at>now()) then
    if action like '%.reset' or action='jdjs.login' then return true; end if;
    return exists(select 1 from email_sessions where id=session_key and expires_at>now());
  end if;
  if not confirm_email_code(address,action,proof,credential,session_key) then return false; end if;
  insert into email_receipts(id,email,purpose) values(session_key,address,action);
  return true;
end $$;
revoke all on function public.confirm_email_code_retry(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.confirm_email_code_retry(text,text,text,text,text) to service_role;

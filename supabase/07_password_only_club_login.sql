create or replace function public.create_club_password_session(address text, credential text, session_key text)
returns boolean language plpgsql set search_path=public as $$
begin
  perform 1 from club_accounts where email=address and password_hash=credential for update;
  if not found then return false; end if;
  delete from email_sessions where expires_at<=now();
  insert into email_sessions(id,email,kind,expires_at) values(session_key,address,'club',now()+interval '12 hours');
  return true;
end $$;
revoke all on function public.create_club_password_session(text,text,text) from public,anon,authenticated;
grant execute on function public.create_club_password_session(text,text,text) to service_role;

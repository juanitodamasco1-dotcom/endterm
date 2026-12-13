grant insert on public.audit_logs to service_role;

create or replace function public.confirm_email_code(address text, action text, proof text,
  credential text, session_key text)
returns boolean language plpgsql set search_path = public as $$
declare challenge email_codes%rowtype;
declare account_type text := split_part(action, '.', 1);
begin
  select * into challenge from email_codes where email=address and purpose=action for update;
  if not found or challenge.attempts >= 5 or challenge.sent_at < now() - interval '10 minutes' then
    return false;
  end if;
  update email_codes set attempts=attempts+1 where email=address and purpose=action;
  if challenge.digest is distinct from proof then return false; end if;
  delete from email_codes where email=address and purpose=action;
  if action='club.register' then
    if exists(select 1 from clubs where adviser_email=address) then return false; end if;
    insert into club_accounts(email,password_hash) values(address,credential) on conflict do nothing;
    if not found then return false; end if;
    insert into clubs(adviser_email,club_name,category,status,standing,adviser_name,description,data)
      values(address,'','Academic','unregistered','active','','','{}');
    insert into public.audit_logs(actor,actor_role,console,action,target_type,target_id,result,summary,details)
    values(address,'club_officer','Club Console','EMAIL_VERIFIED','account',address,
      'success','Club account created after email code verification.','{"method":"email_code"}'::jsonb);
  elsif action='club.reset' or action='staff.reset' then
    if account_type='club' then
      update club_accounts set password_hash=credential, updated_at=now() where email=address;
    else
      update admin_accounts set password_hash=credential where username=address;
    end if;
    if not found then return false; end if;
    delete from email_sessions where email=address and kind=account_type;
    delete from email_codes where email=address and purpose=account_type||'.login';
    insert into email_queue(recipient,notice) values(address,'{"kind":"changed"}');
    return true;
  elsif action='jdjs.login' then
    return true;
  elsif action='club.login' then
    perform 1 from club_accounts where email=address and password_hash=credential for update;
    if not found then return false; end if;
  elsif action='staff.login' then
    perform 1 from admin_accounts where username=address and password_hash=credential for update;
    if not found then return false; end if;
  else return false;
  end if;
  delete from email_sessions where expires_at<=now();
  insert into email_sessions values(session_key,address,account_type,now()+interval '12 hours');
  return true;
end $$;


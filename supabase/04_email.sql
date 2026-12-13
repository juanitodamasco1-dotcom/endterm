begin;
create table if not exists public.email_codes (
  email text, purpose text, digest text not null, sent_at timestamptz not null,
  attempts int not null default 0, primary key(email,purpose)
);
create table if not exists public.email_sessions (
  id text primary key, email text not null, kind text not null, expires_at timestamptz not null
);
create table if not exists public.email_queue (
  id bigint generated always as identity primary key, recipient text not null, notice jsonb not null,
  available_at timestamptz default now(), attempts int default 0, sent_at timestamptz
);
alter table public.email_codes enable row level security;
alter table public.email_sessions enable row level security;
alter table public.email_queue enable row level security;
revoke all on public.email_codes, public.email_sessions, public.email_queue from public, anon, authenticated;
grant all on public.email_codes, public.email_sessions, public.email_queue to service_role;
grant select,insert,update on public.club_accounts to service_role;
do $block$
begin
  if to_regclass('public.admin_accounts') is not null then
    revoke all on public.admin_accounts from public,anon,authenticated;
    grant select,update on public.admin_accounts to service_role;
  end if;
end $block$;

create or replace function public.issue_email_code(address text, action text, proof text)
returns boolean language plpgsql set search_path = public as $$
begin
  delete from email_codes where sent_at < now() - interval '1 day';
  insert into email_codes(email,purpose,digest,sent_at) values(address,action,proof,now())
  on conflict(email,purpose) do update set digest=excluded.digest,sent_at=now(),attempts=0
    where email_codes.sent_at < now() - interval '60 seconds';
  return found;
end $$;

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

create or replace function public.claim_email()
returns setof public.email_queue language sql set search_path = public as $$
  update email_queue set attempts=attempts+1,
    available_at=now()+interval '2 minutes' * (1 << least(attempts,6))
  where id=(select id from email_queue where sent_at is null and attempts<8 and available_at<=now()
    order by id limit 1 for update skip locked) returning *;
$$;
revoke execute on function public.issue_email_code(text,text,text),
  public.confirm_email_code(text,text,text,text,text),public.claim_email(),
  public.register_club_password(text,text),public.move_club_password(text,text),
  public.check_club_login(text,text) from public,anon,authenticated;
grant execute on function public.issue_email_code(text,text,text),
  public.confirm_email_code(text,text,text,text,text),public.claim_email() to service_role;

-- Restrict transitions that produce mail to authenticated console writes.
revoke insert,update,delete on public.clubs,public.club_events from anon,authenticated;
grant select,insert,update,delete on public.clubs,public.club_events to service_role;
create or replace function public.queue_club_mail()
returns trigger language plpgsql set search_path = public as $$
declare
  source text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-console-actor';
  message jsonb;
  address text;
  previous jsonb := to_jsonb(old);
begin
  if current_user <> 'service_role' or source is null or source not in ('club','staff') then
    return new;
  end if;
  if tg_table_name='clubs' then
    address := new.adviser_email;
    if source='club' and (
      (new.status is distinct from previous->>'status' and new.status not in ('pending','unregistered'))
      or new.standing is distinct from coalesce(previous->>'standing','active')
      or new.official_club_id is distinct from previous->>'official_club_id'
      or (previous->>'status'='approved' and new.status<>'approved')
    ) then raise exception 'Registrar decision required'; end if;
    if new.status is distinct from previous->>'status' then
      if new.status='pending' then
        message := jsonb_build_object('kind','registration','club',new.club_name);
      elsif new.status in ('approved','rejected') then
        message := jsonb_build_object('kind','accreditation','club',new.club_name,
          'approved',new.status='approved','note',new.rejection_reason);
      end if;
    elsif new.standing is distinct from previous->>'standing' then
      message := jsonb_build_object('kind','standing','club',new.club_name,'suspended',new.standing='suspended');
    end if;
  else
    address := new.club_email;
    if source='club' and new.review_status not in ('draft','pending') and
      (new.review_status is distinct from previous->>'review_status' or
       new.review_note is distinct from previous->>'review_note') then
      raise exception 'Registrar decision required';
    end if;
    if new.review_status is distinct from previous->>'review_status'
       and new.review_status in ('pending','approved','missing','declined') then
      message := jsonb_build_object('kind','event','club',new.club_name,'event',new.name,
        'status',new.review_status,'note',new.review_note);
    end if;
  end if;
  if message is not null and exists(select 1 from club_accounts where email=address) then
    insert into email_queue(recipient,notice) values(address,message);
    if message->>'kind'='registration' or message->>'status'='pending' then
      insert into email_queue(recipient,notice) values('@registrar',message);
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.queue_club_mail() from public,anon,authenticated;
drop trigger if exists club_mail on public.clubs;
create trigger club_mail after insert or update on public.clubs
for each row execute function public.queue_club_mail();
drop trigger if exists event_mail on public.club_events;
create trigger event_mail after insert or update on public.club_events
for each row execute function public.queue_club_mail();
commit;

-- Step 1: run in the Supabase SQL Editor BEFORE deploying the new code.
-- Copies campus_records into the separate tables. campus_records is not changed.
begin;

-- Holds the fields that have no column of their own (photos, collaborators, ...).
-- No default: a NULL here means "row not written by this migration or the new app".
alter table public.clubs         add column if not exists data jsonb;
alter table public.club_members  add column if not exists data jsonb;
alter table public.club_events   add column if not exists data jsonb;
alter table public.announcements add column if not exists data jsonb;

-- Member and event IDs only need to be unique inside one club.
alter table public.club_members drop constraint if exists club_members_pkey;
alter table public.club_members add primary key (club_email, id);
alter table public.club_events  drop constraint if exists club_events_pkey;
alter table public.club_events  add primary key (club_email, id);

-- One row per adviser email; if campus_records has duplicates, the newest wins.
create temporary table src_clubs on commit drop as
select distinct on (data->'account'->'application'->>'adviserEmail')
       data->'account'->'application'->>'adviserEmail' as email, data as c
from public.campus_records
where kind = 'club'
  and coalesce(data->'account'->'application'->>'adviserEmail', '') <> ''
order by data->'account'->'application'->>'adviserEmail', updated_at desc;

-- Passwords first, while we can still tell which clubs are not yet migrated.
insert into public.club_accounts (email, password_hash, club_id)
select email, c->>'passwordHash', c->'account'->>'officialClubId'
from src_clubs
where coalesce(c->>'passwordHash', '') <> ''
on conflict (email) do update
  set password_hash = excluded.password_hash, club_id = excluded.club_id, updated_at = now()
  where not exists (select 1 from public.clubs k
                    where k.adviser_email = excluded.email and k.data is not null);

insert into public.clubs as t (adviser_email, official_club_id, club_name, category, status,
  standing, adviser_name, description, rejection_reason, submitted_at, approved_at, data)
select s.email,
  s.c->'account'->>'officialClubId',
  coalesce(a->>'clubName', ''),
  coalesce(nullif(a->>'category', ''), 'Academic'),
  coalesce(nullif(s.c->'account'->>'status', ''), 'pending'),
  coalesce((select r.data->>'value' from public.campus_records r
            where r.kind = 'standing'
              and r.data->>'clubId' = s.c->'account'->>'officialClubId'
              and r.data->>'value' in ('active', 'suspended')
            limit 1), 'active'),
  concat_ws(' ', nullif(a->>'adviserFirstName', ''), nullif(a->>'adviserMiddleName', ''),
                 nullif(a->>'adviserLastName', ''), nullif(a->>'adviserExtName', '')),
  coalesce(a->>'description', ''),
  s.c->'account'->>'rejectionReason',
  nullif(a->>'submittedAt', '')::timestamptz,
  nullif(s.c->'account'->>'approvedAt', '')::timestamptz,
  jsonb_build_object('account', s.c->'account')
    || case when s.c ? 'branding' then jsonb_build_object('branding', s.c->'branding')
            else '{}'::jsonb end
from src_clubs s, lateral (select s.c->'account'->'application' as a) x
on conflict (adviser_email) do update set
  (official_club_id, club_name, category, status, standing, adviser_name, description,
   rejection_reason, submitted_at, approved_at, data, updated_at) =
  (excluded.official_club_id, excluded.club_name, excluded.category, excluded.status,
   excluded.standing, excluded.adviser_name, excluded.description,
   excluded.rejection_reason, excluded.submitted_at, excluded.approved_at, excluded.data, now())
  where t.data is null;

insert into public.club_members as t (id, club_email, club_name, full_name, email, program,
  year_level, role, joined_at, data)
select distinct on (s.email, m->>'id')
  m->>'id', s.email, coalesce(s.c->'account'->'application'->>'clubName', ''),
  concat_ws(' ', nullif(m->>'firstName', ''), nullif(m->>'middleName', ''),
                 nullif(m->>'lastName', ''), nullif(m->>'extName', '')),
  coalesce(m->>'email', ''), coalesce(m->>'program', ''), coalesce(m->>'year', ''),
  coalesce(nullif(m->>'role', ''), 'Member'), coalesce(m->>'joinedAt', ''),
  m || jsonb_build_object('position', n - 1)
from src_clubs s,
     lateral jsonb_array_elements(coalesce(s.c->'members', '[]')) with ordinality as e(m, n)
where coalesce(m->>'id', '') <> ''
order by s.email, m->>'id', n
on conflict (club_email, id) do update set
  (club_name, full_name, email, program, year_level, role, joined_at, data, updated_at) =
  (excluded.club_name, excluded.full_name, excluded.email, excluded.program,
   excluded.year_level, excluded.role, excluded.joined_at, excluded.data, now())
  where t.data is null;

insert into public.club_events as t (id, club_email, club_name, name, category, description,
  event_date, start_time, end_time, venue, target_participants, status, review_status,
  review_note, submitted_at, decided_at, data)
select distinct on (s.email, v->>'id')
  v->>'id', s.email, coalesce(s.c->'account'->'application'->>'clubName', ''),
  coalesce(v->>'name', ''), coalesce(nullif(v->>'category', ''), 'Academic'),
  coalesce(v->>'description', ''), coalesce(v->>'date', ''), coalesce(v->>'startTime', ''),
  coalesce(v->>'endTime', ''), coalesce(v->>'venue', ''),
  case when jsonb_typeof(v->'targetParticipants') = 'number'
       then (v->>'targetParticipants')::numeric::int end,
  coalesce(nullif(v->>'status', ''), 'auto'),
  coalesce(nullif(v->'review'->>'status', ''), 'draft'),
  coalesce(v->'review'->>'note', ''),
  nullif(v->'review'->>'submittedAt', '')::timestamptz,
  nullif(v->'review'->>'decidedAt', '')::timestamptz,
  v || jsonb_build_object('position', n - 1)
from src_clubs s,
     lateral jsonb_array_elements(coalesce(s.c->'events', '[]')) with ordinality as e(v, n)
where coalesce(v->>'id', '') <> ''
order by s.email, v->>'id', n
on conflict (club_email, id) do update set
  (club_name, name, category, description, event_date, start_time, end_time, venue,
   target_participants, status, review_status, review_note, submitted_at, decided_at,
   data, updated_at) =
  (excluded.club_name, excluded.name, excluded.category, excluded.description,
   excluded.event_date, excluded.start_time, excluded.end_time, excluded.venue,
   excluded.target_participants, excluded.status, excluded.review_status,
   excluded.review_note, excluded.submitted_at, excluded.decided_at, excluded.data, now())
  where t.data is null;

insert into public.announcements as t (id, author_type, club_id, author_name, category, title,
  body, event_date, start_time, end_time, venue, pinned, created_at, data)
select r.id,
  case when d->>'authorType' = 'admin' then 'admin' else 'club' end,
  d->>'clubId', coalesce(d->>'authorName', ''),
  coalesce(nullif(d->>'category', ''), 'Academic'),
  coalesce(d->>'title', ''), coalesce(d->>'body', ''), coalesce(d->>'date', ''),
  coalesce(d->>'startTime', ''), coalesce(d->>'endTime', ''), coalesce(d->>'venue', ''),
  coalesce((d->>'pinned')::boolean, false),
  coalesce(nullif(d->>'createdAt', '')::timestamptz, r.updated_at),
  d
from public.campus_records r, lateral (select r.data as d) x
where r.kind = 'announcement'
on conflict (id) do update set
  (author_type, club_id, author_name, category, title, body, event_date, start_time,
   end_time, venue, pinned, created_at, data, updated_at) =
  (excluded.author_type, excluded.club_id, excluded.author_name, excluded.category,
   excluded.title, excluded.body, excluded.event_date, excluded.start_time,
   excluded.end_time, excluded.venue, excluded.pinned, excluded.created_at, excluded.data, now())
  where t.data is null;

-- Access rules. The apps use the public key, so these tables stay open to it,
-- except passwords: no direct access, only the three functions below.
do $$
declare t text;
begin
  foreach t in array array['clubs', 'club_members', 'club_events', 'announcements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists app_all on public.%I', t);
    execute format('create policy app_all on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables
                       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

revoke all on public.club_accounts from anon, authenticated;

create or replace function public.check_club_login(p_email text, p_hash text)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from club_accounts where email = p_email and password_hash = p_hash);
$$;

-- Only for a new sign-up: does nothing if a club already uses the email.
create or replace function public.register_club_password(p_email text, p_hash text)
returns void language sql security definer set search_path = public as $$
  insert into club_accounts (email, password_hash)
  select p_email, p_hash
  where not exists (select 1 from clubs where adviser_email = p_email)
  on conflict (email) do update set password_hash = excluded.password_hash, updated_at = now();
$$;

-- For a not-yet-approved club that changes its adviser email.
create or replace function public.move_club_password(p_old text, p_new text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from clubs where adviser_email = p_old and status <> 'approved')
     and not exists (select 1 from clubs where adviser_email = p_new)
     and exists (select 1 from club_accounts where email = p_old) then
    delete from club_accounts where email = p_new;
    update club_accounts set email = p_new, updated_at = now() where email = p_old;
  end if;
end $$;

grant execute on function public.check_club_login(text, text),
  public.register_club_password(text, text), public.move_club_password(text, text)
  to anon, authenticated;

-- These views skip row security, so stop the public key from reading them.
revoke all on public.superadmin_clubs_overview, public.superadmin_events_overview,
  public.superadmin_announcements_overview from anon, authenticated;

-- Columns the code writes to audit_logs that the live table does not have yet.
alter table public.audit_logs add column if not exists console text not null default 'Registrar Console';
alter table public.audit_logs add column if not exists club_id text;
alter table public.audit_logs add column if not exists club_name text;
alter table public.audit_logs add column if not exists result text not null default 'success';
alter table public.audit_logs add column if not exists reason text;
alter table public.audit_logs add column if not exists old_value text;
alter table public.audit_logs add column if not exists new_value text;

notify pgrst, 'reload schema';
commit;

-- Check the result. "not_from_campus_records" should be 0; anything else is old
-- data that was already in that table and will also appear in the app.
select 'clubs' as table_name, count(*) as rows, count(*) filter (where data is null) as not_from_campus_records from public.clubs
union all select 'club_members', count(*), count(*) filter (where data is null) from public.club_members
union all select 'club_events', count(*), count(*) filter (where data is null) from public.club_events
union all select 'announcements', count(*), count(*) filter (where data is null) from public.announcements;

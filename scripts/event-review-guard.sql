-- Apply atomically through Supabase apply_migration after reviewing the live schema.
-- This guard runs against the locked OLD row, closing read-before-upsert races.
-- It intentionally leaves public.queue_club_mail() and event_mail unchanged.
create or replace function public.guard_reviewed_event_content()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  source text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-console-actor';
begin
  if current_user = 'service_role' and source = 'club'
     and old.review_status = 'approved' and new.review_status = 'approved'
     and row(
       coalesce(new.name, ''), coalesce(nullif(new.category, ''), 'Academic'), coalesce(new.description, ''),
       coalesce(new.event_date::text, ''), coalesce(new.start_time::text, ''), coalesce(new.end_time::text, ''),
       coalesce(new.venue, ''), new.target_participants, coalesce(nullif(new.status, ''), 'auto'),
       coalesce(nullif(new.data -> 'photos', 'null'::jsonb), '[]'::jsonb),
       coalesce(nullif(new.data -> 'collaborators', 'null'::jsonb), '[]'::jsonb),
       coalesce(nullif(new.data -> 'externalPartners', 'null'::jsonb), '[]'::jsonb)
     ) is distinct from row(
       coalesce(old.name, ''), coalesce(nullif(old.category, ''), 'Academic'), coalesce(old.description, ''),
       coalesce(old.event_date::text, ''), coalesce(old.start_time::text, ''), coalesce(old.end_time::text, ''),
       coalesce(old.venue, ''), old.target_participants, coalesce(nullif(old.status, ''), 'auto'),
       coalesce(nullif(old.data -> 'photos', 'null'::jsonb), '[]'::jsonb),
       coalesce(nullif(old.data -> 'collaborators', 'null'::jsonb), '[]'::jsonb),
       coalesce(nullif(old.data -> 'externalPartners', 'null'::jsonb), '[]'::jsonb)
     ) then
    raise exception 'Changed event details require registrar review. Save as draft or submit for review.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_reviewed_event_content() from public, anon, authenticated;

drop trigger if exists event_review_content_guard on public.club_events;
create trigger event_review_content_guard
before update on public.club_events
for each row execute function public.guard_reviewed_event_content();

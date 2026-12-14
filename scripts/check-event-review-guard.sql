-- Run after installing scripts/event-review-guard.sql.
-- All writes use a temporary copy; no production event or email rows are changed.
begin;
create temporary table qa_event_review_guard (like public.club_events including defaults) on commit drop;
create trigger qa_event_review_content_guard before update on qa_event_review_guard
for each row execute function public.guard_reviewed_event_content();
-- Exercise the unchanged AFTER-mail trigger against the temporary record too.
create trigger qa_event_mail after update on qa_event_review_guard
for each row execute function public.queue_club_mail();
insert into qa_event_review_guard
  (id, club_email, club_name, name, category, description, event_date, start_time, end_time,
   venue, target_participants, status, review_status, review_note, data)
values
  ('QA-ATOMIC-GUARD', 'qa-atomic@example.test', 'QA temporary club', 'Reviewed title', 'Academic', 'Reviewed content',
   '2027-01-12', '09:00', '12:00', 'Hall A', 20, 'auto', 'approved', 'Approved',
   '{"photos":["old-photo"],"collaborators":[],"externalPartners":[]}'::jsonb);
grant select, insert, update, delete on qa_event_review_guard to service_role;
set local role service_role;
select set_config('request.headers', '{"x-console-actor":"club"}', true);
do $$
begin
  -- No material change: metadata-only saves remain permitted.
  update qa_event_review_guard set data = data || '{"position":2}'::jsonb where id='QA-ATOMIC-GUARD';
  begin
    update qa_event_review_guard set name='Unreviewed title' where id='QA-ATOMIC-GUARD';
    raise exception 'FAIL: changed approved title was accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    update qa_event_review_guard set data=jsonb_set(data,'{photos}','["new-photo"]'::jsonb) where id='QA-ATOMIC-GUARD';
    raise exception 'FAIL: changed approved photos were accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    update qa_event_review_guard set data=jsonb_set(data,'{collaborators}','[{"clubId":"CLB-2","clubName":"Other"}]'::jsonb) where id='QA-ATOMIC-GUARD';
    raise exception 'FAIL: changed approved collaborators were accepted';
  exception when insufficient_privilege then null;
  end;
  -- Staff can update reviewed content.
  perform set_config('request.headers', '{"x-console-actor":"staff"}', true);
  update qa_event_review_guard set venue='Staff-reviewed Hall B' where id='QA-ATOMIC-GUARD';
  -- Simulate a stale club payload after a staff update. OLD must be the latest row.
  perform set_config('request.headers', '{"x-console-actor":"club"}', true);
  begin
    update qa_event_review_guard set venue='Hall A' where id='QA-ATOMIC-GUARD';
    raise exception 'FAIL: stale approved content overwrote staff changes';
  exception when insufficient_privilege then null;
  end;
  -- Legitimate changes move back into a reviewable state.
  update qa_event_review_guard set name='Draft revision', review_status='draft', review_note='' where id='QA-ATOMIC-GUARD';
  update qa_event_review_guard set name='Pending revision', review_status='pending' where id='QA-ATOMIC-GUARD';
  if not exists(select 1 from qa_event_review_guard where id='QA-ATOMIC-GUARD' and review_status='pending' and name='Pending revision') then
    raise exception 'FAIL: draft/pending transitions did not persist';
  end if;
end;
$$;
reset role;
select 'PASS: atomic reviewed-content guard, staff updates, stale payload rejection, and draft/pending transitions' as result;
-- Both triggers should coexist on the real table.
select tgname, pg_get_triggerdef(oid) as definition from pg_trigger
where tgrelid='public.club_events'::regclass and not tgisinternal
  and tgname in ('event_review_content_guard','event_mail');
rollback;

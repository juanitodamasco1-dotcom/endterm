-- Fictional project history, explicitly requested by the owner.
-- Additive, atomic and repeatable. Does not create accounts or send email.
begin;
set local "request.headers" = '{}';
create temporary table h22_source on commit drop as
select dataset from public.history_datasets where id='synthetic-club-history-2022-2026-v1';
do $$ begin
  if not exists(select 1 from h22_source where dataset->>'is_synthetic'='true'
    and jsonb_array_length(dataset->'events')=480) then
    raise exception 'Expected labelled history source is missing';
  end if;
end $$;

create temporary table h22_targets on commit drop as
select c.*, 'SYN-CLB-' || lpad((((row_number() over(order by adviser_email))-1)%8+1)::text,3,'0') as template_id
from public.clubs c where c.status='approved' and c.official_club_id is not null;

create temporary table h22_events on commit drop as
select t.adviser_email,t.official_club_id,t.club_name,t.category,
  'H22-'||t.official_club_id||'-'||(e->>'id') as event_id,e as source_event,
  coalesce((select jsonb_agg(i || jsonb_build_object('id','H22-'||t.official_club_id||'-'||(i->>'id'),
    'club_id',t.official_club_id,'event_id','H22-'||t.official_club_id||'-'||(e->>'id')))
    from jsonb_array_elements(s.dataset->'issues') i where i->>'event_id'=e->>'id'),'[]'::jsonb) as issues,
  coalesce((select jsonb_agg(x || jsonb_build_object('id','H22-'||t.official_club_id||'-'||(x->>'id'),
    'club_id',t.official_club_id,'event_id','H22-'||t.official_club_id||'-'||(e->>'id')))
    from jsonb_array_elements(s.dataset->'workflow_transactions') x where x->>'event_id'=e->>'id'),'[]'::jsonb) as transactions,
  (select count(*) from jsonb_array_elements(s.dataset->'audit_logs') a where a->>'entity_id'=e->>'id') as log_count
from h22_targets t cross join h22_source s cross join lateral jsonb_array_elements(s.dataset->'events') e
where e->>'club_id'=t.template_id;

insert into public.club_events(id,club_email,club_name,name,category,description,event_date,start_time,end_time,venue,
  target_participants,status,review_status,review_note,submitted_at,decided_at,data)
select event_id,adviser_email,club_name,replace(source_event->>'title','[SAMPLE] ',''),category,
  'Generated fictional project history. '||club_name||' hosted a '||lower(replace(source_event->>'title','[SAMPLE] ',''))||
  '. The attendance, issues and processing records are simulated.',
  source_event->>'event_date',source_event->>'start_time',source_event->>'end_time',
  'Campus '||case category when 'Academic' then 'Learning Laboratory' when 'Arts & Culture' then 'Arts Hall'
    when 'Sports & Recreation' then 'Sports Complex' when 'Environmental' then 'Community Garden' else 'Activity Center' end,
  (source_event->>'target_participants')::int,
  case when source_event->>'status'='cancelled' then 'cancelled' else 'auto' end,'approved',
  'Generated historical approval; not a live review decision.',
  (source_event->>'submitted_at')::timestamptz,(source_event->>'decided_at')::timestamptz,
  jsonb_build_object('isSynthetic',true,'is_synthetic',true,'sourceDataset','synthetic-club-history-2022-2026-v1',
    'actualAttendance',(source_event->>'actual_attendance')::int,'historyIssues',issues,
    'historyTransactions',transactions,'historyLogCount',log_count,'completedAt',source_event->>'completed_at',
    'photos','[]'::jsonb,'collaborators','[]'::jsonb,'externalPartners','[]'::jsonb,
    'review',jsonb_build_object('status','approved','note','Generated historical approval.',
      'submittedAt',source_event->>'submitted_at','decidedAt',source_event->>'decided_at'),
    'position',1000+row_number() over(partition by adviser_email order by source_event->>'event_date'))
from h22_events
on conflict(club_email,id) do nothing;

insert into public.club_members(id,club_email,club_name,full_name,email,program,year_level,role,joined_at,data)
select 'H22-'||t.official_club_id||'-'||(m->>'id'),t.adviser_email,t.club_name,
  'Fictional Member '||split_part(m->>'name',' ',3),
  'history-'||lower(t.official_club_id)||'-'||split_part(m->>'id','-MEM-',2)||'@example.test',
  'Historical student roster','Alumni','Member',m->>'joined_at',
  jsonb_build_object('isSynthetic',true,'sourceDataset','synthetic-club-history-2022-2026-v1',
    'firstName','Fictional','lastName','Member '||split_part(m->>'name',' ',3),'middleName','','extName','',
    'position',1000+row_number() over(partition by t.adviser_email order by m->>'id'))
from h22_targets t cross join h22_source s cross join lateral jsonb_array_elements(s.dataset->'member_records') m
where m->>'club_id'=t.template_id
on conflict(club_email,id) do nothing;

insert into public.audit_logs(id,created_at,actor,actor_role,console,club_id,club_name,action,target_type,target_id,
  result,summary,details)
select md5('h22-operational-v1:'||t.official_club_id||':'||(a->>'id'))::uuid,(a->>'created_at')::timestamptz,
  case when a->>'actor_role'='club_officer' then 'Generated Club Officer' else 'Generated OSA Staff' end,
  case when a->>'actor_role'='club_officer' then 'club_officer' else 'registrar' end,
  case when a->>'console'='Club Console' then 'Club Console' else 'Registrar Console' end,
  t.official_club_id,t.club_name,a->>'action','generated_history','H22-'||t.official_club_id||'-'||(a->>'entity_id'),
  'success','Generated history: '||replace(a->>'summary','Synthetic ',''),
  jsonb_build_object('is_synthetic',true,'source_dataset','synthetic-club-history-2022-2026-v1','source_id',a->>'id')
from h22_targets t cross join h22_source s cross join lateral jsonb_array_elements(s.dataset->'audit_logs') a
where a->>'club_id'=t.template_id
on conflict(id) do nothing;

insert into public.audit_logs(id,created_at,actor,actor_role,console,club_id,club_name,action,target_type,target_id,
  result,summary,old_value,new_value,details)
select md5('h22-workflow-v1:'||t.official_club_id||':'||(x->>'id'))::uuid,(x->>'occurred_at')::timestamptz,
  'Generated Workflow','registrar','Registrar Console',t.official_club_id,t.club_name,'WORKFLOW_COMPLETED',
  'workflow_transaction','H22-'||t.official_club_id||'-'||(x->>'id'),'success',
  'Generated history: '||replace(x->>'kind','_',' ')||' completed.',x->>'from_status',x->>'to_status',
  jsonb_build_object('is_synthetic',true,'source_dataset','synthetic-club-history-2022-2026-v1',
    'source_id',x->>'id','financial',false,'event_id',case when x->>'event_id' is not null then
      'H22-'||t.official_club_id||'-'||(x->>'event_id') else null end)
from h22_targets t cross join h22_source s cross join lateral jsonb_array_elements(s.dataset->'workflow_transactions') x
where x->>'club_id'=t.template_id
on conflict(id) do nothing;

-- Keep the browser cache compact: per-event children store only displayed fields.
update public.club_events e set data=(e.data-'is_synthetic') || jsonb_build_object(
  'historyIssues',coalesce((select jsonb_agg(jsonb_build_object('id',i->>'id','category',i->>'category',
    'status',i->>'status','description',i->>'description','resolution',i->>'resolution',
    'reported_at',i->>'reported_at','resolved_at',i->>'resolved_at')) from jsonb_array_elements(e.data->'historyIssues') i),'[]'::jsonb),
  'historyTransactions',coalesce((select jsonb_agg(jsonb_build_object('id',t->>'id','kind',t->>'kind',
    'occurred_at',t->>'occurred_at','from_status',t->>'from_status','to_status',t->>'to_status'))
    from jsonb_array_elements(e.data->'historyTransactions') t),'[]'::jsonb))
where e.data->>'sourceDataset'='synthetic-club-history-2022-2026-v1';

do $ begin
  if (select count(*) from h22_events)<>(select count(*)*60 from h22_targets) then raise exception 'Incomplete history source'; end if;
  if exists(select 1 from h22_events h left join public.club_events e on e.club_email=h.adviser_email and e.id=h.event_id
    where e.id is null or e.data->>'isSynthetic'<>'true') then raise exception 'History import verification failed'; end if;
end $$;
select (select count(*) from h22_targets) as clubs_with_history,
  (select count(*) from h22_events) as historical_events,
  (select count(*) from public.club_members where data->>'sourceDataset'='synthetic-club-history-2022-2026-v1') as historical_members,
  (select count(*) from public.audit_logs where details->>'source_dataset'='synthetic-club-history-2022-2026-v1') as historical_logs;
commit;

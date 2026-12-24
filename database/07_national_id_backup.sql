-- =============================================================================
-- SLS Workforce System - 07: national ID number, exports, backups
-- Run AFTER 06_improvements.sql. Safe to run once.
-- =============================================================================

create or replace function normalize_national_id(t text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(t, ''), '[^A-Za-z0-9]', '', 'g')) $$;

alter table candidates add column if not exists national_id text;
alter table candidates add column if not exists national_id_key text generated always as (nullif(normalize_national_id(national_id), '')) stored;
create unique index if not exists candidates_national_id_key_uq on candidates (national_id_key) where national_id_key is not null;

-- Editing a profile: refuse an ID number that belongs to someone else
create or replace function set_candidate_national_id(p_candidate uuid, p_national_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_other uuid;
begin
  perform require_staff();
  if nullif(normalize_national_id(p_national_id), '') is not null then
    select id into v_other from candidates where national_id_key = normalize_national_id(p_national_id) and id <> p_candidate;
    if found then raise exception 'DUPLICATE_ID:%', v_other; end if;
  end if;
  update candidates set national_id = nullif(upper(trim(p_national_id)), '') where id = p_candidate;
end $$;

-- Search text now includes the ID number
create or replace function refresh_person_search(p_candidate uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_candidate is null then return; end if;
  insert into person_search (candidate_id, search_text)
  select c.id, lower(concat_ws(' ',
      c.full_name, c.national_id, c.phone, c.alt_phone, c.phone_key, c.email, c.district, c.town, c.address,
      c.home_village, c.village_headman, c.traditional_authority, c.home_district,
      (select string_agg(coalesce(a.application_no, '') || ' ' || a.position || ' ' || coalesce(a.job_category, ''), ' ') from applications a where a.candidate_id = c.id),
      (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' ') from qualifications q where q.candidate_id = c.id),
      e.employee_no, cc.name, dp.name, w.name, d.job_position))
  from candidates c
  left join employees e on e.candidate_id = c.id
  left join deployments d on d.employee_id = e.id and d.status = 'active'
  left join client_companies cc on cc.id = d.company_id
  left join departments dp on dp.id = d.department_id
  left join workplaces w on w.id = d.workplace_id
  where c.id = p_candidate
  on conflict (candidate_id) do update set search_text = excluded.search_text;
end $$;

-- Views are recreated so they expose the new national_id column
drop view if exists employee_overview;
drop view if exists candidate_overview;
create view candidate_overview with (security_invoker = on) as
select
  c.*,
  e.id as employee_id,
  e.employee_no,
  (select string_agg(a.application_no, ', ' order by a.applied_on desc) from applications a where a.candidate_id = c.id) as application_nos,
  (select string_agg(distinct a.position, ', ') from applications a where a.candidate_id = c.id) as positions,
  (select a.position from applications a where a.candidate_id = c.id order by a.applied_on desc, a.created_at desc limit 1) as latest_position,
  (select a.job_category from applications a where a.candidate_id = c.id order by a.applied_on desc, a.created_at desc limit 1) as latest_category,
  (select count(*) from applications a where a.candidate_id = c.id) as application_count,
  (select max(i.interview_date) from interviews i where i.candidate_id = c.id) as last_interview_date,
  (select i.outcome from interviews i where i.candidate_id = c.id order by i.interview_date desc, i.created_at desc limit 1) as last_interview_outcome,
  (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' | ') from qualifications q where q.candidate_id = c.id and q.kind <> 'experience') as qualifications_text,
  (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' | ') from qualifications q where q.candidate_id = c.id and q.kind = 'experience') as experience_text,
  (select max(l.called_at) from call_logs l where l.candidate_id = c.id) as last_call_at,
  (select l.outcome from call_logs l where l.candidate_id = c.id order by l.called_at desc limit 1) as last_call_outcome,
  ps.search_text
from candidates c
left join employees e on e.candidate_id = c.id
left join person_search ps on ps.candidate_id = c.id;


create view employee_overview with (security_invoker = on) as
select
  e.id, e.employee_no, e.candidate_id, e.start_date, e.employment_status,
  c.full_name, c.gender, c.phone, c.alt_phone, c.email, c.district, c.town, c.address,
  d.id as deployment_id,
  d.company_id, cc.name as company_name,
  d.department_id, dp.name as department_name,
  d.workplace_id, w.name as workplace_name, w.district as workplace_district,
  d.job_position, d.assignment_type,
  d.start_date as assignment_start, d.end_date as assignment_end,
  d.working_schedule, d.report_at, d.supervisor_name, d.supervisor_phone,
  coalesce(a.status, case when d.id is null then 'awaiting_deployment' else 'available' end) as availability_status,
  a.verification, a.reason as availability_reason, a.expected_return,
  a.recorded_at as availability_recorded_at, a.approval_status as availability_approval,
  (a.expected_return is not null and a.expected_return < today_mw()
     and a.status not in ('available', 'assignment_ended', 'transferred', 'suspended')) as return_overdue,
  (d.end_date is not null and d.end_date between today_mw() and today_mw() + 7) as ending_soon,
  (d.end_date is not null and d.end_date < today_mw()) as assignment_overdue,
  (d.id is null and e.employment_status <> 'ended') as awaiting_reassignment,
  (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' | ') from qualifications q where q.candidate_id = c.id and q.kind <> 'experience') as qualifications_text,
  (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' | ') from qualifications q where q.candidate_id = c.id and q.kind = 'experience') as experience_text,
  ps.search_text
from employees e
join candidates c on c.id = e.candidate_id
left join deployments d on d.employee_id = e.id and d.status = 'active'
left join client_companies cc on cc.id = d.company_id
left join departments dp on dp.id = d.department_id
left join workplaces w on w.id = d.workplace_id
left join availability_records a on a.employee_id = e.id and a.is_current
left join person_search ps on ps.candidate_id = e.candidate_id;

create or replace function register_candidate(p_candidate jsonb, p_application jsonb, p_interview jsonb, p_quals jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_app uuid; v_existing uuid; q jsonb;
begin
  perform require_staff();
  if nullif(trim(p_candidate ->> 'full_name'), '') is null then raise exception 'Full name is required'; end if;
  if length(regexp_replace(coalesce(p_candidate ->> 'phone', ''), '[^0-9]', '', 'g')) < 9 then
    raise exception 'Enter a valid phone number';
  end if;
  if nullif(trim(p_application ->> 'position'), '') is null then raise exception 'Position applied for is required'; end if;
  select id into v_existing from candidates where phone_key = normalize_phone(p_candidate ->> 'phone');
  if found then raise exception 'DUPLICATE:%', v_existing; end if;
  if nullif(normalize_national_id(p_candidate ->> 'national_id'), '') is not null then
    select id into v_existing from candidates where national_id_key = normalize_national_id(p_candidate ->> 'national_id');
    if found then raise exception 'DUPLICATE_ID:%', v_existing; end if;
  end if;

  insert into candidates (full_name, national_id, gender, date_of_birth, phone, alt_phone, email, district, town, address,
                          home_village, village_headman, traditional_authority, home_district, nok_name, nok_phone, nok_relationship, created_by)
  values (
    trim(p_candidate ->> 'full_name'), nullif(upper(trim(p_candidate ->> 'national_id')), ''), nullif(p_candidate ->> 'gender', ''), nullif(p_candidate ->> 'date_of_birth', '')::date,
    trim(p_candidate ->> 'phone'), nullif(trim(p_candidate ->> 'alt_phone'), ''), nullif(trim(p_candidate ->> 'email'), ''),
    nullif(trim(p_candidate ->> 'district'), ''), nullif(trim(p_candidate ->> 'town'), ''),
    nullif(trim(p_candidate ->> 'address'), ''),
    nullif(trim(p_candidate ->> 'home_village'), ''), nullif(trim(p_candidate ->> 'village_headman'), ''),
    nullif(trim(p_candidate ->> 'traditional_authority'), ''), nullif(trim(p_candidate ->> 'home_district'), ''),
    nullif(trim(p_candidate ->> 'nok_name'), ''), nullif(trim(p_candidate ->> 'nok_phone'), ''),
    nullif(trim(p_candidate ->> 'nok_relationship'), ''), auth.uid())
  returning id into v_id;

  if p_candidate ? 'criminal_record' or p_candidate ? 'health_complications' then
    perform save_candidate_sensitive(v_id, p_candidate ->> 'criminal_record', p_candidate ->> 'criminal_details',
                                     p_candidate ->> 'health_complications', p_candidate ->> 'health_details');
  end if;

  insert into applications (candidate_id, position, job_category, applied_on, hr_comments, created_by)
  values (v_id, trim(p_application ->> 'position'), nullif(p_application ->> 'job_category', ''),
          coalesce(nullif(p_application ->> 'applied_on', '')::date, today_mw()),
          nullif(trim(p_application ->> 'hr_comments'), ''), auth.uid())
  returning id into v_app;

  if p_interview is not null and nullif(p_interview ->> 'interview_date', '') is not null then
    perform add_interview(v_app, (p_interview ->> 'interview_date')::date, coalesce(nullif(p_interview ->> 'outcome', ''), 'pending'),
                          p_interview ->> 'interviewer', p_interview ->> 'comments');
  end if;

  if p_quals is not null then
    for q in select * from jsonb_array_elements(p_quals) loop
      if nullif(trim(q ->> 'title'), '') is not null and q ->> 'kind' in ('academic', 'professional', 'experience') then
        insert into qualifications (candidate_id, kind, title, institution, period)
        values (v_id, q ->> 'kind', trim(q ->> 'title'), nullif(trim(q ->> 'institution'), ''), nullif(trim(q ->> 'period'), ''));
      end if;
    end loop;
  end if;
  return v_id;
end $$;

-- Export and backup are written to the audit log
create or replace function log_event(p_action text, p_table text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if p_action not in ('EXPORT', 'BACKUP') then raise exception 'Not allowed'; end if;
  if p_action = 'BACKUP' and not is_management() then raise exception 'Management only'; end if;
  insert into audit_logs (user_id, action, table_name, record_id, new_data)
  values (auth.uid(), p_action, p_table, null, jsonb_build_object('note', left(coalesce(p_note, ''), 300)));
end $$;

create or replace function last_backup_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(created_at) from audit_logs where action = 'BACKUP' and is_management()
$$;

-- Privileges
revoke all on candidate_overview, employee_overview from anon;
grant select on candidate_overview, employee_overview to authenticated;
grant all on candidate_overview, employee_overview to service_role;
revoke execute on function set_candidate_national_id(uuid, text) from public, anon;
revoke execute on function log_event(text, text, text) from public, anon;
revoke execute on function last_backup_at() from public, anon;
revoke execute on function register_candidate(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function set_candidate_national_id(uuid, text), log_event(text, text, text), last_backup_at(), register_candidate(jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;

-- Refresh search text for existing people
select refresh_person_search(id) from candidates;

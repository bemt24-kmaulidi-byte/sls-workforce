-- ============================================================================
-- SLS Workforce Management System - 06 IMPROVEMENTS
--  * home village address (village headman, traditional authority, district)
--  * next of kin (name, phone, relationship)
--  * criminal record and health complications (kept in their own table)
--  * fast search (one pre-built search text per person with a trigram index)
-- Safe to run once on an existing database.
-- ============================================================================

alter table candidates add column if not exists home_village text;
alter table candidates add column if not exists village_headman text;
alter table candidates add column if not exists traditional_authority text;
alter table candidates add column if not exists home_district text;
alter table candidates add column if not exists nok_name text;
alter table candidates add column if not exists nok_phone text;
alter table candidates add column if not exists nok_relationship text;

-- ---------------------------------------------------------------------------
-- Sensitive information: kept apart from the main record, never in reports or exports
-- ---------------------------------------------------------------------------
create table if not exists candidate_sensitive (
  candidate_id uuid primary key references candidates(id) on delete cascade,
  criminal_record text not null default 'not_asked' check (criminal_record in ('not_asked', 'none', 'yes', 'not_disclosed')),
  criminal_details text,
  health_complications text not null default 'not_asked' check (health_complications in ('not_asked', 'none', 'yes', 'not_disclosed')),
  health_details text,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table candidate_sensitive enable row level security;
drop policy if exists "staff read" on candidate_sensitive;
create policy "staff read" on candidate_sensitive for select to authenticated using (is_staff());
drop trigger if exists audit_candidate_sensitive on candidate_sensitive;
create trigger audit_candidate_sensitive after insert or update or delete on candidate_sensitive
  for each row execute function log_audit();

create or replace function save_candidate_sensitive(
  p_candidate uuid, p_criminal text, p_criminal_details text, p_health text, p_health_details text
) returns void language plpgsql security definer set search_path = public as $$
declare v_crim text := coalesce(nullif(p_criminal, ''), 'not_asked'); v_health text := coalesce(nullif(p_health, ''), 'not_asked');
begin
  perform require_staff();
  if not exists (select 1 from candidates where id = p_candidate) then raise exception 'Person not found'; end if;
  if v_crim not in ('not_asked', 'none', 'yes', 'not_disclosed') or v_health not in ('not_asked', 'none', 'yes', 'not_disclosed') then
    raise exception 'Unknown answer';
  end if;
  if v_crim = 'yes' and nullif(trim(p_criminal_details), '') is null then raise exception 'Give details of the criminal record'; end if;
  if v_health = 'yes' and nullif(trim(p_health_details), '') is null then raise exception 'Give details of the health complication'; end if;
  insert into candidate_sensitive (candidate_id, criminal_record, criminal_details, health_complications, health_details, updated_by)
  values (p_candidate, v_crim, case when v_crim = 'yes' then trim(p_criminal_details) end,
          v_health, case when v_health = 'yes' then trim(p_health_details) end, auth.uid())
  on conflict (candidate_id) do update set
    criminal_record = excluded.criminal_record, criminal_details = excluded.criminal_details,
    health_complications = excluded.health_complications, health_details = excluded.health_details,
    updated_by = auth.uid(), updated_at = now();
end $$;

-- ---------------------------------------------------------------------------
-- Fast search: one lower-case search text per person, kept up to date by triggers
-- ---------------------------------------------------------------------------
create table if not exists person_search (
  candidate_id uuid primary key references candidates(id) on delete cascade,
  search_text text not null default ''
);
alter table person_search enable row level security;
drop policy if exists "staff read" on person_search;
create policy "staff read" on person_search for select to authenticated using (is_staff());

create or replace function refresh_person_search(p_candidate uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_candidate is null then return; end if;
  insert into person_search (candidate_id, search_text)
  select c.id, lower(concat_ws(' ',
      c.full_name, c.phone, c.alt_phone, c.phone_key, c.email, c.district, c.town, c.address,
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

create or replace function trg_ps_candidate() returns trigger language plpgsql as $$
begin perform refresh_person_search(new.id); return null; end $$;
create or replace function trg_ps_child() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then perform refresh_person_search(old.candidate_id); else perform refresh_person_search(new.candidate_id); end if;
  return null;
end $$;
create or replace function trg_ps_deployment() returns trigger language plpgsql as $$
declare v_emp uuid;
begin
  if tg_op = 'DELETE' then v_emp := old.employee_id; else v_emp := new.employee_id; end if;
  perform refresh_person_search((select candidate_id from employees where id = v_emp));
  return null;
end $$;
create or replace function trg_ps_company() returns trigger language plpgsql as $$
declare r record;
begin
  if new.name is distinct from old.name then
    for r in select e.candidate_id from employees e join deployments d on d.employee_id = e.id and d.status = 'active' where d.company_id = new.id loop
      perform refresh_person_search(r.candidate_id);
    end loop;
  end if;
  return null;
end $$;

drop trigger if exists ps_candidate on candidates;
create trigger ps_candidate after insert or update on candidates for each row execute function trg_ps_candidate();
drop trigger if exists ps_applications on applications;
create trigger ps_applications after insert or update or delete on applications for each row execute function trg_ps_child();
drop trigger if exists ps_qualifications on qualifications;
create trigger ps_qualifications after insert or update or delete on qualifications for each row execute function trg_ps_child();
drop trigger if exists ps_employees on employees;
create trigger ps_employees after insert or update or delete on employees for each row execute function trg_ps_child();
drop trigger if exists ps_deployments on deployments;
create trigger ps_deployments after insert or update or delete on deployments for each row execute function trg_ps_deployment();
drop trigger if exists ps_company on client_companies;
create trigger ps_company after update on client_companies for each row execute function trg_ps_company();

do $$
declare s text;
begin
  select n.nspname into s from pg_extension x join pg_namespace n on n.oid = x.extnamespace where x.extname = 'pg_trgm';
  if s is null then
    begin
      create schema if not exists extensions;
      create extension if not exists pg_trgm with schema extensions;
      s := 'extensions';
    exception when others then s := null;
    end;
  end if;
  if s is not null then
    execute format('create index if not exists person_search_trgm_idx on person_search using gin (search_text %I.gin_trgm_ops)', s);
  end if;
end $$;

select refresh_person_search(id) from candidates;

-- Views now carry the search text (re-created because candidates gained columns)
drop view if exists candidate_overview;
drop view if exists employee_overview;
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


-- Registration now stores home village, next of kin and the sensitive answers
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

  insert into candidates (full_name, gender, date_of_birth, phone, alt_phone, email, district, town, address,
                          home_village, village_headman, traditional_authority, home_district, nok_name, nok_phone, nok_relationship, created_by)
  values (
    trim(p_candidate ->> 'full_name'), nullif(p_candidate ->> 'gender', ''), nullif(p_candidate ->> 'date_of_birth', '')::date,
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


-- Privileges
revoke all on candidate_sensitive, person_search from anon;
grant select on candidate_sensitive, person_search to authenticated;
grant all on candidate_sensitive, person_search to service_role;
revoke all on candidate_overview, employee_overview from anon;
grant select on candidate_overview, employee_overview to authenticated;
grant all on candidate_overview, employee_overview to service_role;
revoke execute on function save_candidate_sensitive(uuid, text, text, text, text) from public, anon;
revoke execute on function refresh_person_search(uuid) from public, anon, authenticated;
revoke execute on function register_candidate(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function save_candidate_sensitive(uuid, text, text, text, text) to authenticated, service_role;
grant execute on function register_candidate(jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;

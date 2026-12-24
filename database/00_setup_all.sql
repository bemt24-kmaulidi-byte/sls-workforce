-- SLS Workforce Management System: COMPLETE SETUP (schema + functions + security).
-- Paste this whole file into the Supabase SQL Editor and press Run. Optional afterwards: 04_sample_data.sql

-- ============================================================================
-- SLS Workforce Management System - 01 SCHEMA
-- Run order: 01_schema.sql -> 02_functions.sql -> 03_security.sql -> (04_sample_data.sql)
-- Target: Supabase (PostgreSQL 15+)
-- ============================================================================

-- Helper: today's date in Malawi (Africa/Blantyre)
create or replace function today_mw() returns date
language sql stable as $$ select (now() at time zone 'Africa/Blantyre')::date $$;

-- Helper: normalise phone numbers so the same person is never registered twice
-- (0999123456, 999123456, +265 999 123 456 all become 0999123456)
create or replace function normalize_phone(p text) returns text
language sql immutable as $$
  select case when p is null then null else (
    select case
      when d like '265%' and length(d) >= 12 then '0' || substr(d, 4)
      when length(d) = 9 then '0' || d
      else d end
    from (select regexp_replace(p, '[^0-9]', '', 'g') as d) s) end
$$;

create sequence if not exists application_seq start 1;
create sequence if not exists employee_seq start 1;

-- ---------------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  role text not null default 'hr' check (role in ('management', 'hr')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active)
$$;

create or replace function is_management() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and role = 'management')
$$;

create or replace function require_staff() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'You are not authorised to do this' using errcode = '42501';
  end if;
end $$;

create or replace function require_management() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_management() then
    raise exception 'Only management can do this' using errcode = '42501';
  end if;
end $$;

-- The first user ever created becomes active management. Every later account is created INACTIVE,
-- so nobody can gain access by signing up on their own. Management creates and activates staff
-- accounts from Reports & Administration > Users (or with: npm run create-user).
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, role, is_active)
  values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when exists (select 1 from profiles) then 'hr' else 'management' end,
    not exists (select 1 from profiles)      -- everyone after the first user stays INACTIVE until management activates them
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- CANDIDATES, APPLICATIONS, INTERVIEWS, QUALIFICATIONS
-- ---------------------------------------------------------------------------
create table candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 1),
  gender text check (gender in ('Male', 'Female', 'Other')),
  date_of_birth date,
  phone text not null check (length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 9),
  phone_key text generated always as (normalize_phone(phone)) stored,
  alt_phone text,
  email text,
  district text,
  town text,
  address text,
  status text not null default 'new_applicant' check (status in (
    'new_applicant', 'interviewed', 'shortlisted', 'selected',
    'not_selected', 'reserve', 'pending_decision', 'converted')),
  next_follow_up date,
  is_sample boolean not null default false,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One person = one candidate record (phone number is the unique key)
create unique index candidates_phone_key_uq on candidates (phone_key);
create index candidates_district_idx on candidates (lower(district));
create index candidates_town_idx on candidates (lower(town));
create index candidates_status_idx on candidates (status);
create index candidates_follow_up_idx on candidates (next_follow_up) where next_follow_up is not null;

create table applications (
  id uuid primary key default gen_random_uuid(),
  application_no text not null unique default '',
  candidate_id uuid not null references candidates(id) on delete cascade,
  position text not null check (length(trim(position)) > 0),
  job_category text,
  applied_on date not null default today_mw(),
  hr_comments text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index applications_candidate_idx on applications (candidate_id);

create table interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  candidate_id uuid not null references candidates(id) on delete cascade,
  interview_date date not null,
  outcome text not null default 'pending' check (outcome in ('pending', 'successful', 'unsuccessful', 'absent')),
  interviewer text,
  comments text,
  recorded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index interviews_candidate_idx on interviews (candidate_id);

create table qualifications (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references candidates(id) on delete cascade,
  kind text not null check (kind in ('academic', 'professional', 'experience')),
  title text not null,            -- qualification, certificate or job title
  institution text,               -- school, college, training body or employer
  period text,                    -- e.g. "2018 - 2021"
  created_at timestamptz not null default now()
);
create index qualifications_candidate_idx on qualifications (candidate_id);

create table candidate_status_history (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references candidates(id) on delete cascade,
  status text not null,
  note text,
  changed_by uuid references profiles(id) on delete set null,
  changed_at timestamptz not null default clock_timestamp()
);
create index candidate_status_history_idx on candidate_status_history (candidate_id, changed_at desc);

-- ---------------------------------------------------------------------------
-- EMPLOYEES  (one person, one permanent employee record)
-- ---------------------------------------------------------------------------
create table employees (
  id uuid primary key default gen_random_uuid(),
  employee_no text not null unique default '',
  candidate_id uuid not null unique references candidates(id) on delete restrict,
  start_date date not null default today_mw(),
  employment_status text not null default 'active' check (employment_status in ('active', 'suspended', 'ended')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- CLIENT COMPANIES
-- ---------------------------------------------------------------------------
create table client_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  registration_no text,
  address text,
  district text,
  town text,
  contact_person text,
  contact_phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references client_companies(id) on delete cascade,
  name text not null,
  unique (company_id, name)
);

create table workplaces (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references client_companies(id) on delete cascade,
  name text not null,
  address text,
  district text,
  unique (company_id, name)
);

-- ---------------------------------------------------------------------------
-- DEPLOYMENTS & TRANSFERS (history is never deleted)
-- ---------------------------------------------------------------------------
create table deployments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  company_id uuid not null references client_companies(id) on delete restrict,
  department_id uuid references departments(id) on delete restrict,
  workplace_id uuid references workplaces(id) on delete restrict,
  job_position text not null,
  supervisor_name text,
  supervisor_phone text,
  assignment_type text not null check (assignment_type in ('temporary', 'scheduled', 'permanent')),
  start_date date not null,
  end_date date,                       -- planned end (required for temporary)
  report_at timestamptz,               -- reporting date & time (required for scheduled)
  working_schedule text,
  instructions text,
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_on date,
  end_reason text,
  authorised_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  check (end_date is null or end_date >= start_date)
);
-- An employee can only have ONE current assignment
create unique index deployments_one_active_uq on deployments (employee_id) where status = 'active';
create index deployments_company_idx on deployments (company_id) where status = 'active';
create index deployments_employee_idx on deployments (employee_id, start_date desc);

create table transfers (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  from_deployment_id uuid not null,
  to_deployment_id uuid not null,
  effective_date date not null,
  reason text not null,
  notes text,
  authorised_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint transfers_from_dep_fk foreign key (from_deployment_id) references deployments(id) on delete restrict,
  constraint transfers_to_dep_fk foreign key (to_deployment_id) references deployments(id) on delete restrict
);
create index transfers_employee_idx on transfers (employee_id, effective_date desc);

-- ---------------------------------------------------------------------------
-- LEAVE / EXCUSES, SUSPENSIONS
-- ---------------------------------------------------------------------------
create table leave_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  kind text not null check (kind in (
    'approved_leave', 'excused_absence', 'temporary_unavailability', 'medical', 'absence_without_notice')),
  reason text,
  start_date date not null,
  expected_end_date date,
  actual_return_date date,
  notes text,
  status text not null default 'open' check (status in ('open', 'closed', 'rejected')),
  approval_status text not null default 'not_required' check (approval_status in ('not_required', 'pending', 'approved', 'rejected')),
  approved_by uuid references profiles(id) on delete set null,
  approved_at timestamptz,
  decision_note text,
  recorded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  check (expected_end_date is null or expected_end_date >= start_date)
);
create index leave_records_employee_idx on leave_records (employee_id, start_date desc);
create index leave_records_pending_idx on leave_records (approval_status) where approval_status = 'pending';

create table suspensions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  reason text not null check (length(trim(reason)) > 0),
  start_date date not null,
  expected_end_date date,
  actual_end_date date,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'lifted')),
  requested_by uuid references profiles(id) on delete set null,
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  lifted_by uuid references profiles(id) on delete set null,
  lifted_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (expected_end_date is null or expected_end_date >= start_date)
);
create unique index suspensions_one_open_uq on suspensions (employee_id) where status in ('pending', 'active');

-- ---------------------------------------------------------------------------
-- WORKPLACE AVAILABILITY (not attendance: current status + reason, with history)
-- ---------------------------------------------------------------------------
create table availability_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  deployment_id uuid references deployments(id) on delete restrict,
  company_id uuid references client_companies(id) on delete restrict,
  workplace_id uuid references workplaces(id) on delete restrict,
  status text not null check (status in (
    'available', 'temporarily_away', 'excused', 'on_leave', 'unavailable',
    'suspended', 'transferred', 'assignment_ended')),
  verification text not null default 'reported' check (verification in ('reported', 'verified')),
  reason text,
  expected_return date,
  notes text,
  recorded_by uuid references profiles(id) on delete set null,
  approval_status text not null default 'not_required' check (approval_status in ('not_required', 'pending', 'approved', 'rejected')),
  leave_id uuid references leave_records(id) on delete set null,
  is_current boolean not null default true,
  recorded_at timestamptz not null default clock_timestamp()
);
create unique index availability_one_current_uq on availability_records (employee_id) where is_current;
create index availability_employee_idx on availability_records (employee_id, recorded_at desc);
create index availability_company_idx on availability_records (company_id);

-- ---------------------------------------------------------------------------
-- DOCUMENTS (files live in the private Supabase Storage bucket "documents")
-- ---------------------------------------------------------------------------
create table documents (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references candidates(id) on delete cascade,
  employee_id uuid references employees(id) on delete restrict,
  leave_id uuid references leave_records(id) on delete cascade,
  availability_id uuid references availability_records(id) on delete cascade,
  doc_type text not null default 'Other',
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint,
  uploaded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (candidate_id is not null or employee_id is not null or leave_id is not null or availability_id is not null)
);
create index documents_candidate_idx on documents (candidate_id);
create index documents_employee_idx on documents (employee_id);

-- ---------------------------------------------------------------------------
-- CALL HISTORY, NOTIFICATIONS, AUDIT LOG
-- ---------------------------------------------------------------------------
create table call_logs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references candidates(id) on delete cascade,
  phone_called text not null,
  channel text not null default 'phone' check (channel in ('phone', 'whatsapp')),
  called_at timestamptz not null default now(),
  officer_id uuid references profiles(id) on delete set null,
  outcome text not null check (outcome in (
    'answered', 'not_answered', 'call_failed', 'number_unavailable', 'callback_requested', 'wrong_number')),
  notes text,
  next_follow_up date,
  created_at timestamptz not null default clock_timestamp()
);
create index call_logs_candidate_idx on call_logs (candidate_id, called_at desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on notifications (user_id, is_read, created_at desc);

create table audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references profiles(id) on delete set null,
  action text not null,
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs (created_at desc);
create index audit_logs_table_idx on audit_logs (table_name, created_at desc);

-- ---------------------------------------------------------------------------
-- TRIGGERS
-- ---------------------------------------------------------------------------
create or replace function trg_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger candidates_touch before update on candidates
  for each row execute function trg_touch_updated_at();

create or replace function trg_application_no() returns trigger language plpgsql as $$
begin
  if new.application_no is null or new.application_no = '' then
    new.application_no := 'APP-' || to_char(today_mw(), 'YYYY') || '-' || lpad(nextval('application_seq')::text, 5, '0');
  end if;
  return new;
end $$;
create trigger applications_no before insert on applications
  for each row execute function trg_application_no();

create or replace function trg_employee_no() returns trigger language plpgsql as $$
begin
  if new.employee_no is null or new.employee_no = '' then
    new.employee_no := 'SLS-' || lpad(nextval('employee_seq')::text, 5, '0');
  end if;
  return new;
end $$;
create trigger employees_no before insert on employees
  for each row execute function trg_employee_no();

-- Candidate status changes are always recorded (decisions are never overwritten)
create or replace function trg_candidate_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into candidate_status_history (candidate_id, status, note, changed_by)
    values (new.id, new.status, 'Candidate registered', auth.uid());
  elsif new.status is distinct from old.status then
    insert into candidate_status_history (candidate_id, status, note, changed_by)
    values (new.id, new.status, nullif(current_setting('app.status_note', true), ''), auth.uid());
  end if;
  return new;
end $$;
create trigger candidates_status_history after insert or update of status on candidates
  for each row execute function trg_candidate_status();

-- Latest call decides the follow-up date (a call with no follow-up date clears it)
create or replace function trg_call_follow_up() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update candidates set next_follow_up = new.next_follow_up where id = new.candidate_id;
  return new;
end $$;
create trigger call_logs_follow_up after insert on call_logs
  for each row execute function trg_call_follow_up();

-- Generic audit trail
create or replace function log_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if tg_op = 'DELETE' then v_id := to_jsonb(old) ->> 'id'; else v_id := to_jsonb(new) ->> 'id'; end if;
  insert into audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(), tg_op, tg_table_name, v_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'candidates', 'applications', 'interviews', 'qualifications', 'employees',
    'client_companies', 'departments', 'workplaces', 'deployments', 'transfers',
    'leave_records', 'suspensions', 'availability_records', 'documents', 'call_logs']
  loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function log_audit()',
                   'audit_' || t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- VIEWS (security_invoker: row level security of the logged-in user applies)
-- ---------------------------------------------------------------------------
create or replace view candidate_overview with (security_invoker = on) as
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
  (select l.outcome from call_logs l where l.candidate_id = c.id order by l.called_at desc limit 1) as last_call_outcome
from candidates c
left join employees e on e.candidate_id = c.id;

create or replace view employee_overview with (security_invoker = on) as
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
  (select string_agg(q.title || ' ' || coalesce(q.institution, ''), ' | ') from qualifications q where q.candidate_id = c.id and q.kind = 'experience') as experience_text
from employees e
join candidates c on c.id = e.candidate_id
left join deployments d on d.employee_id = e.id and d.status = 'active'
left join client_companies cc on cc.id = d.company_id
left join departments dp on dp.id = d.department_id
left join workplaces w on w.id = d.workplace_id
left join availability_records a on a.employee_id = e.id and a.is_current;

-- ============================================================================
-- SLS Workforce Management System - 02 FUNCTIONS (business rules)
-- All writes that change deployment, availability or employment state go through
-- these functions so the rules cannot be bypassed from the browser.
-- Functions starting with "_" are internal helpers and are not callable by users.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Internal: record an availability change (keeps full history)
-- ---------------------------------------------------------------------------
create or replace function _set_availability(
  p_employee uuid, p_status text, p_verification text, p_reason text, p_expected date,
  p_notes text, p_approval text, p_leave uuid, p_current boolean default true
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dep deployments; v_id uuid;
begin
  select * into v_dep from deployments where employee_id = p_employee and status = 'active';
  if p_current then
    update availability_records set is_current = false where employee_id = p_employee and is_current;
  end if;
  insert into availability_records (
    employee_id, deployment_id, company_id, workplace_id, status, verification, reason,
    expected_return, notes, recorded_by, approval_status, leave_id, is_current)
  values (
    p_employee, v_dep.id, v_dep.company_id, v_dep.workplace_id, p_status,
    coalesce(p_verification, 'reported'), p_reason, p_expected, p_notes, auth.uid(),
    coalesce(p_approval, 'not_required'), p_leave, p_current)
  returning id into v_id;
  return v_id;
end $$;

-- Internal: validate the details of an assignment
create or replace function _validate_assignment(
  p_company uuid, p_department uuid, p_workplace uuid, p_position text, p_type text,
  p_start date, p_end date, p_report_at timestamptz
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from client_companies where id = p_company and is_active) then
    raise exception 'Choose an active client company';
  end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and company_id = p_company) then
    raise exception 'That department does not belong to the selected company';
  end if;
  if p_workplace is not null and not exists (select 1 from workplaces where id = p_workplace and company_id = p_company) then
    raise exception 'That workplace does not belong to the selected company';
  end if;
  if p_position is null or length(trim(p_position)) = 0 then
    raise exception 'Job position is required';
  end if;
  if p_type not in ('temporary', 'scheduled', 'permanent') then
    raise exception 'Choose an assignment type';
  end if;
  if p_start is null then raise exception 'Start date is required'; end if;
  if p_type = 'temporary' and p_end is null then
    raise exception 'A temporary assignment needs an end date';
  end if;
  if p_type = 'scheduled' and p_report_at is null then
    raise exception 'A scheduled assignment needs a reporting date and time';
  end if;
  if p_end is not null and p_end < p_start then
    raise exception 'End date cannot be before the start date';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Candidates
-- ---------------------------------------------------------------------------
create or replace function set_candidate_status(p_candidate uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_cur text;
begin
  perform require_staff();
  if p_status not in ('new_applicant', 'interviewed', 'shortlisted', 'selected', 'not_selected', 'reserve', 'pending_decision') then
    raise exception 'Invalid status. Use "Register as employee" to convert a candidate.';
  end if;
  select status into v_cur from candidates where id = p_candidate for update;
  if not found then raise exception 'Candidate not found'; end if;
  if v_cur = 'converted' then raise exception 'This candidate is already an employee'; end if;
  if v_cur = p_status then raise exception 'The candidate already has that status'; end if;
  perform set_config('app.status_note', coalesce(p_note, ''), true);
  update candidates set status = p_status,
    next_follow_up = case when p_status = 'not_selected' then null else next_follow_up end
  where id = p_candidate;
end $$;

create or replace function convert_candidate_to_employee(p_candidate uuid, p_start_date date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_c candidates; v_emp employees;
begin
  perform require_staff();
  select * into v_c from candidates where id = p_candidate for update;
  if not found then raise exception 'Candidate not found'; end if;
  if exists (select 1 from employees where candidate_id = p_candidate) then
    raise exception 'This person is already registered as an employee';
  end if;
  if v_c.status <> 'selected' then
    raise exception 'Only candidates with the status "Selected" can be registered as employees';
  end if;
  insert into employees (candidate_id, start_date, created_by)
  values (p_candidate, coalesce(p_start_date, today_mw()), auth.uid())
  returning * into v_emp;
  perform set_config('app.status_note', 'Registered as employee ' || v_emp.employee_no, true);
  update candidates set status = 'converted', next_follow_up = null where id = p_candidate;
  return v_emp.id;
end $$;

-- Register a new candidate with first application, optional interview and qualifications,
-- all in one step. A phone number already on file is reported as DUPLICATE:<candidate id>.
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

  insert into candidates (full_name, gender, date_of_birth, phone, alt_phone, email, district, town, address, created_by)
  values (
    trim(p_candidate ->> 'full_name'), nullif(p_candidate ->> 'gender', ''), nullif(p_candidate ->> 'date_of_birth', '')::date,
    trim(p_candidate ->> 'phone'), nullif(trim(p_candidate ->> 'alt_phone'), ''), nullif(trim(p_candidate ->> 'email'), ''),
    nullif(trim(p_candidate ->> 'district'), ''), nullif(trim(p_candidate ->> 'town'), ''),
    nullif(trim(p_candidate ->> 'address'), ''), auth.uid())
  returning id into v_id;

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

-- Additional application for a person already on file (no duplicate person record)
create or replace function add_application(p_candidate uuid, p_application jsonb, p_interview jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_app uuid;
begin
  perform require_staff();
  if not exists (select 1 from candidates where id = p_candidate) then raise exception 'Candidate not found'; end if;
  if nullif(trim(p_application ->> 'position'), '') is null then raise exception 'Position applied for is required'; end if;
  insert into applications (candidate_id, position, job_category, applied_on, hr_comments, created_by)
  values (p_candidate, trim(p_application ->> 'position'), nullif(p_application ->> 'job_category', ''),
          coalesce(nullif(p_application ->> 'applied_on', '')::date, today_mw()),
          nullif(trim(p_application ->> 'hr_comments'), ''), auth.uid())
  returning id into v_app;
  if p_interview is not null and nullif(p_interview ->> 'interview_date', '') is not null then
    perform add_interview(v_app, (p_interview ->> 'interview_date')::date, coalesce(nullif(p_interview ->> 'outcome', ''), 'pending'),
                          p_interview ->> 'interviewer', p_interview ->> 'comments');
  end if;
  return v_app;
end $$;

-- Record an interview for an application. A "new applicant" becomes "interviewed".
create or replace function add_interview(p_application uuid, p_date date, p_outcome text, p_interviewer text, p_comments text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cand uuid; v_id uuid;
begin
  perform require_staff();
  if p_outcome not in ('pending', 'successful', 'unsuccessful', 'absent') then raise exception 'Invalid interview outcome'; end if;
  if p_date is null then raise exception 'Interview date is required'; end if;
  select candidate_id into v_cand from applications where id = p_application;
  if not found then raise exception 'Application not found'; end if;
  insert into interviews (application_id, candidate_id, interview_date, outcome, interviewer, comments, recorded_by)
  values (p_application, v_cand, p_date, p_outcome, nullif(trim(p_interviewer), ''), nullif(trim(p_comments), ''), auth.uid())
  returning id into v_id;
  if p_outcome <> 'absent' and exists (select 1 from candidates where id = v_cand and status = 'new_applicant') then
    perform set_config('app.status_note', 'Interview recorded', true);
    update candidates set status = 'interviewed' where id = v_cand;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Deployment, transfer, end of assignment
-- ---------------------------------------------------------------------------
create or replace function assign_employee(
  p_employee uuid, p_company uuid, p_department uuid, p_workplace uuid, p_position text,
  p_supervisor_name text, p_supervisor_phone text, p_type text, p_start date, p_end date,
  p_report_at timestamptz, p_schedule text, p_instructions text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp employees; v_id uuid;
begin
  perform require_staff();
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  if v_emp.employment_status = 'suspended' then
    raise exception 'This employee is under formal suspension and cannot be deployed';
  end if;
  if v_emp.employment_status = 'ended' then
    raise exception 'This employee''s employment has ended';
  end if;
  if exists (select 1 from deployments where employee_id = p_employee and status = 'active') then
    raise exception 'This employee already has a current assignment. Use Transfer to move them.';
  end if;
  perform _validate_assignment(p_company, p_department, p_workplace, p_position, p_type, p_start, p_end, p_report_at);

  insert into deployments (
    employee_id, company_id, department_id, workplace_id, job_position, supervisor_name, supervisor_phone,
    assignment_type, start_date, end_date, report_at, working_schedule, instructions, authorised_by)
  values (
    p_employee, p_company, p_department, p_workplace, trim(p_position), nullif(trim(p_supervisor_name), ''),
    nullif(trim(p_supervisor_phone), ''), p_type, p_start, p_end, p_report_at,
    nullif(trim(p_schedule), ''), nullif(trim(p_instructions), ''), auth.uid())
  returning id into v_id;

  perform _set_availability(p_employee, 'available', 'reported', 'Newly assigned', null, null, 'not_required', null);
  return v_id;
end $$;

create or replace function transfer_employee(
  p_employee uuid, p_company uuid, p_department uuid, p_workplace uuid, p_position text,
  p_supervisor_name text, p_supervisor_phone text, p_type text, p_effective date, p_end date,
  p_report_at timestamptz, p_schedule text, p_instructions text, p_reason text, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_emp employees; v_old deployments; v_new uuid; v_prev availability_records; v_company_name text;
begin
  perform require_staff();
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  if v_emp.employment_status = 'suspended' then
    raise exception 'This employee is under formal suspension. Management must lift the suspension before a transfer.';
  end if;
  select * into v_old from deployments where employee_id = p_employee and status = 'active';
  if not found then raise exception 'This employee has no current assignment. Use Assign instead.'; end if;
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Reason for movement is required'; end if;
  if p_effective is null then raise exception 'Effective date is required'; end if;
  if p_effective < v_old.start_date then raise exception 'Effective date cannot be before the current assignment started'; end if;
  perform _validate_assignment(p_company, p_department, p_workplace, p_position, p_type, p_effective, p_end, p_report_at);

  if v_old.company_id = p_company
     and v_old.department_id is not distinct from p_department
     and v_old.workplace_id is not distinct from p_workplace
     and lower(trim(v_old.job_position)) = lower(trim(p_position)) then
    raise exception 'Nothing has changed. Pick a different company, department, workplace or position.';
  end if;

  select * into v_prev from availability_records where employee_id = p_employee and is_current;

  -- history row for the old workplace, then close the old assignment
  perform _set_availability(p_employee, 'transferred', 'reported', 'Transferred', null, p_reason, 'not_required', null, false);
  update deployments set status = 'ended', ended_on = p_effective, end_reason = 'Transferred: ' || trim(p_reason)
  where id = v_old.id;

  insert into deployments (
    employee_id, company_id, department_id, workplace_id, job_position, supervisor_name, supervisor_phone,
    assignment_type, start_date, end_date, report_at, working_schedule, instructions, authorised_by)
  values (
    p_employee, p_company, p_department, p_workplace, trim(p_position), nullif(trim(p_supervisor_name), ''),
    nullif(trim(p_supervisor_phone), ''), p_type, p_effective, p_end, p_report_at,
    nullif(trim(p_schedule), ''), nullif(trim(p_instructions), ''), auth.uid())
  returning id into v_new;

  insert into transfers (employee_id, from_deployment_id, to_deployment_id, effective_date, reason, notes, authorised_by)
  values (p_employee, v_old.id, v_new, p_effective, trim(p_reason), nullif(trim(p_notes), ''), auth.uid());

  select name into v_company_name from client_companies where id = p_company;
  if v_prev.id is not null and v_prev.status in ('temporarily_away', 'unavailable', 'excused', 'on_leave') then
    -- an employee who is away stays "away" after the move
    perform _set_availability(p_employee, v_prev.status, v_prev.verification, v_prev.reason, v_prev.expected_return,
                              v_prev.notes, v_prev.approval_status, v_prev.leave_id);
  else
    perform _set_availability(p_employee, 'available', 'reported', 'Transferred to ' || v_company_name, null, null, 'not_required', null);
  end if;
  return v_new;
end $$;

create or replace function end_deployment(p_employee uuid, p_end_date date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_dep deployments; v_emp employees;
begin
  perform require_staff();
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  select * into v_dep from deployments where employee_id = p_employee and status = 'active';
  if not found then raise exception 'This employee has no current assignment'; end if;
  if p_end_date is not null and p_end_date < v_dep.start_date then
    raise exception 'End date cannot be before the assignment started';
  end if;
  if v_emp.employment_status <> 'suspended' then
    perform _set_availability(p_employee, 'assignment_ended', 'reported',
      coalesce(nullif(trim(p_reason), ''), 'Assignment ended'), null, null, 'not_required', null);
  end if;
  update deployments set status = 'ended', ended_on = coalesce(p_end_date, today_mw()),
    end_reason = coalesce(nullif(trim(p_reason), ''), 'Assignment ended')
  where id = v_dep.id;
end $$;

-- ---------------------------------------------------------------------------
-- Availability (NOT attendance). Never changes employment status.
-- Excused / leave / suspended are created by the leave and suspension functions.
-- ---------------------------------------------------------------------------
create or replace function record_availability(
  p_employee uuid, p_status text, p_verification text, p_reason text, p_expected date, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp employees; v_id uuid;
begin
  perform require_staff();
  if p_status not in ('available', 'temporarily_away', 'unavailable') then
    raise exception 'Use Leave & Excuses or Suspensions to record that status';
  end if;
  if p_verification not in ('reported', 'verified') then
    raise exception 'Choose reported or verified';
  end if;
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  if v_emp.employment_status = 'suspended' then
    raise exception 'This employee is under formal suspension. Only management can lift it.';
  end if;
  if not exists (select 1 from deployments where employee_id = p_employee and status = 'active') then
    raise exception 'This employee has no current assignment';
  end if;
  if p_status <> 'available' and (p_reason is null or length(trim(p_reason)) = 0) then
    raise exception 'A reason is required when an employee is not available';
  end if;
  if p_expected is not null and p_expected < today_mw() and p_status <> 'available' then
    raise exception 'Expected return date cannot be in the past';
  end if;

  if p_status = 'available' then
    -- restoring availability closes any open leave / excuse
    update leave_records set status = 'closed', actual_return_date = coalesce(actual_return_date, today_mw())
    where employee_id = p_employee and status = 'open' and approval_status <> 'rejected';
  end if;

  v_id := _set_availability(p_employee, p_status, p_verification,
    case when p_status = 'available' then nullif(trim(p_reason), '') else trim(p_reason) end,
    case when p_status = 'available' then null else p_expected end,
    nullif(trim(p_notes), ''), 'not_required', null);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Leave, excuses, temporary unavailability, medical, absence without notice
-- ---------------------------------------------------------------------------
create or replace function create_leave_record(
  p_employee uuid, p_kind text, p_reason text, p_start date, p_expected_end date, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_emp employees; v_id uuid; v_status text; v_approval text; v_reason text; v_expected date;
begin
  perform require_staff();
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  if v_emp.employment_status = 'suspended' then
    raise exception 'This employee is under formal suspension';
  end if;
  if p_start is null then raise exception 'Start date is required'; end if;
  if p_start > today_mw() then
    raise exception 'Record leave on the day it starts (start date cannot be in the future)';
  end if;
  if p_expected_end is not null and p_expected_end < p_start then
    raise exception 'Expected end date cannot be before the start date';
  end if;
  if exists (select 1 from leave_records where employee_id = p_employee and status = 'open' and approval_status <> 'rejected') then
    raise exception 'This employee already has an open leave or absence record. Close it first.';
  end if;

  v_status := case p_kind
    when 'approved_leave' then 'on_leave'
    when 'excused_absence' then 'excused'
    when 'temporary_unavailability' then 'unavailable'
    when 'medical' then 'on_leave'
    when 'absence_without_notice' then 'unavailable'
    else null end;
  if v_status is null then raise exception 'Choose a record type'; end if;

  if p_kind in ('approved_leave', 'excused_absence', 'medical') then
    v_approval := case when is_management() then 'approved' else 'pending' end;
  else
    v_approval := 'not_required';
  end if;

  v_reason := case
    when p_kind = 'medical' then 'Medical-related (details restricted)'
    when p_kind = 'absence_without_notice' then coalesce(nullif(trim(p_reason), ''), 'Absence without notice')
    else coalesce(nullif(trim(p_reason), ''), 'Not stated') end;
  v_expected := case when p_expected_end is null then null else p_expected_end + 1 end;

  insert into leave_records (
    employee_id, kind, reason, start_date, expected_end_date, notes, status, approval_status,
    approved_by, approved_at, recorded_by)
  values (
    p_employee, p_kind, nullif(trim(p_reason), ''), p_start, p_expected_end, nullif(trim(p_notes), ''), 'open', v_approval,
    case when v_approval = 'approved' then auth.uid() end,
    case when v_approval = 'approved' then now() end, auth.uid())
  returning id into v_id;

  perform _set_availability(p_employee, v_status, 'reported', v_reason, v_expected, null, v_approval, v_id);
  return v_id;
end $$;

create or replace function approve_leave(p_leave uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_l leave_records;
begin
  perform require_management();
  select * into v_l from leave_records where id = p_leave for update;
  if not found then raise exception 'Record not found'; end if;
  if v_l.approval_status <> 'pending' then raise exception 'This record is not waiting for approval'; end if;
  if p_approve then
    update leave_records set approval_status = 'approved', approved_by = auth.uid(), approved_at = now(),
      decision_note = nullif(trim(p_note), '') where id = p_leave;
    update availability_records set approval_status = 'approved' where leave_id = p_leave;
  else
    update leave_records set approval_status = 'rejected', status = 'rejected', approved_by = auth.uid(),
      approved_at = now(), decision_note = nullif(trim(p_note), '') where id = p_leave;
    update availability_records set approval_status = 'rejected' where leave_id = p_leave;
    if exists (select 1 from availability_records where leave_id = p_leave and is_current) then
      perform _set_availability(v_l.employee_id, 'unavailable', 'reported',
        'Request not approved - follow up with employee', null, null, 'not_required', null);
    end if;
  end if;
end $$;

create or replace function close_leave(p_leave uuid, p_return_date date default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_l leave_records; v_emp employees;
begin
  perform require_staff();
  select * into v_l from leave_records where id = p_leave for update;
  if not found then raise exception 'Record not found'; end if;
  if v_l.status <> 'open' then raise exception 'This record is already closed'; end if;
  if coalesce(p_return_date, today_mw()) < v_l.start_date then
    raise exception 'Return date cannot be before the start date';
  end if;
  select * into v_emp from employees where id = v_l.employee_id;
  update leave_records set status = 'closed', actual_return_date = coalesce(p_return_date, today_mw()) where id = p_leave;
  if v_emp.employment_status = 'active' and exists (select 1 from availability_records where leave_id = p_leave and is_current) then
    if exists (select 1 from deployments where employee_id = v_l.employee_id and status = 'active') then
      perform _set_availability(v_l.employee_id, 'available', 'reported', 'Returned from ' ||
        replace(v_l.kind, '_', ' '), null, null, 'not_required', null);
    else
      update availability_records set is_current = false where employee_id = v_l.employee_id and is_current;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Formal suspension (always a separate, authorised action - never automatic)
-- ---------------------------------------------------------------------------
create or replace function _apply_suspension(p_susp uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_s suspensions;
begin
  select * into v_s from suspensions where id = p_susp;
  update employees set employment_status = 'suspended' where id = v_s.employee_id;
  perform _set_availability(v_s.employee_id, 'suspended', 'reported', v_s.reason,
    v_s.expected_end_date, null, 'approved', null);
end $$;

create or replace function request_suspension(
  p_employee uuid, p_reason text, p_start date, p_expected_end date, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp employees; v_id uuid;
begin
  perform require_staff();
  select * into v_emp from employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  if v_emp.employment_status <> 'active' then raise exception 'This employee is not currently active'; end if;
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required'; end if;
  if p_start is null then raise exception 'Start date is required'; end if;
  if p_expected_end is not null and p_expected_end < p_start then
    raise exception 'Expected end date cannot be before the start date';
  end if;
  if exists (select 1 from suspensions where employee_id = p_employee and status in ('pending', 'active')) then
    raise exception 'This employee already has a pending or active suspension';
  end if;

  insert into suspensions (employee_id, reason, start_date, expected_end_date, notes, status, requested_by,
                           decided_by, decided_at)
  values (p_employee, trim(p_reason), p_start, p_expected_end, nullif(trim(p_notes), ''),
          case when is_management() then 'active' else 'pending' end, auth.uid(),
          case when is_management() then auth.uid() end,
          case when is_management() then now() end)
  returning id into v_id;

  if is_management() then perform _apply_suspension(v_id); end if;
  return v_id;
end $$;

create or replace function decide_suspension(p_susp uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_s suspensions;
begin
  perform require_management();
  select * into v_s from suspensions where id = p_susp for update;
  if not found then raise exception 'Suspension not found'; end if;
  if v_s.status <> 'pending' then raise exception 'This request is not waiting for a decision'; end if;
  update suspensions set status = case when p_approve then 'active' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '')
  where id = p_susp;
  if p_approve then perform _apply_suspension(p_susp); end if;
end $$;

create or replace function lift_suspension(p_susp uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_s suspensions;
begin
  perform require_management();
  select * into v_s from suspensions where id = p_susp for update;
  if not found then raise exception 'Suspension not found'; end if;
  if v_s.status <> 'active' then raise exception 'This suspension is not active'; end if;
  update suspensions set status = 'lifted', actual_end_date = today_mw(), lifted_by = auth.uid(),
    lifted_at = now(), decision_note = coalesce(nullif(trim(p_note), ''), decision_note)
  where id = p_susp;
  update employees set employment_status = 'active' where id = v_s.employee_id;
  if exists (select 1 from deployments where employee_id = v_s.employee_id and status = 'active') then
    perform _set_availability(v_s.employee_id, 'available', 'reported', 'Suspension lifted', null, null, 'not_required', null);
  else
    update availability_records set is_current = false where employee_id = v_s.employee_id and is_current;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications (idempotent - safe to call every time the app opens)
-- ---------------------------------------------------------------------------
create or replace function generate_notifications() returns integer
language plpgsql security definer set search_path = public as $$
declare v_total integer := 0; v_cnt integer;
begin
  perform require_staff();

  -- assignments ending within 3 days
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'assignment_ending', 'Assignment ending soon',
         cand.full_name || ' (' || e.employee_no || ') ends at ' || cc.name || ' on ' || to_char(d.end_date, 'DD Mon YYYY'),
         '/people/employees/' || e.id, 'assign_end:' || d.id || ':' || d.end_date
  from profiles p, deployments d
    join employees e on e.id = d.employee_id
    join candidates cand on cand.id = e.candidate_id
    join client_companies cc on cc.id = d.company_id
  where p.is_active and d.status = 'active' and d.end_date between today_mw() and today_mw() + 3
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  -- assignments past their end date (deployment needs review)
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'deployment_review', 'Deployment needs review',
         cand.full_name || ' (' || e.employee_no || ') at ' || cc.name || ' passed the planned end date of ' || to_char(d.end_date, 'DD Mon YYYY'),
         '/people/employees/' || e.id, 'review:' || d.id || ':' || d.end_date
  from profiles p, deployments d
    join employees e on e.id = d.employee_id
    join candidates cand on cand.id = e.candidate_id
    join client_companies cc on cc.id = d.company_id
  where p.is_active and d.status = 'active' and d.end_date < today_mw()
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  -- expected return in the next 2 days
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'return_due', 'Employee expected back soon',
         cand.full_name || ' (' || e.employee_no || ') is expected back on ' || to_char(a.expected_return, 'DD Mon YYYY'),
         '/people/employees/' || e.id, 'ret_due:' || a.id
  from profiles p, availability_records a
    join employees e on e.id = a.employee_id
    join candidates cand on cand.id = e.candidate_id
  where p.is_active and a.is_current and a.expected_return between today_mw() and today_mw() + 2
    and a.status not in ('available', 'assignment_ended', 'transferred', 'suspended')
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  -- expected return has passed
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'return_overdue', 'Expected return date has passed',
         cand.full_name || ' (' || e.employee_no || ') was expected back on ' || to_char(a.expected_return, 'DD Mon YYYY'),
         '/people/employees/' || e.id, 'ret_over:' || a.id
  from profiles p, availability_records a
    join employees e on e.id = a.employee_id
    join candidates cand on cand.id = e.candidate_id
  where p.is_active and a.is_current and a.expected_return < today_mw()
    and a.status not in ('available', 'assignment_ended', 'transferred', 'suspended')
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  -- candidate follow-up calls due
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'follow_up', 'Candidate follow-up due',
         cand.full_name || ' needs a follow-up call (due ' || to_char(cand.next_follow_up, 'DD Mon YYYY') || ')',
         '/people/candidates/' || cand.id, 'fu:' || cand.id || ':' || cand.next_follow_up
  from profiles p, candidates cand
  where p.is_active and cand.next_follow_up is not null and cand.next_follow_up <= today_mw()
    and cand.status not in ('converted', 'not_selected')
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  -- approvals waiting (management only)
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'approval', 'Approval required',
         cand.full_name || ' (' || e.employee_no || '): ' || replace(l.kind, '_', ' ') || ' needs approval',
         '/reports/approvals', 'approval:leave:' || l.id
  from profiles p, leave_records l
    join employees e on e.id = l.employee_id
    join candidates cand on cand.id = e.candidate_id
  where p.is_active and p.role = 'management' and l.approval_status = 'pending' and l.status = 'open'
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'approval', 'Approval required',
         cand.full_name || ' (' || e.employee_no || '): suspension request needs a decision',
         '/reports/approvals', 'approval:susp:' || s.id
  from profiles p, suspensions s
    join employees e on e.id = s.employee_id
    join candidates cand on cand.id = e.candidate_id
  where p.is_active and p.role = 'management' and s.status = 'pending'
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_cnt = row_count; v_total := v_total + v_cnt;

  return v_total;
end $$;

-- ---------------------------------------------------------------------------
-- Statistics (security invoker: results follow the user's access rights)
-- ---------------------------------------------------------------------------
create or replace function dashboard_stats() returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'candidates', (select count(*) from candidates),
    'interviewed', (select count(distinct candidate_id) from interviews where outcome <> 'absent'),
    'employees', (select count(*) from employees),
    'deployed', (select count(*) from deployments where status = 'active'),
    'companies', (select count(*) from client_companies where is_active),
    'available', (select count(*) from employee_overview where deployment_id is not null and availability_status = 'available'),
    'unavailable', (select count(*) from employee_overview where availability_status in ('temporarily_away', 'unavailable', 'excused')),
    'on_leave', (select count(*) from employee_overview where availability_status = 'on_leave'),
    'suspended', (select count(*) from employee_overview where availability_status = 'suspended' or employment_status = 'suspended'),
    'ending_soon', (select count(*) from employee_overview where ending_soon),
    'follow_ups_due', (select count(*) from candidates where next_follow_up is not null and next_follow_up <= today_mw() and status not in ('converted', 'not_selected')),
    'overdue_returns', (select count(*) from employee_overview where return_overdue),
    'awaiting_deployment', (select count(*) from employee_overview where awaiting_reassignment),
    'by_status', (select coalesce(jsonb_object_agg(status, cnt), '{}'::jsonb) from (select status, count(*) cnt from candidates group by status) s),
    'by_company', (select coalesce(jsonb_agg(jsonb_build_object('name', company_name, 'count', cnt) order by cnt desc), '[]'::jsonb)
                   from (select company_name, count(*) cnt from employee_overview where company_id is not null group by company_name) s),
    'by_availability', (select coalesce(jsonb_object_agg(availability_status, cnt), '{}'::jsonb)
                        from (select availability_status, count(*) cnt from employee_overview group by availability_status) s)
  )
$$;

create or replace function company_stats(p_company uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'total', count(*),
    'available', count(*) filter (where availability_status = 'available'),
    'verified', count(*) filter (where availability_status = 'available' and verification = 'verified'),
    'unavailable', count(*) filter (where availability_status in ('temporarily_away', 'unavailable')),
    'excused', count(*) filter (where availability_status = 'excused'),
    'on_leave', count(*) filter (where availability_status = 'on_leave'),
    'suspended', count(*) filter (where availability_status = 'suspended'),
    'temporary', count(*) filter (where assignment_type = 'temporary'),
    'ending_soon', count(*) filter (where ending_soon),
    'overdue', count(*) filter (where return_overdue),
    'awaiting_reassignment', (
      select count(*) from employee_overview eo
      where eo.deployment_id is null and eo.employment_status <> 'ended'
        and (select d.company_id from deployments d where d.employee_id = eo.id and d.status = 'ended'
             order by d.ended_on desc, d.created_at desc limit 1) = p_company),
    'by_department', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(department_name, 'No department'), 'count', cnt) order by cnt desc), '[]'::jsonb)
      from (select department_name, count(*) cnt from employee_overview where company_id = p_company group by department_name) s)
  )
  from employee_overview where company_id = p_company
$$;

create or replace function company_summary()
returns table (company_id uuid, total bigint, available bigint, away bigint)
language sql stable as $$
  select company_id, count(*),
         count(*) filter (where availability_status = 'available'),
         count(*) filter (where availability_status <> 'available')
  from employee_overview where company_id is not null group by company_id
$$;

-- ============================================================================
-- SLS Workforce Management System - 03 SECURITY
-- Row level security, privileges and the private document bucket.
-- Only active SLS users (management / HR) can read or write anything.
-- ============================================================================

-- Nothing is visible to anonymous (logged-out) visitors
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Turn on row level security everywhere + staff read access
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'candidates', 'applications', 'interviews', 'qualifications', 'candidate_status_history',
    'employees', 'client_companies', 'departments', 'workplaces', 'deployments', 'transfers',
    'leave_records', 'suspensions', 'availability_records', 'documents', 'call_logs', 'notifications', 'audit_logs']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Read access (active SLS staff)
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'candidates', 'applications', 'interviews', 'qualifications', 'candidate_status_history',
    'employees', 'client_companies', 'departments', 'workplaces', 'deployments', 'transfers',
    'suspensions', 'availability_records', 'call_logs']
  loop
    execute format('create policy "staff read" on %I for select to authenticated using (is_staff())', t);
  end loop;
end $$;

-- Candidate data: staff can register and edit; only management can delete
create policy "staff insert" on candidates for insert to authenticated with check (is_staff());
create policy "staff update" on candidates for update to authenticated using (is_staff()) with check (is_staff());
create policy "management delete" on candidates for delete to authenticated using (is_management());

create policy "staff insert" on applications for insert to authenticated with check (is_staff());
create policy "staff update" on applications for update to authenticated using (is_staff()) with check (is_staff());
create policy "management delete" on applications for delete to authenticated using (is_management());

create policy "staff insert" on interviews for insert to authenticated with check (is_staff());
create policy "staff update" on interviews for update to authenticated using (is_staff()) with check (is_staff());
create policy "management delete" on interviews for delete to authenticated using (is_management());

create policy "staff insert" on qualifications for insert to authenticated with check (is_staff());
create policy "staff update" on qualifications for update to authenticated using (is_staff()) with check (is_staff());
create policy "staff delete" on qualifications for delete to authenticated using (is_staff());

-- Client companies: management registers and edits them; HR can read
create policy "management insert" on client_companies for insert to authenticated with check (is_management());
create policy "management update" on client_companies for update to authenticated using (is_management()) with check (is_management());
create policy "management insert" on departments for insert to authenticated with check (is_management());
create policy "management update" on departments for update to authenticated using (is_management()) with check (is_management());
create policy "management insert" on workplaces for insert to authenticated with check (is_management());
create policy "management update" on workplaces for update to authenticated using (is_management()) with check (is_management());

-- Call history: HR records their own calls; history cannot be edited or deleted
create policy "staff insert own" on call_logs for insert to authenticated
  with check (is_staff() and officer_id = auth.uid());

-- Leave records: medical records are only visible to management and the officer who recorded them
create policy "staff read leave" on leave_records for select to authenticated
  using (is_staff() and (kind <> 'medical' or is_management() or recorded_by = auth.uid()));

-- Documents: visibility follows the record they are attached to
create policy "staff read documents" on documents for select to authenticated
  using (is_staff() and (leave_id is null or exists (select 1 from leave_records l where l.id = documents.leave_id)));
create policy "staff insert documents" on documents for insert to authenticated
  with check (is_staff() and uploaded_by = auth.uid());
create policy "owner or management delete documents" on documents for delete to authenticated
  using (is_staff() and (uploaded_by = auth.uid() or is_management()));

-- Notifications: each user only sees and updates their own
create policy "own notifications read" on notifications for select to authenticated using (user_id = auth.uid());
create policy "own notifications update" on notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Audit log: management can read; nobody can change it (written only by triggers)
create policy "management read audit" on audit_logs for select to authenticated using (is_management());

-- employees, deployments, transfers, suspensions, availability_records and
-- leave_records have NO insert/update/delete policies: they change only through
-- the functions in 02_functions.sql, which enforce the business and approval rules.

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- The server-side admin key (service_role) needs table access for user creation scripts.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Logged-in users need table privileges; row level security above decides what they can actually see or change.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;



-- Internal helpers (names start with "_") and trigger functions are not callable by users
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like E'\\_%' or p.proname like 'trg\_%' or p.proname in ('log_audit', 'handle_new_user'))
  loop
    execute format('revoke execute on function %s from authenticated', f.sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Private storage bucket for CVs and employee documents
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

create policy "sls staff read documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_staff());
create policy "sls staff upload documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_staff());
create policy "sls staff delete documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_staff());

-- ===== 05 queries =====
-- ============================================================================
-- SLS Workforce Management System - 05 QUERIES AND FOLLOW-UP
-- Lets staff log a query raised by a candidate or employee and follow it up
-- until it is resolved. Safe to run once on an existing database.
-- ============================================================================

create sequence if not exists query_seq start 1;

create table if not exists queries (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default '',
  candidate_id uuid not null references candidates(id) on delete restrict,
  employee_id uuid references employees(id) on delete set null,
  category text not null default 'General',
  subject text not null check (length(trim(subject)) > 1),
  description text,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting', 'resolved', 'closed')),
  assigned_to uuid references profiles(id) on delete set null,
  raised_on date not null default today_mw(),
  next_follow_up date,
  resolved_at timestamptz,
  resolution text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists queries_candidate_idx on queries (candidate_id);
create index if not exists queries_status_idx on queries (status);
create index if not exists queries_follow_up_idx on queries (next_follow_up) where status in ('open', 'in_progress', 'waiting');

create table if not exists query_updates (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references queries(id) on delete cascade,
  kind text not null default 'note' check (kind in ('opened', 'note', 'follow_up', 'status_change', 'resolved', 'reopened')),
  note text,
  status_after text,
  contact_outcome text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists query_updates_query_idx on query_updates (query_id, created_at);

create or replace function trg_query_ref() returns trigger language plpgsql as $$
begin
  if new.reference = '' then new.reference := 'QRY-' || lpad(nextval('query_seq')::text, 5, '0'); end if;
  return new;
end $$;
drop trigger if exists query_ref on queries;
create trigger query_ref before insert on queries for each row execute function trg_query_ref();

drop trigger if exists touch_queries on queries;
create trigger touch_queries before update on queries for each row execute function trg_touch_updated_at();

drop trigger if exists audit_queries on queries;
create trigger audit_queries after insert or update or delete on queries for each row execute function log_audit();
drop trigger if exists audit_query_updates on query_updates;
create trigger audit_query_updates after insert or update or delete on query_updates for each row execute function log_audit();

-- Row level security: staff read; all changes go through the functions below
alter table queries enable row level security;
alter table query_updates enable row level security;
drop policy if exists "staff read" on queries;
drop policy if exists "staff read" on query_updates;
create policy "staff read" on queries for select to authenticated using (is_staff());
create policy "staff read" on query_updates for select to authenticated using (is_staff());

-- Open a new query
create or replace function create_query(
  p_candidate uuid, p_category text, p_subject text, p_description text,
  p_priority text, p_next_follow_up date, p_assigned_to uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid;
begin
  perform require_staff();
  if not exists (select 1 from candidates where id = p_candidate) then raise exception 'Person not found'; end if;
  if nullif(trim(p_subject), '') is null then raise exception 'Enter what the query is about'; end if;
  select id into v_emp from employees where candidate_id = p_candidate;
  insert into queries (candidate_id, employee_id, category, subject, description, priority, next_follow_up, assigned_to, created_by)
  values (p_candidate, v_emp, coalesce(nullif(trim(p_category), ''), 'General'), trim(p_subject), nullif(trim(p_description), ''),
          coalesce(nullif(p_priority, ''), 'normal'), p_next_follow_up, coalesce(p_assigned_to, auth.uid()), auth.uid())
  returning id into v_id;
  insert into query_updates (query_id, kind, note, status_after, created_by)
  values (v_id, 'opened', nullif(trim(p_description), ''), 'open', auth.uid());
  return v_id;
end $$;

-- Record a follow-up, note, status change or resolution. A query can only be
-- resolved or closed with a written resolution, and a follow-up date is needed
-- while it stays open.
create or replace function update_query(
  p_query uuid, p_note text, p_status text, p_next_follow_up date, p_contact_outcome text default null
) returns void language plpgsql security definer set search_path = public as $$
declare q queries%rowtype; v_kind text; v_status text;
begin
  perform require_staff();
  select * into q from queries where id = p_query for update;
  if not found then raise exception 'Query not found'; end if;
  v_status := coalesce(nullif(p_status, ''), q.status);
  if v_status not in ('open', 'in_progress', 'waiting', 'resolved', 'closed') then raise exception 'Unknown status'; end if;

  if v_status in ('resolved', 'closed') then
    if nullif(trim(p_note), '') is null then raise exception 'Write how the query was resolved'; end if;
    v_kind := 'resolved';
  elsif q.status in ('resolved', 'closed') then
    if nullif(trim(p_note), '') is null then raise exception 'Say why the query is being reopened'; end if;
    v_kind := 'reopened';
  elsif v_status <> q.status then
    v_kind := 'status_change';
  elsif p_contact_outcome is not null and p_contact_outcome <> '' then
    v_kind := 'follow_up';
  else
    if nullif(trim(p_note), '') is null and p_next_follow_up is not distinct from q.next_follow_up then
      raise exception 'Add a note or change the follow-up date';
    end if;
    v_kind := 'note';
  end if;

  if v_status in ('open', 'in_progress', 'waiting') and coalesce(p_next_follow_up, q.next_follow_up) is null then
    raise exception 'Set the next follow-up date so this query is not forgotten';
  end if;

  update queries set
    status = v_status,
    next_follow_up = case when v_status in ('resolved', 'closed') then null else coalesce(p_next_follow_up, next_follow_up) end,
    resolved_at = case when v_status in ('resolved', 'closed') then now() else null end,
    resolution = case when v_status in ('resolved', 'closed') then trim(p_note) when v_kind = 'reopened' then null else resolution end
  where id = p_query;

  insert into query_updates (query_id, kind, note, status_after, contact_outcome, created_by)
  values (p_query, v_kind, nullif(trim(p_note), ''), v_status, nullif(p_contact_outcome, ''), auth.uid());
end $$;

create or replace function assign_query(p_query uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update queries set assigned_to = p_user where id = p_query;
end $$;

-- Numbers for the dashboard
create or replace function query_stats() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'open', count(*) filter (where status in ('open', 'in_progress', 'waiting')),
    'due', count(*) filter (where status in ('open', 'in_progress', 'waiting') and next_follow_up <= today_mw()),
    'urgent', count(*) filter (where status in ('open', 'in_progress', 'waiting') and priority in ('high', 'urgent')))
  from queries
$$;

-- Privileges (same pattern as the rest of the system)
revoke all on queries, query_updates from anon;
grant select on queries, query_updates to authenticated;
grant all on queries, query_updates to service_role;
grant usage, select on sequence query_seq to authenticated, service_role;
revoke execute on function create_query(uuid, text, text, text, text, date, uuid) from public, anon;
revoke execute on function update_query(uuid, text, text, date, text) from public, anon;
revoke execute on function assign_query(uuid, uuid) from public, anon;
revoke execute on function query_stats() from public, anon;
grant execute on function create_query(uuid, text, text, text, text, date, uuid) to authenticated, service_role;
grant execute on function update_query(uuid, text, text, date, text) to authenticated, service_role;
grant execute on function assign_query(uuid, uuid) to authenticated, service_role;
grant execute on function query_stats() to authenticated, service_role;

-- ===== 06 improvements =====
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

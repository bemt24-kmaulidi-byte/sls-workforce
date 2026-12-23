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

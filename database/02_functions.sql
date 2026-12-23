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

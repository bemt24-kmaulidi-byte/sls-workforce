-- ============================================================================
-- SLS Workforce Management System - 04 SAMPLE DATA  (OPTIONAL - FICTIONAL)
-- All names, phone numbers and companies below are invented for demonstration.
-- They are NOT SLS candidates, employees or clients.
-- Run 99_remove_sample_data.sql before going live to delete every sample record.
-- ============================================================================

do $$
declare
  v_names text[] := array[
    'Chikondi Banda', 'Tamanda Phiri', 'Yamikani Mwale', 'Chisomo Kumwenda', 'Thoko Gondwe', 'Madalitso Chirwa',
    'Limbani Nyirenda', 'Mphatso Kamanga', 'Dalitso Mhango', 'Fatsani Msiska', 'Ulemu Tembo', 'Wezi Mkandawire',
    'Kondwani Jere', 'Lusungu Chima', 'Precious Moyo', 'Gift Salima', 'Blessings Zimba', 'Memory Kachingwe',
    'Patrick Mtambo', 'Mercy Chavula', 'Daniel Katunga', 'Esther Manda', 'Joseph Mussa', 'Naomi Lungu'];
  v_districts text[] := array[
    'Blantyre', 'Blantyre', 'Zomba', 'Lilongwe', 'Blantyre', 'Chiradzulu', 'Thyolo', 'Mulanje', 'Blantyre', 'Machinga',
    'Lilongwe', 'Mzimba', 'Blantyre', 'Zomba', 'Blantyre', 'Lilongwe', 'Blantyre', 'Ntcheu', 'Mangochi', 'Blantyre',
    'Thyolo', 'Lilongwe', 'Blantyre', 'Zomba'];
  v_towns text[] := array[
    'Limbe', 'Ndirande', 'Zomba', 'Area 25', 'Chilomoni', 'Chiradzulu', 'Thyolo', 'Mulanje', 'Bangwe', 'Liwonde',
    'Area 49', 'Mzuzu', 'Chirimba', 'Matawale', 'Mandala', 'Area 18', 'Soche', 'Ntcheu', 'Mangochi', 'Namiwawa',
    'Thyolo', 'Kawale', 'Nyambadwe', 'Zomba'];
  v_positions text[] := array[
    'Machine Operator', 'Packer', 'Quality Checker', 'Sales Assistant', 'Store Clerk', 'Security Guard',
    'General Labourer', 'General Labourer', 'Plant Operator', 'Loader', 'Truck Driver', 'Warehouse Assistant',
    'Cleaner', 'Machine Operator', 'Forklift Operator', 'Cashier', 'Security Guard', 'Packer', 'Truck Driver',
    'Cleaner', 'Sales Assistant', 'General Labourer', 'Store Clerk', 'Welder'];
  v_cats text[] := array[
    'Factory & Production', 'Factory & Production', 'Factory & Production', 'Retail & Sales', 'Warehouse & Loading',
    'Security', 'Construction', 'Construction', 'Construction', 'Warehouse & Loading', 'Driving & Transport',
    'Warehouse & Loading', 'Cleaning', 'Factory & Production', 'Warehouse & Loading', 'Retail & Sales', 'Security',
    'Factory & Production', 'Driving & Transport', 'Cleaning', 'Retail & Sales', 'Construction',
    'Warehouse & Loading', 'Construction'];
  v_status text[] := array[
    'converted', 'converted', 'converted', 'converted', 'converted', 'converted', 'converted', 'converted',
    'converted', 'converted', 'converted', 'converted', 'converted', 'converted', 'selected', 'selected',
    'shortlisted', 'interviewed', 'reserve', 'pending_decision', 'not_selected', 'new_applicant',
    'interviewed', 'shortlisted'];
  v_outcome text[] := array[
    'successful', 'successful', 'successful', 'successful', 'successful', 'successful', 'successful', 'successful',
    'successful', 'successful', 'successful', 'successful', 'successful', 'successful', 'successful', 'successful',
    'successful', 'pending', 'successful', 'pending', 'unsuccessful', null, 'pending', 'successful'];
  v_cids uuid[] := '{}';
  v_cid uuid; v_aid uuid; v_eid uuid; v_did uuid; v_comp uuid; v_dep uuid; v_wp uuid; v_lid uuid; v_old_did uuid;
  v_comp_a uuid; v_wp_a uuid; v_dep_a uuid;
  i int; r record;
begin
  if exists (select 1 from candidates where is_sample) then
    raise notice 'Sample data is already loaded - nothing to do.';
    return;
  end if;

  -- ------------------------------------------------------------------ companies
  insert into client_companies (name, registration_no, address, district, town, contact_person, contact_phone, email, notes, is_sample) values
    ('Sample Agro Processing Ltd', 'SAMPLE-001', 'Plot 12, Industrial Area', 'Blantyre', 'Limbe', 'Ms. Sample Contact', '0888 000 101', 'hr@agro.example.test', 'SAMPLE DATA - fictional client', true),
    ('Sample Retail Group', 'SAMPLE-002', 'City Centre Mall', 'Blantyre', 'Blantyre CBD', 'Mr. Sample Manager', '0888 000 102', 'people@retail.example.test', 'SAMPLE DATA - fictional client', true),
    ('Sample Construction Co.', 'SAMPLE-003', 'Plot 40, Area 47', 'Lilongwe', 'Lilongwe', 'Eng. Sample Foreman', '0888 000 103', 'site@build.example.test', 'SAMPLE DATA - fictional client', true),
    ('Sample Logistics & Freight', 'SAMPLE-004', 'Chirimba Depot Road', 'Blantyre', 'Chirimba', 'Mr. Sample Dispatcher', '0888 000 104', 'ops@freight.example.test', 'SAMPLE DATA - fictional client', true);

  insert into departments (company_id, name)
  select c.id, d.name from client_companies c
  join (values
    ('Sample Agro Processing Ltd', 'Production'), ('Sample Agro Processing Ltd', 'Packaging'), ('Sample Agro Processing Ltd', 'Quality Control'),
    ('Sample Retail Group', 'Shop Floor'), ('Sample Retail Group', 'Stores'), ('Sample Retail Group', 'Security'),
    ('Sample Construction Co.', 'Site Labour'), ('Sample Construction Co.', 'Plant & Equipment'),
    ('Sample Logistics & Freight', 'Loading'), ('Sample Logistics & Freight', 'Drivers'), ('Sample Logistics & Freight', 'Warehouse')
  ) d (cname, name) on d.cname = c.name;

  insert into workplaces (company_id, name, address, district)
  select c.id, w.name, w.address, w.district from client_companies c
  join (values
    ('Sample Agro Processing Ltd', 'Main Factory - Limbe', 'Plot 12, Industrial Area', 'Blantyre'),
    ('Sample Agro Processing Ltd', 'Warehouse - Makata', 'Makata Industrial Area', 'Blantyre'),
    ('Sample Retail Group', 'Head Office Store - Blantyre', 'City Centre Mall', 'Blantyre'),
    ('Sample Retail Group', 'Branch - Lilongwe', 'Area 3 Shopping Centre', 'Lilongwe'),
    ('Sample Construction Co.', 'Site A - Lilongwe', 'Area 47', 'Lilongwe'),
    ('Sample Construction Co.', 'Site B - Zomba', 'Zomba Highway', 'Zomba'),
    ('Sample Logistics & Freight', 'Depot - Chirimba', 'Chirimba Depot Road', 'Blantyre')
  ) w (cname, name, address, district) on w.cname = c.name;

  -- ------------------------------------------------------------------ candidates
  for i in 1..24 loop
    insert into candidates (full_name, gender, date_of_birth, phone, alt_phone, email, district, town, address, status, is_sample)
    values (
      v_names[i],
      case when i % 2 = 0 then 'Female' else 'Male' end,
      date '1989-03-15' + (i * 231),
      '0999 100 ' || lpad(i::text, 3, '0'),
      case when i % 5 = 0 then '0888 200 ' || lpad(i::text, 3, '0') end,
      'candidate' || i || '@example.test',
      v_districts[i], v_towns[i], 'House ' || (100 + i) || ', ' || v_towns[i], v_status[i], true)
    returning id into v_cid;
    v_cids := v_cids || v_cid;

    insert into applications (candidate_id, position, job_category, applied_on, hr_comments)
    values (v_cid, v_positions[i], v_cats[i], today_mw() - (240 - i * 8), 'Sample application')
    returning id into v_aid;

    if v_outcome[i] is not null then
      insert into interviews (application_id, candidate_id, interview_date, outcome, interviewer, comments)
      values (v_aid, v_cid, today_mw() - (230 - i * 8), v_outcome[i], 'Sample Panel', 'Sample interview record');
    end if;

    insert into qualifications (candidate_id, kind, title, institution, period)
    values (v_cid, 'academic', case when i % 3 = 0 then 'JCE' else 'MSCE' end, 'Sample Secondary School', '2012 - 2016');
    if v_positions[i] in ('Truck Driver', 'Forklift Operator', 'Welder', 'Security Guard', 'Plant Operator') then
      insert into qualifications (candidate_id, kind, title, institution, period)
      values (v_cid, 'professional',
        case v_positions[i] when 'Truck Driver' then 'Driving Licence (Class C)' when 'Forklift Operator' then 'Forklift Operator Certificate'
          when 'Welder' then 'Welding Certificate' when 'Security Guard' then 'Security Guard Training' else 'Plant Operation Certificate' end,
        'Sample Technical College', '2017');
    end if;
    if i % 2 = 1 then
      insert into qualifications (candidate_id, kind, title, institution, period)
      values (v_cid, 'experience', v_positions[i], 'Sample Previous Employer Ltd', '2019 - 2022');
    end if;
  end loop;

  -- a second application for the same person (no duplicate person record)
  insert into applications (candidate_id, position, job_category, applied_on, hr_comments)
  values (v_cids[18], 'Warehouse Assistant', 'Warehouse & Loading', today_mw() - 30, 'Second application, same person');

  -- ------------------------------------------------------------------ employees & deployments
  create temp table _emp_def (
    n int, cname text, dept text, wp text, pos text, atype text, start_off int, end_off int,
    avail text, verif text, reason text, exp_off int) on commit drop;
  insert into _emp_def values
    (1,  'Sample Agro Processing Ltd', 'Production', 'Main Factory - Limbe', 'Machine Operator', 'permanent', -200, null, 'available', 'verified', null, null),
    (2,  'Sample Agro Processing Ltd', 'Packaging', 'Main Factory - Limbe', 'Packer', 'permanent', -150, null, 'available', 'reported', null, null),
    (3,  'Sample Agro Processing Ltd', 'Quality Control', 'Main Factory - Limbe', 'Quality Checker', 'temporary', -20, 2, 'available', 'reported', null, null),
    (4,  'Sample Retail Group', 'Shop Floor', 'Head Office Store - Blantyre', 'Sales Assistant', 'permanent', -120, null, 'available', 'verified', null, null),
    (5,  'Sample Retail Group', 'Stores', 'Head Office Store - Blantyre', 'Store Clerk', 'permanent', -90, null, 'available', 'reported', null, null),
    (6,  'Sample Retail Group', 'Security', 'Branch - Lilongwe', 'Security Guard', 'permanent', -80, null, 'temporarily_away', 'reported', 'Transport problem', -1),
    (7,  'Sample Construction Co.', 'Site Labour', 'Site A - Lilongwe', 'General Labourer', 'temporary', -30, 14, 'on_leave', 'reported', 'Approved leave', 4),
    (8,  'Sample Construction Co.', 'Site Labour', 'Site A - Lilongwe', 'General Labourer', 'scheduled', -10, null, 'available', 'reported', null, null),
    (9,  'Sample Construction Co.', 'Plant & Equipment', 'Site B - Zomba', 'Plant Operator', 'permanent', -60, null, 'excused', 'reported', 'Family matter', 2),
    (10, 'Sample Logistics & Freight', 'Loading', 'Depot - Chirimba', 'Loader', 'permanent', -100, null, 'suspended', 'reported', 'Safety rule breach (sample)', 10),
    (11, 'Sample Logistics & Freight', 'Drivers', 'Depot - Chirimba', 'Truck Driver', 'permanent', -70, null, 'unavailable', 'reported', 'Absence without notice', null),
    (12, 'Sample Logistics & Freight', 'Warehouse', 'Depot - Chirimba', 'Warehouse Assistant', 'permanent', -40, null, 'available', 'verified', null, null),
    (13, null, null, null, null, null, -5, null, null, null, null, null),
    (14, 'Sample Logistics & Freight', 'Warehouse', 'Depot - Chirimba', 'Machine Operator', 'permanent', -15, null, 'available', 'reported', null, null);

  for r in select * from _emp_def order by n loop
    insert into employees (candidate_id, start_date)
    values (v_cids[r.n], today_mw() + least(r.start_off, -5) - 3)
    returning id into v_eid;
    insert into candidate_status_history (candidate_id, status, note, changed_at)
    values (v_cids[r.n], 'converted', 'Registered as employee (sample)', now() - interval '1 day' * (-least(r.start_off, -5)));

    if r.cname is not null then
      select id into v_comp from client_companies where name = r.cname;
      select id into v_dep from departments where company_id = v_comp and name = r.dept;
      select id into v_wp from workplaces where company_id = v_comp and name = r.wp;

      insert into deployments (
        employee_id, company_id, department_id, workplace_id, job_position, supervisor_name, supervisor_phone,
        assignment_type, start_date, end_date, report_at, working_schedule, instructions)
      values (
        v_eid, v_comp, v_dep, v_wp, r.pos, 'Sample Supervisor', '0888 000 ' || lpad((100 + r.n)::text, 3, '0'),
        r.atype, today_mw() + r.start_off, case when r.end_off is not null then today_mw() + r.end_off end,
        case when r.atype = 'scheduled' then ((today_mw() + r.start_off)::timestamp + interval '7 hours 30 minutes') at time zone 'Africa/Blantyre' end,
        'Mon-Fri 07:30-16:30', 'Report to the supervisor at the main gate.')
      returning id into v_did;

      if r.avail <> 'available' then
        insert into availability_records (employee_id, deployment_id, company_id, workplace_id, status, verification, reason, recorded_at, is_current)
        values (v_eid, v_did, v_comp, v_wp, 'available', 'reported', 'Newly assigned', now() - interval '20 days', false);
      end if;
      insert into availability_records (
        employee_id, deployment_id, company_id, workplace_id, status, verification, reason, expected_return,
        approval_status, recorded_at, is_current)
      values (
        v_eid, v_did, v_comp, v_wp, r.avail, r.verif, coalesce(r.reason, case when r.avail = 'available' then 'Newly assigned' end),
        case when r.exp_off is not null then today_mw() + r.exp_off end,
        case when r.avail in ('on_leave', 'excused') then 'approved' else 'not_required' end,
        now() - interval '1 day' * greatest(0, least(-r.start_off, 3)), true)
      returning id into v_lid;

      -- supporting leave / suspension records
      if r.n = 7 then
        insert into leave_records (employee_id, kind, reason, start_date, expected_end_date, status, approval_status, approved_at, decision_note)
        values (v_eid, 'approved_leave', 'Annual leave', today_mw() - 2, today_mw() + 3, 'open', 'approved', now() - interval '3 days', 'Approved (sample)')
        returning id into v_lid;
        update availability_records set leave_id = v_lid where employee_id = v_eid and is_current;
      elsif r.n = 9 then
        insert into leave_records (employee_id, kind, reason, start_date, expected_end_date, status, approval_status)
        values (v_eid, 'excused_absence', 'Family matter', today_mw() - 1, today_mw() + 1, 'open', 'pending')
        returning id into v_lid;
        update availability_records set leave_id = v_lid, approval_status = 'pending' where employee_id = v_eid and is_current;
      elsif r.n = 10 then
        insert into suspensions (employee_id, reason, start_date, expected_end_date, status, decided_at, decision_note)
        values (v_eid, 'Safety rule breach (sample)', today_mw() - 5, today_mw() + 10, 'active', now() - interval '5 days', 'Approved (sample)');
        update employees set employment_status = 'suspended' where id = v_eid;
      elsif r.n = 11 then
        insert into leave_records (employee_id, kind, reason, start_date, status, approval_status)
        values (v_eid, 'absence_without_notice', 'Absence without notice', today_mw() - 1, 'open', 'not_required')
        returning id into v_lid;
        update availability_records set leave_id = v_lid where employee_id = v_eid and is_current;
      elsif r.n = 12 then
        insert into suspensions (employee_id, reason, start_date, status)
        values (v_eid, 'Repeated lateness (sample request)', today_mw(), 'pending');
      end if;
    end if;
  end loop;

  -- Employee 14: previously deployed at another client, then transferred (movement history)
  select e.id into v_eid from employees e where e.candidate_id = v_cids[14];
  select id into v_did from deployments where employee_id = v_eid and status = 'active';
  select id into v_comp_a from client_companies where name = 'Sample Agro Processing Ltd';
  select id into v_dep_a from departments where company_id = v_comp_a and name = 'Production';
  select id into v_wp_a from workplaces where company_id = v_comp_a and name = 'Main Factory - Limbe';
  insert into deployments (
    employee_id, company_id, department_id, workplace_id, job_position, supervisor_name, assignment_type,
    start_date, status, ended_on, end_reason, working_schedule)
  values (v_eid, v_comp_a, v_dep_a, v_wp_a, 'Machine Operator', 'Sample Supervisor', 'permanent',
          today_mw() - 120, 'ended', today_mw() - 15, 'Transferred: Client request', 'Mon-Fri 07:30-16:30')
  returning id into v_old_did;
  insert into transfers (employee_id, from_deployment_id, to_deployment_id, effective_date, reason, notes)
  values (v_eid, v_old_did, v_did, today_mw() - 15, 'Client request', 'Moved to the logistics client (sample)');
  insert into availability_records (employee_id, deployment_id, company_id, workplace_id, status, reason, recorded_at, is_current)
  values (v_eid, v_old_did, v_comp_a, v_wp_a, 'available', 'Newly assigned', now() - interval '120 days', false),
         (v_eid, v_old_did, v_comp_a, v_wp_a, 'transferred', 'Transferred', now() - interval '15 days', false);

  -- ------------------------------------------------------------------ call history & follow-ups
  insert into call_logs (candidate_id, phone_called, called_at, outcome, notes, next_follow_up) values
    (v_cids[15], '0999 100 015', now() - interval '3 days', 'answered', 'Confirmed available to start.', null),
    (v_cids[16], '0999 100 016', now() - interval '2 days', 'answered', 'Will bring original certificates.', null),
    (v_cids[17], '0999 100 017', now() - interval '2 days', 'not_answered', 'Phone rang, no answer.', today_mw()),
    (v_cids[18], '0999 100 018', now() - interval '4 days', 'callback_requested', 'Asked us to call back after 15:00.', today_mw() - 1),
    (v_cids[20], '0999 100 020', now() - interval '1 day', 'not_answered', 'Try again tomorrow.', today_mw() + 1),
    (v_cids[22], '0999 100 022', now() - interval '1 day', 'call_failed', 'Call did not go through.', today_mw());

  drop table _emp_def;
  raise notice 'Sample data loaded.';
end $$;

-- ============================================================================
-- SLS Workforce Management System - REMOVE SAMPLE DATA
-- Run this once before real use. It deletes only the fictional sample records
-- created by 04_sample_data.sql (candidates, employees, clients and everything
-- linked to them) and clears notifications. Real records are not touched.
-- ============================================================================
do $$
declare v_ids uuid[]; v_eids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids from candidates where is_sample;
  select coalesce(array_agg(id), '{}') into v_eids from employees where candidate_id = any (v_ids);

  delete from documents where candidate_id = any (v_ids) or employee_id = any (v_eids);
  delete from transfers where employee_id = any (v_eids);
  delete from availability_records where employee_id = any (v_eids);
  delete from leave_records where employee_id = any (v_eids);
  delete from suspensions where employee_id = any (v_eids);
  delete from deployments where employee_id = any (v_eids);
  delete from employees where id = any (v_eids);
  delete from candidates where id = any (v_ids);          -- applications, interviews, calls cascade
  delete from client_companies where is_sample;           -- departments and workplaces cascade
  delete from notifications;                              -- regenerated automatically from real data
  raise notice 'Sample data removed.';
end $$;

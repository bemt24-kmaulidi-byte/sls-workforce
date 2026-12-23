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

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

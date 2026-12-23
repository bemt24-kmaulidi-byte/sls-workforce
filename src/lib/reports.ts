import { supabase } from './supabase/client';
import { ASSIGNMENT_TYPES, AVAILABILITY, CANDIDATE_STATUS, EMPLOYMENT_STATUS } from './constants';
import { addDays, fmtDate } from './utils';
import type { Col, Row } from './export';

export type Filters = {
  from: string; to: string; company: string; dept: string; district: string; empStatus: string; avail: string; candStatus: string;
};
export type FilterKey = 'dates' | 'company' | 'dept' | 'district' | 'empStatus' | 'avail' | 'candStatus';
export type Result = { cols: Col[]; rows: Row[]; note?: string };
export type ReportDef = {
  key: string; group: string; title: string; description: string; filters: FilterKey[]; run: (f: Filters) => Promise<Result>;
};

const dayStart = (d: string) => `${d}T00:00:00+02:00`;
const dayEnd = (d: string) => `${addDays(d, 1)}T00:00:00+02:00`;
const av = (s: string) => AVAILABILITY[s]?.label ?? s;

/** Supabase returns at most 1000 rows per request, so read in pages. */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function countBy<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, number>();
  list.forEach((x) => m.set(key(x), (m.get(key(x)) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function sumRow(label: string, rows: Row[], key: string) {
  return { [label]: rows.reduce((s, r) => s + Number(r[key] ?? 0), 0) };
}

type Cand = {
  full_name: string; application_nos: string | null; latest_position: string | null; latest_category: string | null; district: string | null;
  town: string | null; phone: string; status: string; last_interview_date: string | null; created_at: string; employee_no: string | null;
};
type Emp = {
  full_name: string; employee_no: string; phone: string; district: string | null; company_name: string | null; department_name: string | null;
  job_position: string | null; workplace_name: string | null; workplace_district: string | null; assignment_type: string | null;
  assignment_start: string | null; assignment_end: string | null; availability_status: string; verification: string | null;
  availability_reason: string | null; expected_return: string | null; employment_status: string; start_date: string; company_id: string | null;
  deployment_id: string | null; return_overdue: boolean; ending_soon: boolean; assignment_overdue: boolean;
};

function candQuery(f: Filters) {
  return (from: number, to: number) => {
    let q = supabase.from('candidate_overview').select('full_name, application_nos, latest_position, latest_category, district, town, phone, status, last_interview_date, created_at, employee_no').order('created_at', { ascending: false }).range(from, to);
    if (f.from) q = q.gte('created_at', dayStart(f.from));
    if (f.to) q = q.lt('created_at', dayEnd(f.to));
    if (f.district) q = q.ilike('district', f.district);
    if (f.candStatus) q = q.eq('status', f.candStatus);
    return q as unknown as PromiseLike<{ data: Cand[] | null; error: { message: string } | null }>;
  };
}

function empQuery(f: Filters, mod?: (q: any) => any) {
  return (from: number, to: number) => {
    let q: any = supabase.from('employee_overview').select('full_name, employee_no, phone, district, company_id, company_name, department_name, job_position, workplace_name, workplace_district, assignment_type, assignment_start, assignment_end, availability_status, verification, availability_reason, expected_return, employment_status, start_date, deployment_id, return_overdue, ending_soon, assignment_overdue').order('full_name').range(from, to);
    if (f.company) q = q.eq('company_id', f.company);
    if (f.dept.trim()) q = q.ilike('department_name', `%${f.dept.trim()}%`);
    if (f.district) q = q.ilike('district', f.district);
    if (f.empStatus) q = q.eq('employment_status', f.empStatus);
    if (f.avail) q = q.eq('availability_status', f.avail);
    if (mod) q = mod(q);
    return q as PromiseLike<{ data: Emp[] | null; error: { message: string } | null }>;
  };
}

const EMP_COLS: Col[] = [
  { key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'phone', label: 'Phone' }, { key: 'company', label: 'Client company' },
  { key: 'dept', label: 'Department' }, { key: 'pos', label: 'Position' }, { key: 'place', label: 'Workplace' }, { key: 'type', label: 'Assignment' },
  { key: 'start', label: 'Start' }, { key: 'end', label: 'End' }, { key: 'avail', label: 'Availability' }, { key: 'status', label: 'Employment' },
];
const empRow = (e: Emp): Row => ({
  name: e.full_name, no: e.employee_no, phone: e.phone, company: e.company_name ?? 'Not deployed', dept: e.department_name ?? '', pos: e.job_position ?? '',
  place: e.workplace_name ?? '', type: e.assignment_type ? ASSIGNMENT_TYPES[e.assignment_type]?.label : '', start: fmtDate(e.assignment_start),
  end: e.assignment_end ? fmtDate(e.assignment_end) : e.assignment_start ? 'Ongoing' : '', avail: av(e.availability_status) + (e.verification === 'verified' ? ' (verified)' : ''),
  status: EMPLOYMENT_STATUS[e.employment_status]?.label ?? e.employment_status,
});

type Dep = {
  job_position: string; assignment_type: string; start_date: string; end_date: string | null; ended_on: string | null; status: string; end_reason: string | null; company_id: string;
  employee: { employee_no: string; candidate: { full_name: string } }; company: { name: string }; department: { name: string } | null; workplace: { name: string } | null;
};
const depSelect = 'job_position, assignment_type, start_date, end_date, ended_on, status, end_reason, company_id, employee:employee_id(employee_no, candidate:candidate_id(full_name)), company:company_id(name), department:department_id(name), workplace:workplace_id(name)';
const DEP_COLS: Col[] = [
  { key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'company', label: 'Client company' }, { key: 'dept', label: 'Department' },
  { key: 'pos', label: 'Position' }, { key: 'place', label: 'Workplace' }, { key: 'type', label: 'Type' }, { key: 'start', label: 'Start' }, { key: 'end', label: 'End' }, { key: 'state', label: 'State' },
];
const depRow = (d: Dep): Row => ({
  name: d.employee.candidate.full_name, no: d.employee.employee_no, company: d.company.name, dept: d.department?.name ?? '', pos: d.job_position,
  place: d.workplace?.name ?? '', type: ASSIGNMENT_TYPES[d.assignment_type]?.label, start: fmtDate(d.start_date),
  end: d.status === 'ended' ? fmtDate(d.ended_on) : d.end_date ? fmtDate(d.end_date) + ' (planned)' : 'Ongoing', state: d.status === 'active' ? 'Current' : 'Ended' + (d.end_reason ? ': ' + d.end_reason : ''),
});

export const REPORTS: ReportDef[] = [
  /* ------------------------------------------------------------ recruitment */
  {
    key: 'rec_summary', group: 'Recruitment', title: 'Recruitment summary', description: 'Applicants, interviewed, selected and unsuccessful candidates.',
    filters: ['dates', 'district'],
    run: async (f) => {
      const cands = await fetchAll(candQuery({ ...f, candStatus: '' }));
      let aq = supabase.from('applications').select('id', { count: 'exact', head: true });
      if (f.from) aq = aq.gte('applied_on', f.from);
      if (f.to) aq = aq.lte('applied_on', f.to);
      const apps = await aq;
      const by = (s: string) => cands.filter((c) => c.status === s).length;
      const rows: Row[] = [
        { measure: 'Total registered candidates', count: cands.length },
        { measure: 'Total applications', count: apps.count ?? 0 },
        { measure: 'Interviewed candidates', count: cands.filter((c) => c.last_interview_date).length },
        { measure: 'Selected (not yet employees)', count: by('selected') },
        { measure: 'Converted to employees', count: by('converted') },
        { measure: 'Unsuccessful (not selected)', count: by('not_selected') },
        ...Object.keys(CANDIDATE_STATUS).map((k) => ({ measure: `Status: ${CANDIDATE_STATUS[k].label}`, count: by(k) })),
      ];
      return { cols: [{ key: 'measure', label: 'Measure' }, { key: 'count', label: 'Count' }], rows };
    },
  },
  {
    key: 'rec_list', group: 'Recruitment', title: 'Candidate list', description: 'Candidates with contact details, status and latest application.',
    filters: ['dates', 'district', 'candStatus'],
    run: async (f) => {
      const list = await fetchAll(candQuery(f));
      return {
        cols: [{ key: 'name', label: 'Candidate' }, { key: 'app', label: 'Application no.' }, { key: 'pos', label: 'Position' }, { key: 'cat', label: 'Category' }, { key: 'district', label: 'District' }, { key: 'town', label: 'Town' }, { key: 'phone', label: 'Phone' }, { key: 'status', label: 'Status' }, { key: 'int', label: 'Last interview' }],
        rows: list.map((c) => ({ name: c.full_name, app: c.application_nos ?? '', pos: c.latest_position ?? '', cat: c.latest_category ?? '', district: c.district ?? '', town: c.town ?? '', phone: c.phone, status: CANDIDATE_STATUS[c.status]?.label ?? c.status, int: c.last_interview_date ? fmtDate(c.last_interview_date) : '' })),
      };
    },
  },
  {
    key: 'rec_location', group: 'Recruitment', title: 'Candidates by location', description: 'Number of registered candidates in each district and town.',
    filters: ['dates', 'candStatus'],
    run: async (f) => {
      const list = await fetchAll(candQuery({ ...f, district: '' }));
      return { cols: [{ key: 'loc', label: 'District - town' }, { key: 'count', label: 'Candidates' }], rows: countBy(list, (c) => [c.district || 'No district', c.town].filter(Boolean).join(' - ')).map(([loc, count]) => ({ loc, count })) };
    },
  },
  {
    key: 'rec_category', group: 'Recruitment', title: 'Applications by job category', description: 'Applications received per job category.',
    filters: ['dates'],
    run: async (f) => {
      const list = await fetchAll<{ job_category: string | null }>((from, to) => {
        let q = supabase.from('applications').select('job_category').range(from, to);
        if (f.from) q = q.gte('applied_on', f.from);
        if (f.to) q = q.lte('applied_on', f.to);
        return q as unknown as PromiseLike<{ data: { job_category: string | null }[] | null; error: { message: string } | null }>;
      });
      return { cols: [{ key: 'cat', label: 'Job category' }, { key: 'count', label: 'Applications' }], rows: countBy(list, (a) => a.job_category || 'Not specified').map(([cat, count]) => ({ cat, count })) };
    },
  },

  /* ------------------------------------------------------------ workforce */
  {
    key: 'wf_register', group: 'Workforce', title: 'Employee register', description: 'All employees with current assignment and availability.',
    filters: ['company', 'dept', 'district', 'empStatus'],
    run: async (f) => ({ cols: EMP_COLS, rows: (await fetchAll(empQuery(f))).map(empRow) }),
  },
  {
    key: 'wf_company', group: 'Workforce', title: 'Employees by client company', description: 'Currently deployed employees per client company.',
    filters: ['district'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.not('deployment_id', 'is', null)));
      return { cols: [{ key: 'company', label: 'Client company' }, { key: 'count', label: 'Employees' }], rows: countBy(list, (e) => e.company_name ?? '').map(([company, count]) => ({ company, count })) };
    },
  },
  {
    key: 'wf_dept', group: 'Workforce', title: 'Employees by department', description: 'Deployed employees per company department.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.not('deployment_id', 'is', null)));
      return { cols: [{ key: 'company', label: 'Client company' }, { key: 'dept', label: 'Department' }, { key: 'count', label: 'Employees' }], rows: countBy(list, (e) => `${e.company_name}|${e.department_name ?? 'No department'}`).map(([k, count]) => { const [company, dept] = k.split('|'); return { company, dept, count }; }).sort((a, b) => String(a.company).localeCompare(String(b.company))) };
    },
  },
  {
    key: 'wf_location', group: 'Workforce', title: 'Employees by location', description: 'Deployed employees by the district of their workplace.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.not('deployment_id', 'is', null)));
      return { cols: [{ key: 'loc', label: 'Workplace district' }, { key: 'count', label: 'Employees' }], rows: countBy(list, (e) => e.workplace_district ?? 'Not specified').map(([loc, count]) => ({ loc, count })) };
    },
  },
  {
    key: 'wf_awaiting', group: 'Workforce', title: 'Employees awaiting deployment', description: 'Employed but without a current assignment.',
    filters: ['district'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.is('deployment_id', null).neq('employment_status', 'ended')));
      return { cols: [{ key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'phone', label: 'Phone' }, { key: 'district', label: 'District' }, { key: 'since', label: 'Employed since' }, { key: 'status', label: 'Employment' }], rows: list.map((e) => ({ name: e.full_name, no: e.employee_no, phone: e.phone, district: e.district ?? '', since: fmtDate(e.start_date), status: EMPLOYMENT_STATUS[e.employment_status]?.label ?? '' })) };
    },
  },

  /* ------------------------------------------------------------ availability */
  {
    key: 'av_list', group: 'Availability', title: 'Availability by employee', description: 'Current availability. Filter by status to list available, unavailable, on leave, excused or suspended employees.',
    filters: ['company', 'dept', 'avail'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.not('deployment_id', 'is', null)));
      return { cols: [{ key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'company', label: 'Client company' }, { key: 'place', label: 'Workplace' }, { key: 'avail', label: 'Availability' }, { key: 'ver', label: 'Reported / verified' }, { key: 'reason', label: 'Reason' }, { key: 'ret', label: 'Expected return' }], rows: list.map((e) => ({ name: e.full_name, no: e.employee_no, company: e.company_name ?? '', place: e.workplace_name ?? '', avail: av(e.availability_status), ver: e.verification ?? '', reason: e.availability_reason ?? '', ret: e.expected_return ? fmtDate(e.expected_return) : '' })) };
    },
  },
  {
    key: 'av_company', group: 'Availability', title: 'Availability by client company', description: 'Counts of each availability status for every company.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.not('deployment_id', 'is', null)));
      const names = [...new Set(list.map((e) => e.company_name ?? ''))].sort();
      const rows: Row[] = names.map((n) => {
        const m = list.filter((e) => e.company_name === n);
        const c = (s: string[]) => m.filter((e) => s.includes(e.availability_status)).length;
        return { company: n, total: m.length, available: c(['available']), away: c(['temporarily_away', 'unavailable']), excused: c(['excused']), leave: c(['on_leave']), susp: c(['suspended']), overdue: m.filter((e) => e.return_overdue).length };
      });
      return { cols: [{ key: 'company', label: 'Client company' }, { key: 'total', label: 'Total' }, { key: 'available', label: 'Available' }, { key: 'away', label: 'Away / unavailable' }, { key: 'excused', label: 'Excused' }, { key: 'leave', label: 'On leave' }, { key: 'susp', label: 'Suspended' }, { key: 'overdue', label: 'Overdue returns' }], rows: [...rows, { company: 'TOTAL', ...Object.fromEntries(['total', 'available', 'away', 'excused', 'leave', 'susp', 'overdue'].map((k) => [k, Object.values(sumRow('x', rows, k))[0]])) }] };
    },
  },
  {
    key: 'av_overdue', group: 'Availability', title: 'Overdue return dates', description: 'Employees whose expected return date has passed.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.eq('return_overdue', true)));
      return { cols: [{ key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'phone', label: 'Phone' }, { key: 'company', label: 'Client company' }, { key: 'avail', label: 'Availability' }, { key: 'reason', label: 'Reason' }, { key: 'ret', label: 'Expected return' }], rows: list.map((e) => ({ name: e.full_name, no: e.employee_no, phone: e.phone, company: e.company_name ?? '', avail: av(e.availability_status), reason: e.availability_reason ?? '', ret: fmtDate(e.expected_return) })) };
    },
  },

  /* ------------------------------------------------------------ movement */
  {
    key: 'mv_transfers', group: 'Movement', title: 'Employee transfers', description: 'Every transfer with previous and new assignment, reason and authoriser.',
    filters: ['dates', 'company'],
    run: async (f) => {
      const list = await fetchAll<{ effective_date: string; reason: string; notes: string | null; employee: { employee_no: string; candidate: { full_name: string } }; from_dep: { company_id: string; job_position: string; company: { name: string } }; to_dep: { company_id: string; job_position: string; company: { name: string } }; by: { full_name: string } | null }>((from, to) => {
        let q = supabase.from('transfers').select('effective_date, reason, notes, employee:employee_id(employee_no, candidate:candidate_id(full_name)), from_dep:from_deployment_id(company_id, job_position, company:company_id(name)), to_dep:to_deployment_id(company_id, job_position, company:company_id(name)), by:authorised_by(full_name)').order('effective_date', { ascending: false }).range(from, to);
        if (f.from) q = q.gte('effective_date', f.from);
        if (f.to) q = q.lte('effective_date', f.to);
        return q as never;
      });
      const rows = list.filter((t) => !f.company || t.from_dep.company_id === f.company || t.to_dep.company_id === f.company);
      return { cols: [{ key: 'date', label: 'Effective date' }, { key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'from', label: 'Previous assignment' }, { key: 'to', label: 'New assignment' }, { key: 'reason', label: 'Reason' }, { key: 'by', label: 'Authorised by' }], rows: rows.map((t) => ({ date: fmtDate(t.effective_date), name: t.employee.candidate.full_name, no: t.employee.employee_no, from: `${t.from_dep.company.name} (${t.from_dep.job_position})`, to: `${t.to_dep.company.name} (${t.to_dep.job_position})`, reason: t.reason + (t.notes ? ` - ${t.notes}` : ''), by: t.by?.full_name ?? '' })) };
    },
  },
  {
    key: 'mv_history', group: 'Movement', title: 'Assignment history (previous and current)', description: 'All assignments, current and ended.',
    filters: ['dates', 'company', 'dept'],
    run: async (f) => {
      const list = await fetchAll<Dep>((from, to) => {
        let q = supabase.from('deployments').select(depSelect).order('start_date', { ascending: false }).range(from, to);
        if (f.from) q = q.gte('start_date', f.from);
        if (f.to) q = q.lte('start_date', f.to);
        if (f.company) q = q.eq('company_id', f.company);
        return q as never;
      });
      const t = f.dept.trim().toLowerCase();
      return { cols: DEP_COLS, rows: list.filter((d) => !t || d.department?.name.toLowerCase().includes(t)).map(depRow) };
    },
  },
  {
    key: 'mv_temp', group: 'Movement', title: 'Temporary deployments', description: 'Current temporary assignments.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll<Dep>((from, to) => {
        let q = supabase.from('deployments').select(depSelect).eq('status', 'active').eq('assignment_type', 'temporary').order('end_date').range(from, to);
        if (f.company) q = q.eq('company_id', f.company);
        return q as never;
      });
      return { cols: DEP_COLS, rows: list.map(depRow) };
    },
  },
  {
    key: 'mv_ending', group: 'Movement', title: 'Assignments ending soon', description: 'Current assignments ending within 7 days or already past their planned end date.',
    filters: ['company'],
    run: async (f) => {
      const list = await fetchAll(empQuery(f, (q) => q.or('ending_soon.eq.true,assignment_overdue.eq.true')));
      return { cols: EMP_COLS, rows: list.map(empRow) };
    },
  },
];

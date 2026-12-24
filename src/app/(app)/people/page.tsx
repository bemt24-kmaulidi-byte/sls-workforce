'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FileSpreadsheet, FileText, Search, SlidersHorizontal, UserPlus } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useDebounced, useQuery } from '@/lib/hooks';
import { AVAILABILITY, CANDIDATE_STATUS, DISTRICTS } from '@/lib/constants';
import { cleanSearch, digits, errMsg, fmtDate, normalizePhone, todayISO } from '@/lib/utils';
import { exportExcel, exportPdf, type Row } from '@/lib/export';
import {
  Button, Empty, ErrorBox, Input, LinkButton, Loading, PageHeader, Pager, Select, Tabs, useToast,
} from '@/components/ui';
import { AvailabilityBadge, CandidateStatusBadge, CallOutcomeBadge, EmploymentBadge } from '@/components/badges';
import { CallModal, PhoneLink } from '@/components/common';

const PAGE = 20;

const labelOf = (m: Record<string, { label: string }>, k: string) => m[k]?.label ?? k;
const CAND_EXPORT = [
  ['full_name', 'Full name'], ['national_id', 'National ID number'], ['gender', 'Gender'], ['date_of_birth', 'Date of birth'],
  ['phone', 'Phone'], ['alt_phone', 'Alternative phone'], ['email', 'Email'], ['district', 'District'], ['town', 'Town / area'], ['address', 'Residential address'],
  ['home_village', 'Home village'], ['village_headman', 'Village headman'], ['traditional_authority', 'T/A'], ['home_district', 'Home district'],
  ['nok_name', 'Next of kin'], ['nok_phone', 'Next of kin phone'], ['nok_relationship', 'Relationship'],
  ['status', 'Status'], ['application_nos', 'Application no.'], ['positions', 'Position(s) applied for'], ['latest_category', 'Job category'],
  ['qualifications_text', 'Qualifications'], ['experience_text', 'Work experience'],
  ['last_interview_date', 'Last interview'], ['last_interview_outcome', 'Interview outcome'], ['employee_no', 'Employee no.'], ['created_at', 'Registered'],
].map(([key, label]) => ({ key, label }));
const CAND_EXPORT_SELECT = CAND_EXPORT.map((c) => c.key).join(', ');
const EMP_EXPORT = [
  ['employee_no', 'Employee no.'], ['full_name', 'Full name'], ['phone', 'Phone'], ['alt_phone', 'Alternative phone'], ['email', 'Email'],
  ['district', 'District'], ['town', 'Town / area'], ['company_name', 'Client company'], ['department_name', 'Department'], ['workplace_name', 'Workplace'],
  ['job_position', 'Position'], ['assignment_type', 'Assignment'], ['assignment_start', 'Assignment start'], ['assignment_end', 'Assignment end'],
  ['availability_status', 'Availability'], ['employment_status', 'Employment'], ['start_date', 'Start date'], ['qualifications_text', 'Qualifications'], ['experience_text', 'Work experience'],
].map(([key, label]) => ({ key, label }));
const EMP_EXPORT_SELECT = EMP_EXPORT.map((c) => c.key).join(', ');
const PDF_KEYS = ['full_name', 'national_id', 'phone', 'district', 'status', 'positions', 'employee_no', 'company_name', 'job_position', 'availability_status', 'home_village', 'nok_name', 'nok_phone'];

type CandRow = {
  id: string; full_name: string; phone: string; alt_phone: string | null; district: string | null; town: string | null;
  status: string; latest_position: string | null; application_nos: string | null; application_count: number;
  last_call_outcome: string | null; last_call_at: string | null; employee_id: string | null; employee_no: string | null;
  next_follow_up: string | null;
};
type EmpRow = {
  id: string; employee_no: string; full_name: string; phone: string; district: string | null; town: string | null;
  company_name: string | null; department_name: string | null; job_position: string | null;
  availability_status: string; employment_status: string; company_id: string | null;
};

/** Every word typed must match at least one searchable field. Location is searched in district, town and address. */
function applyWords<T extends { or: (f: string) => T }>(q: T, text: string, columns: string[], phoneCol: string) {
  const words = cleanSearch(text).split(' ').filter(Boolean);
  for (const w of words) {
    const parts = columns.map((c) => `${c}.ilike.%${w}%`);
    const d = digits(w);
    if (d.length >= 3) parts.push(`${phoneCol}.ilike.%${normalizePhone(w).replace(/^0/, '')}%`);
    q = q.or(parts.join(','));
  }
  return q;
}

function PeopleSearch() {
  const router = useRouter();
  const sp = useSearchParams();
  const toastExport = useToast();
  const [tab, setTab] = useState(sp.get('tab') === 'employees' ? 'employees' : 'candidates');
  const [text, setText] = useState(sp.get('q') ?? '');
  const [showFilters, setShowFilters] = useState(false);
  const [status, setStatus] = useState(sp.get('status') ?? '');
  const [district, setDistrict] = useState('');
  const [position, setPosition] = useState('');
  const [qual, setQual] = useState('');
  const [exp, setExp] = useState('');
  const [company, setCompany] = useState('');
  const [dept, setDept] = useState('');
  const [avail, setAvail] = useState('');
  const [empStatus, setEmpStatus] = useState('');
  const [page, setPage] = useState(0);
  const [callFor, setCallFor] = useState<CandRow | null>(null);

  // header search box sends ?q=...
  useEffect(() => {
    const q = sp.get('q');
    if (q !== null) setText(q);
  }, [sp]);

  const dText = useDebounced(text, 120);
  const dPos = useDebounced(position, 300);
  const dQual = useDebounced(qual, 300);
  const dExp = useDebounced(exp, 300);
  const dDept = useDebounced(dept, 300);

  useEffect(() => setPage(0), [tab, dText, status, district, dPos, dQual, dExp, company, dDept, avail, empStatus]);

  const companies = useQuery(async () => {
    const { data } = await supabase.from('client_companies').select('id, name').order('name');
    return (data ?? []) as { id: string; name: string }[];
  });

  // One place that builds the filtered query, used by the list and by the export
  const buildQuery = (select: string, from: number, to: number, withCount: boolean) => {
    const opts = withCount ? { count: 'exact' as const } : undefined;
    if (tab === 'candidates') {
      let q = supabase.from('candidate_overview').select(select, opts).order('created_at', { ascending: false }).range(from, to);
      q = applyWords(q, dText, ['search_text'], 'search_text');
      if (status) q = q.eq('status', status);
      if (district) q = q.ilike('district', district);
      if (dPos.trim()) q = q.or(`positions.ilike.%${cleanSearch(dPos)}%,latest_category.ilike.%${cleanSearch(dPos)}%`);
      if (dQual.trim()) q = q.ilike('qualifications_text', `%${cleanSearch(dQual)}%`);
      if (dExp.trim()) q = q.ilike('experience_text', `%${cleanSearch(dExp)}%`);
      return q;
    }
    let q = supabase.from('employee_overview').select(select, opts).order('full_name').range(from, to);
    q = applyWords(q, dText, ['search_text'], 'search_text');
    if (district) q = q.ilike('district', district);
    if (company) q = q.eq('company_id', company);
    if (dDept.trim()) q = q.ilike('department_name', `%${cleanSearch(dDept)}%`);
    if (avail) q = q.eq('availability_status', avail);
    if (empStatus) q = q.eq('employment_status', empStatus);
    if (dQual.trim()) q = q.ilike('qualifications_text', `%${cleanSearch(dQual)}%`);
    if (dExp.trim()) q = q.ilike('experience_text', `%${cleanSearch(dExp)}%`);
    return q;
  };

  const result = useQuery(
    async () => {
      const from = page * PAGE;
      const select = tab === 'candidates'
        ? 'id, full_name, phone, alt_phone, district, town, status, latest_position, application_nos, application_count, last_call_outcome, last_call_at, employee_id, employee_no, next_follow_up'
        : 'id, employee_no, full_name, phone, district, town, company_name, company_id, department_name, job_position, availability_status, employment_status';
      const { data, error, count } = await buildQuery(select, from, from + PAGE - 1, true);
      if (error) throw error;
      return { rows: (data ?? []) as unknown as (CandRow[] & EmpRow[]), total: count ?? 0 };
    },
    [tab, page, dText, status, district, dPos, dQual, dExp, company, dDept, avail, empStatus],
  );

  const [exporting, setExporting] = useState<'' | 'xlsx' | 'pdf'>('');
  const doExport = async (kind: 'xlsx' | 'pdf') => {
    setExporting(kind);
    try {
      const cols = tab === 'candidates' ? CAND_EXPORT : EMP_EXPORT;
      const select = tab === 'candidates' ? CAND_EXPORT_SELECT : EMP_EXPORT_SELECT;
      const all: Row[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data, error } = await buildQuery(select, from, from + 999, false);
        if (error) throw error;
        const rows = (data ?? []) as unknown as Row[];
        all.push(...rows);
        if (rows.length < 1000) break;
      }
      if (!all.length) { setExporting(''); return toastExport.error('Nothing to export for this search.'); }
      const shaped = all.map((r) => {
        const o: Row = { ...r };
        if (tab === 'candidates') {
          o.status = labelOf(CANDIDATE_STATUS, String(r.status ?? ''));
          o.date_of_birth = r.date_of_birth ? fmtDate(String(r.date_of_birth)) : '';
          o.created_at = r.created_at ? fmtDate(String(r.created_at)) : '';
          o.last_interview_date = r.last_interview_date ? fmtDate(String(r.last_interview_date)) : '';
        } else {
          o.start_date = r.start_date ? fmtDate(String(r.start_date)) : '';
          o.availability_status = labelOf(AVAILABILITY, String(r.availability_status ?? ''));
        }
        return o;
      });
      const name = `${tab}-${todayISO()}`;
      const title = tab === 'candidates' ? 'Candidates and their details' : 'Employees and their details';
      const sub = `${shaped.length} record(s)${activeFilters || text ? ' matching the current search and filters' : ''}. Criminal-record and health details are never exported.`;
      if (kind === 'xlsx') await exportExcel(name, title, cols, shaped);
      else await exportPdf(name, title, cols.filter((c) => PDF_KEYS.includes(c.key)), shaped, sub);
      await supabase.rpc('log_event', { p_action: 'EXPORT', p_table: tab, p_note: `${shaped.length} ${tab} exported as ${kind}` });
      toastExport.success(`Exported ${shaped.length} record(s)`);
    } catch (e) {
      toastExport.error(errMsg(e));
    }
    setExporting('');
  };

  const switchTab = (k: string) => {
    setTab(k);
    router.replace(k === 'employees' ? '/people?tab=employees' : '/people');
  };
  const clear = () => {
    setText(''); setStatus(''); setDistrict(''); setPosition(''); setQual(''); setExp('');
    setCompany(''); setDept(''); setAvail(''); setEmpStatus('');
  };
  const activeFilters = [status, district, position, qual, exp, company, dept, avail, empStatus].filter(Boolean).length;

  return (
    <div>
      <PageHeader
        title="People"
        subtitle="Every person who has attended an interview has one permanent profile. Search by name, phone, application or employee number, village, headman, T/A, location, job or qualification."
        actions={
          <>
            <Button variant="secondary" loading={exporting === 'xlsx'} onClick={() => void doExport('xlsx')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
            <Button variant="secondary" loading={exporting === 'pdf'} onClick={() => void doExport('pdf')}><FileText className="h-4 w-4" /> PDF</Button>
            <LinkButton href="/people/candidates/new"><UserPlus className="h-4 w-4" /> Add candidate</LinkButton>
            <LinkButton href="/people/employees/new" variant="secondary">Register employee</LinkButton>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={switchTab}
        tabs={[
          { key: 'candidates', label: 'Candidates' },
          { key: 'employees', label: 'Employees' },
        ]}
      />

      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tab === 'candidates' ? 'Name, phone, application no., town, job...' : 'Name, employee ID, phone, company...'}
            aria-label="Search"
          />
        </div>
        <Button variant="secondary" onClick={() => setShowFilters((v) => !v)}>
          <SlidersHorizontal className="h-4 w-4" /> Filters{activeFilters ? ` (${activeFilters})` : ''}
        </Button>
        {(activeFilters > 0 || text) && <Button variant="ghost" onClick={clear}>Clear</Button>}
      </div>

      {showFilters && (
        <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={district} onChange={(e) => setDistrict(e.target.value)} aria-label="District">
            <option value="">Any district</option>
            {DISTRICTS.map((d) => <option key={d}>{d}</option>)}
          </Select>
          {tab === 'candidates' ? (
            <>
              <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Candidate status">
                <option value="">Any status</option>
                {Object.entries(CANDIDATE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
              <Input value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Position / job category" aria-label="Position" />
            </>
          ) : (
            <>
              <Select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Client company">
                <option value="">Any client company</option>
                {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Input value={dept} onChange={(e) => setDept(e.target.value)} placeholder="Department" aria-label="Department" />
              <Select value={avail} onChange={(e) => setAvail(e.target.value)} aria-label="Availability">
                <option value="">Any availability</option>
                {Object.entries(AVAILABILITY).filter(([k]) => !['transferred'].includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
              <Select value={empStatus} onChange={(e) => setEmpStatus(e.target.value)} aria-label="Employment status">
                <option value="">Any employment status</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="ended">Ended</option>
              </Select>
            </>
          )}
          <Input value={qual} onChange={(e) => setQual(e.target.value)} placeholder="Qualification (e.g. MSCE, licence)" aria-label="Qualification" />
          <Input value={exp} onChange={(e) => setExp(e.target.value)} placeholder="Previous experience" aria-label="Experience" />
        </div>
      )}

      {result.error ? (
        <ErrorBox message={result.error} onRetry={result.reload} />
      ) : result.loading && !result.data ? (
        <Loading />
      ) : !result.data?.rows.length ? (
        <Empty
          title={text || activeFilters ? 'No matching people' : tab === 'candidates' ? 'No candidates registered yet' : 'No employees registered yet'}
          hint={text || activeFilters ? 'Try fewer words or clear some filters.' : 'Add the first candidate to get started.'}
          action={!text && !activeFilters && tab === 'candidates' ? <LinkButton href="/people/candidates/new">Add candidate</LinkButton> : undefined}
        />
      ) : (
        <>
          <p className="mb-2 text-sm text-slate-500">{result.data.total} found</p>
          <ul className={`divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white ${result.loading ? 'opacity-60' : ''}`}>
            {tab === 'candidates'
              ? (result.data.rows as CandRow[]).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
                    <div className="min-w-0">
                      <Link href={c.employee_id ? `/people/employees/${c.employee_id}` : `/people/candidates/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                        {c.full_name}
                      </Link>
                      <p className="text-sm text-slate-500">
                        {c.latest_position ?? 'No position'} - {[c.town, c.district].filter(Boolean).join(', ') || 'No location'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {c.application_nos ?? ''}
                        {c.employee_no ? ` - ${c.employee_no}` : ''}
                      </p>
                      <div className="mt-1.5"><PhoneLink phone={c.phone} onCall={() => setCallFor(c)} /></div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 text-right">
                      <CandidateStatusBadge value={c.status} />
                      {c.last_call_outcome && (
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          Last call: <CallOutcomeBadge value={c.last_call_outcome} />
                        </span>
                      )}
                      {c.next_follow_up && <span className="text-xs text-amber-700">Follow up {fmtDate(c.next_follow_up)}</span>}
                      {c.status !== 'converted' && (
                        <Button small variant="secondary" onClick={() => setCallFor(c)}>Record call</Button>
                      )}
                    </div>
                  </li>
                ))
              : (result.data.rows as EmpRow[]).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
                    <div className="min-w-0">
                      <Link href={`/people/employees/${e.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                        {e.full_name}
                      </Link>{' '}
                      <span className="text-sm text-slate-500">{e.employee_no}</span>
                      <p className="text-sm text-slate-500">
                        {e.company_name ? `${e.job_position} - ${e.company_name}${e.department_name ? ' / ' + e.department_name : ''}` : 'Not deployed'}
                      </p>
                      <div className="mt-1.5"><PhoneLink phone={e.phone} /></div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <AvailabilityBadge value={e.availability_status} />
                      <EmploymentBadge value={e.employment_status} />
                    </div>
                  </li>
                ))}
          </ul>
          <Pager page={page} pageSize={PAGE} total={result.data.total} onChange={setPage} />
        </>
      )}

      <CallModal
        candidate={callFor}
        onClose={() => setCallFor(null)}
        onSaved={() => result.reload()}
      />
    </div>
  );
}

export default function PeoplePage() {
  return (
    <Suspense fallback={<Loading />}>
      <PeopleSearch />
    </Suspense>
  );
}

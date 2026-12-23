'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal, UserPlus } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useDebounced, useQuery } from '@/lib/hooks';
import { AVAILABILITY, CANDIDATE_STATUS, DISTRICTS } from '@/lib/constants';
import { cleanSearch, digits, fmtDate, normalizePhone } from '@/lib/utils';
import {
  Button, Empty, ErrorBox, Input, LinkButton, Loading, PageHeader, Pager, Select, Tabs,
} from '@/components/ui';
import { AvailabilityBadge, CandidateStatusBadge, CallOutcomeBadge, EmploymentBadge } from '@/components/badges';
import { CallModal, PhoneLink } from '@/components/common';

const PAGE = 20;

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

  const dText = useDebounced(text, 300);
  const dPos = useDebounced(position, 300);
  const dQual = useDebounced(qual, 300);
  const dExp = useDebounced(exp, 300);
  const dDept = useDebounced(dept, 300);

  useEffect(() => setPage(0), [tab, dText, status, district, dPos, dQual, dExp, company, dDept, avail, empStatus]);

  const companies = useQuery(async () => {
    const { data } = await supabase.from('client_companies').select('id, name').order('name');
    return (data ?? []) as { id: string; name: string }[];
  });

  const result = useQuery(
    async () => {
      const from = page * PAGE;
      if (tab === 'candidates') {
        let q = supabase
          .from('candidate_overview')
          .select(
            'id, full_name, phone, alt_phone, district, town, status, latest_position, application_nos, application_count, last_call_outcome, last_call_at, employee_id, employee_no, next_follow_up',
            { count: 'exact' },
          )
          .order('created_at', { ascending: false })
          .range(from, from + PAGE - 1);
        q = applyWords(
          q, dText,
          ['full_name', 'phone', 'alt_phone', 'district', 'town', 'address', 'application_nos', 'positions', 'latest_category', 'qualifications_text', 'experience_text', 'employee_no'],
          'phone_key',
        );
        if (status) q = q.eq('status', status);
        if (district) q = q.ilike('district', district);
        if (dPos.trim()) q = q.or(`positions.ilike.%${cleanSearch(dPos)}%,latest_category.ilike.%${cleanSearch(dPos)}%`);
        if (dQual.trim()) q = q.ilike('qualifications_text', `%${cleanSearch(dQual)}%`);
        if (dExp.trim()) q = q.ilike('experience_text', `%${cleanSearch(dExp)}%`);
        const { data, error, count } = await q;
        if (error) throw error;
        return { rows: (data ?? []) as CandRow[], total: count ?? 0 };
      }
      let q = supabase
        .from('employee_overview')
        .select(
          'id, employee_no, full_name, phone, district, town, company_name, company_id, department_name, job_position, availability_status, employment_status',
          { count: 'exact' },
        )
        .order('full_name')
        .range(from, from + PAGE - 1);
      q = applyWords(
        q, dText,
        ['full_name', 'employee_no', 'phone', 'district', 'town', 'address', 'company_name', 'department_name', 'job_position', 'workplace_name', 'qualifications_text', 'experience_text'],
        'phone',
      );
      if (district) q = q.ilike('district', district);
      if (company) q = q.eq('company_id', company);
      if (dDept.trim()) q = q.ilike('department_name', `%${cleanSearch(dDept)}%`);
      if (avail) q = q.eq('availability_status', avail);
      if (empStatus) q = q.eq('employment_status', empStatus);
      if (dQual.trim()) q = q.ilike('qualifications_text', `%${cleanSearch(dQual)}%`);
      if (dExp.trim()) q = q.ilike('experience_text', `%${cleanSearch(dExp)}%`);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: (data ?? []) as EmpRow[], total: count ?? 0 };
    },
    [tab, page, dText, status, district, dPos, dQual, dExp, company, dDept, avail, empStatus],
  );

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
        subtitle="Every person who has attended an interview has one permanent profile. Search by name, phone, application or employee number, location, job or qualification."
        actions={
          <>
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

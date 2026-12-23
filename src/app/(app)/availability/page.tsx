'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { AVAILABILITY } from '@/lib/constants';
import { errMsg, fmtDate, fmtDateTime } from '@/lib/utils';
import { exportExcel } from '@/lib/export';
import { Badge, Button, Empty, ErrorBox, Input, Loading, PageHeader, Pager, Select, Tabs, useToast } from '@/components/ui';
import { ApprovalBadge, AvailabilityBadge, VerifiedTag } from '@/components/badges';
import { PhoneLink, type PickedEmployee } from '@/components/common';
import { AvailabilityModal } from '@/components/employee-actions';

const PAGE = 25;
type Row = PickedEmployee & {
  phone: string; company_id: string; department_name: string | null; workplace_name: string | null; verification: string | null;
  availability_reason: string | null; expected_return: string | null; availability_recorded_at: string | null;
  availability_approval: string | null; return_overdue: boolean;
};

const TABS = [
  { key: 'all', label: 'All deployed' },
  { key: 'available', label: 'Available' },
  { key: 'away', label: 'Unavailable / away' },
  { key: 'excused', label: 'Excused' },
  { key: 'on_leave', label: 'On leave' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'returning', label: 'Expected to return' },
  { key: 'overdue', label: 'Overdue returns' },
];

function Availability() {
  const sp = useSearchParams();
  const toast = useToast();
  const initial = sp.get('status');
  const [tab, setTab] = useState(TABS.some((t) => t.key === initial) ? (initial as string) : 'all');
  const [text, setText] = useState('');
  const [company, setCompany] = useState('');
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState(sp.get('record') === '1');
  const [target, setTarget] = useState<PickedEmployee | null>(null);

  const q = useQuery(async () => {
    const [r, c] = await Promise.all([
      supabase.from('employee_overview').select('id, employee_no, full_name, phone, company_id, company_name, department_name, workplace_name, job_position, availability_status, employment_status, deployment_id, verification, availability_reason, expected_return, availability_recorded_at, availability_approval, return_overdue').not('deployment_id', 'is', null).order('full_name'),
      supabase.from('client_companies').select('id, name').order('name'),
    ]);
    if (r.error) throw r.error;
    return { rows: (r.data ?? []) as Row[], companies: (c.data ?? []) as { id: string; name: string }[] };
  });

  const counts = useMemo(() => {
    const rows = q.data?.rows ?? [];
    const away = (s: string) => ['temporarily_away', 'unavailable'].includes(s);
    return {
      all: rows.length, available: rows.filter((r) => r.availability_status === 'available').length, away: rows.filter((r) => away(r.availability_status)).length,
      excused: rows.filter((r) => r.availability_status === 'excused').length, on_leave: rows.filter((r) => r.availability_status === 'on_leave').length,
      suspended: rows.filter((r) => r.availability_status === 'suspended').length, returning: rows.filter((r) => r.expected_return && !r.return_overdue && r.availability_status !== 'available').length,
      overdue: rows.filter((r) => r.return_overdue).length,
    } as Record<string, number>;
  }, [q.data]);

  const list = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (q.data?.rows ?? []).filter((r) => {
      if (company && r.company_id !== company) return false;
      if (tab === 'available' && r.availability_status !== 'available') return false;
      if (tab === 'away' && !['temporarily_away', 'unavailable'].includes(r.availability_status)) return false;
      if (['excused', 'on_leave', 'suspended'].includes(tab) && r.availability_status !== tab) return false;
      if (tab === 'returning' && !(r.expected_return && !r.return_overdue && r.availability_status !== 'available')) return false;
      if (tab === 'overdue' && !r.return_overdue) return false;
      return !t || [r.full_name, r.employee_no, r.company_name, r.job_position, r.phone].some((v) => v?.toLowerCase().includes(t));
    });
  }, [q.data, tab, text, company]);

  const restore = async (r: Row) => {
    const { error } = await supabase.rpc('record_availability', { p_employee: r.id, p_status: 'available', p_verification: 'reported', p_reason: 'Restored to available', p_expected: null, p_notes: null });
    if (error) return toast.error(errMsg(error));
    toast.success(`${r.full_name} restored to available`);
    q.reload();
  };

  return (
    <div>
      <PageHeader
        title="Workplace availability"
        subtitle="Is each employee available at their assigned workplace, and if not, why? This is not a clock-in system. Changing availability never changes employment status."
        actions={<Button onClick={() => { setTarget(null); setModal(true); }}>Record availability</Button>}
      />
      <Tabs value={tab} onChange={(k) => { setTab(k); setPage(0); }} tabs={TABS.map((t) => ({ ...t, count: q.data ? counts[t.key] : undefined }))} />
      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="min-w-[200px] flex-1 sm:max-w-xs" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} placeholder="Search employee, company, position..." aria-label="Search" />
        <Select className="!w-auto" value={company} onChange={(e) => { setCompany(e.target.value); setPage(0); }} aria-label="Company">
          <option value="">All companies</option>{q.data?.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <span className="flex-1" />
        <Button variant="secondary" disabled={!list.length} onClick={() => exportExcel('availability report', 'Availability', [
          { key: 'n', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'co', label: 'Client company' }, { key: 'wp', label: 'Workplace' },
          { key: 's', label: 'Availability' }, { key: 'v', label: 'Reported / verified' }, { key: 'r', label: 'Reason' }, { key: 'e', label: 'Expected return' },
        ], list.map((r) => ({ n: r.full_name, no: r.employee_no, co: r.company_name ?? '', wp: r.workplace_name ?? '', s: AVAILABILITY[r.availability_status]?.label ?? r.availability_status, v: r.verification ?? '', r: r.availability_reason ?? '', e: r.expected_return ? fmtDate(r.expected_return) : '' }))).catch((e) => toast.error(errMsg(e)))}>
          <FileSpreadsheet className="h-4 w-4" /> Excel
        </Button>
      </div>

      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : list.length === 0 ? (
        <Empty title="No employees in this view" hint="Deployed employees appear here. Try another tab or clear the search." />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {list.slice(page * PAGE, page * PAGE + PAGE).map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
                <div className="min-w-0">
                  <Link href={`/people/employees/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">{r.full_name}</Link>{' '}
                  <span className="text-sm text-slate-500">{r.employee_no}</span>
                  <p className="text-sm text-slate-500">{r.job_position} - {r.company_name}{r.workplace_name ? ` (${r.workplace_name})` : ''}</p>
                  {r.availability_status !== 'available' && (
                    <p className="mt-1 text-sm text-slate-700">
                      {r.availability_reason ?? 'No reason recorded'}
                      {r.expected_return && <span className={r.return_overdue ? ' font-medium text-red-700' : ''}> - back {fmtDate(r.expected_return)}{r.return_overdue ? ' (overdue)' : ''}</span>}
                    </p>
                  )}
                  <div className="mt-1"><PhoneLink phone={r.phone} /></div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <AvailabilityBadge value={r.availability_status} />
                  <VerifiedTag value={r.verification} />
                  {r.availability_approval && r.availability_approval !== 'not_required' && <ApprovalBadge value={r.availability_approval} />}
                  {r.return_overdue && <Badge tone="red">Overdue return</Badge>}
                  <span className="text-xs text-slate-400">{r.availability_recorded_at ? fmtDateTime(r.availability_recorded_at) : ''}</span>
                  {r.employment_status !== 'suspended' && (
                    <div className="flex gap-1.5">
                      {r.availability_status !== 'available' && <Button small variant="secondary" onClick={() => restore(r)}>Restore available</Button>}
                      <Button small variant="secondary" onClick={() => { setTarget(r); setModal(true); }}>Update</Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={PAGE} total={list.length} onChange={setPage} />
        </>
      )}

      <AvailabilityModal open={modal} employee={target} onClose={() => setModal(false)} onSaved={q.reload} />
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Availability /></Suspense>;
}

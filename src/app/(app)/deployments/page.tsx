'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { ASSIGNMENT_TYPES } from '@/lib/constants';
import { fmtDate } from '@/lib/utils';
import { Badge, Empty, ErrorBox, Input, LinkButton, Loading, PageHeader, Pager, Tabs } from '@/components/ui';
import { AvailabilityBadge } from '@/components/badges';

const PAGE = 25;

type Cur = {
  id: string; employee_no: string; full_name: string; company_name: string; department_name: string | null; job_position: string;
  workplace_name: string | null; assignment_type: string; assignment_start: string; assignment_end: string | null;
  availability_status: string; ending_soon: boolean; assignment_overdue: boolean;
};

function Deployments() {
  const sp = useSearchParams();
  const [tab, setTab] = useState(sp.get('tab') ?? (sp.get('filter') ? 'current' : 'current'));
  const [onlyEnding, setOnlyEnding] = useState(sp.get('filter') === 'ending');
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);

  const q = useQuery(async () => {
    const [cur, wait, past, trs] = await Promise.all([
      supabase.from('employee_overview').select('id, employee_no, full_name, company_name, department_name, job_position, workplace_name, assignment_type, assignment_start, assignment_end, availability_status, ending_soon, assignment_overdue').not('deployment_id', 'is', null).order('company_name').order('full_name'),
      supabase.from('employee_overview').select('id, employee_no, full_name, phone, employment_status').is('deployment_id', null).neq('employment_status', 'ended').order('full_name'),
      supabase.from('deployments').select('id, job_position, assignment_type, start_date, ended_on, end_reason, employee:employee_id(id, employee_no, candidate:candidate_id(full_name)), company:company_id(name), department:department_id(name)').eq('status', 'ended').order('ended_on', { ascending: false }).limit(200),
      supabase.from('transfers').select('id, effective_date, reason, notes, employee:employee_id(id, employee_no, candidate:candidate_id(full_name)), from_dep:from_deployment_id(job_position, company:company_id(name)), to_dep:to_deployment_id(job_position, company:company_id(name)), by:authorised_by(full_name)').order('effective_date', { ascending: false }).limit(200),
    ]);
    for (const r of [cur, wait, past, trs]) if (r.error) throw r.error;
    return {
      cur: (cur.data ?? []) as Cur[],
      wait: (wait.data ?? []) as { id: string; employee_no: string; full_name: string; phone: string; employment_status: string }[],
      past: (past.data ?? []) as unknown as { id: string; job_position: string; assignment_type: string; start_date: string; ended_on: string; end_reason: string | null; employee: { id: string; employee_no: string; candidate: { full_name: string } }; company: { name: string }; department: { name: string } | null }[],
      trs: (trs.data ?? []) as unknown as { id: string; effective_date: string; reason: string; notes: string | null; employee: { id: string; employee_no: string; candidate: { full_name: string } }; from_dep: { job_position: string; company: { name: string } }; to_dep: { job_position: string; company: { name: string } }; by: { full_name: string } | null }[],
    };
  });

  const t = text.trim().toLowerCase();
  const cur = useMemo(
    () => (q.data?.cur ?? []).filter((e) => (!onlyEnding || e.ending_soon || e.assignment_overdue) && (!t || [e.full_name, e.employee_no, e.company_name, e.job_position, e.department_name].some((v) => v?.toLowerCase().includes(t)))),
    [q.data, t, onlyEnding],
  );
  const pageRows = cur.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <div>
      <PageHeader
        title="Deployments & Transfers"
        subtitle="Where every employee is placed now, and every previous assignment and movement."
        actions={<><LinkButton href="/deployments/new">Assign employee</LinkButton><LinkButton href="/deployments/transfer" variant="secondary">Transfer employee</LinkButton></>}
      />
      <Tabs
        value={tab}
        onChange={(k) => { setTab(k); setPage(0); }}
        tabs={[
          { key: 'current', label: 'Current assignments', count: q.data?.cur.length },
          { key: 'awaiting', label: 'Awaiting deployment', count: q.data?.wait.length },
          { key: 'transfers', label: 'Transfers', count: q.data?.trs.length },
          { key: 'past', label: 'Past assignments', count: q.data?.past.length },
        ]}
      />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : !q.data ? null : (
        <>
          {tab === 'current' && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <Input className="min-w-[200px] flex-1 sm:max-w-xs" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} placeholder="Search assignments..." aria-label="Search" />
                <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={onlyEnding} onChange={(e) => { setOnlyEnding(e.target.checked); setPage(0); }} /> Ending soon or overdue only</label>
              </div>
              {cur.length === 0 ? <Empty title="No assignments found" hint="Assign an employee to a client company to see it here." /> : (
                <>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-slate-50"><tr>{['Employee', 'Client company', 'Position', 'Type', 'Start', 'End', 'Availability'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {pageRows.map((e) => (
                          <tr key={e.id} className="hover:bg-slate-50">
                            <td className="td"><Link href={`/people/employees/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.full_name}</Link><br /><span className="text-xs text-slate-500">{e.employee_no}</span></td>
                            <td className="td">{e.company_name}<br /><span className="text-xs text-slate-500">{[e.department_name, e.workplace_name].filter(Boolean).join(' - ')}</span></td>
                            <td className="td">{e.job_position}</td>
                            <td className="td whitespace-nowrap">{ASSIGNMENT_TYPES[e.assignment_type]?.label}</td>
                            <td className="td whitespace-nowrap">{fmtDate(e.assignment_start)}</td>
                            <td className="td whitespace-nowrap">{e.assignment_end ? fmtDate(e.assignment_end) : 'Ongoing'}{e.ending_soon && <Badge tone="amber" className="ml-1">Soon</Badge>}{e.assignment_overdue && <Badge tone="red" className="ml-1">Review</Badge>}</td>
                            <td className="td"><AvailabilityBadge value={e.availability_status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pager page={page} pageSize={PAGE} total={cur.length} onChange={setPage} />
                </>
              )}
            </>
          )}

          {tab === 'awaiting' && (q.data.wait.length === 0 ? <Empty title="Everyone is deployed" hint="Employees without a current assignment appear here." /> : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {q.data.wait.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
                  <div><Link href={`/people/employees/${e.id}`} className="font-medium hover:underline">{e.full_name}</Link> <span className="text-sm text-slate-500">{e.employee_no}</span></div>
                  {e.employment_status === 'suspended' ? <Badge tone="rose">Suspended - cannot be deployed</Badge> : <LinkButton href={`/deployments/new?employee=${e.id}`} small>Assign</LinkButton>}
                </li>
              ))}
            </ul>
          ))}

          {tab === 'transfers' && (q.data.trs.length === 0 ? <Empty title="No transfers yet" /> : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {q.data.trs.map((x) => (
                <li key={x.id} className="p-3.5 text-sm">
                  <p><Link href={`/people/employees/${x.employee.id}`} className="font-medium text-brand-700 hover:underline">{x.employee.candidate.full_name}</Link> <span className="text-slate-500">{x.employee.employee_no} - {fmtDate(x.effective_date)}</span></p>
                  <p className="text-slate-600">{x.from_dep.company.name} ({x.from_dep.job_position}) &rarr; {x.to_dep.company.name} ({x.to_dep.job_position})</p>
                  <p className="text-xs text-slate-500">{x.reason}{x.notes ? ` - ${x.notes}` : ''} - authorised by {x.by?.full_name ?? 'unknown'}</p>
                </li>
              ))}
            </ul>
          ))}

          {tab === 'past' && (q.data.past.length === 0 ? <Empty title="No past assignments" /> : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {q.data.past.map((d) => (
                <li key={d.id} className="p-3.5 text-sm">
                  <p><Link href={`/people/employees/${d.employee.id}`} className="font-medium text-brand-700 hover:underline">{d.employee.candidate.full_name}</Link> <span className="text-slate-500">{d.employee.employee_no}</span></p>
                  <p className="text-slate-600">{d.company.name}{d.department ? ` / ${d.department.name}` : ''} - {d.job_position} ({ASSIGNMENT_TYPES[d.assignment_type]?.label})</p>
                  <p className="text-xs text-slate-500">{fmtDate(d.start_date)} to {fmtDate(d.ended_on)}{d.end_reason ? ` - ${d.end_reason}` : ''}</p>
                </li>
              ))}
            </ul>
          ))}
        </>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Deployments /></Suspense>;
}

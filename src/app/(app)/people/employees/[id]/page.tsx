'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { ASSIGNMENT_TYPES, LEAVE_KINDS } from '@/lib/constants';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Tabs } from '@/components/ui';
import { ApprovalBadge, AvailabilityBadge, EmploymentBadge, SuspensionBadge, VerifiedTag } from '@/components/badges';
import { IdStatus } from '@/components/id-photo';
import { DL, DocumentsPanel, PhoneLink, Timeline, type PickedEmployee } from '@/components/common';
import { AvailabilityModal, EndAssignmentModal, LeaveModal, SuspensionModal } from '@/components/employee-actions';

type Ov = PickedEmployee & {
  candidate_id: string; start_date: string; phone: string; alt_phone: string | null; email: string | null; gender: string | null;
  district: string | null; town: string | null; address: string | null; company_id: string | null; department_name: string | null;
  workplace_name: string | null; assignment_type: string | null; assignment_start: string | null; assignment_end: string | null;
  working_schedule: string | null; report_at: string | null; supervisor_name: string | null; supervisor_phone: string | null;
  verification: string | null; availability_reason: string | null; expected_return: string | null; availability_recorded_at: string | null;
  availability_approval: string | null; return_overdue: boolean; ending_soon: boolean;
};

export default function EmployeeProfile() {
  const { id } = useParams<{ id: string }>();
  const { isManagement } = useAuth();
  const [tab, setTab] = useState('overview');
  const [modal, setModal] = useState<null | 'avail' | 'leave' | 'susp' | 'end'>(null);

  const q = useQuery(async () => {
    const ov = await supabase.from('employee_overview').select('*').eq('id', id).maybeSingle();
    if (ov.error) throw ov.error;
    if (!ov.data) return null;
    const o = ov.data as Ov;
    const [quals, apps, deps, trs, av, leaves, susps] = await Promise.all([
      supabase.from('qualifications').select('*').eq('candidate_id', o.candidate_id).order('created_at'),
      supabase.from('applications').select('id, application_no, position, applied_on').eq('candidate_id', o.candidate_id).order('applied_on', { ascending: false }),
      supabase.from('deployments').select('*, company:company_id(name), department:department_id(name), workplace:workplace_id(name)').eq('employee_id', id).order('start_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('transfers').select('*, by:authorised_by(full_name)').eq('employee_id', id).order('effective_date', { ascending: false }),
      supabase.from('availability_records').select('*, company:company_id(name), by:recorded_by(full_name)').eq('employee_id', id).order('recorded_at', { ascending: false }).limit(100),
      supabase.from('leave_records').select('*, by:recorded_by(full_name)').eq('employee_id', id).order('start_date', { ascending: false }),
      supabase.from('suspensions').select('*').eq('employee_id', id).order('start_date', { ascending: false }),
    ]);
    for (const r of [quals, apps, deps, trs, av, leaves, susps]) if (r.error) throw r.error;
    return {
      o, quals: quals.data ?? [], apps: apps.data ?? [], deps: deps.data ?? [], trs: trs.data ?? [],
      av: av.data ?? [], leaves: leaves.data ?? [], susps: susps.data ?? [],
    } as {
      o: Ov; quals: { id: string; kind: string; title: string; institution: string | null; period: string | null }[];
      apps: { id: string; application_no: string; position: string; applied_on: string }[];
      deps: { id: string; job_position: string; assignment_type: string; start_date: string; end_date: string | null; status: string; ended_on: string | null; end_reason: string | null; company: { name: string } | null; department: { name: string } | null; workplace: { name: string } | null; instructions: string | null }[];
      trs: { id: string; effective_date: string; reason: string; notes: string | null; from_deployment_id: string; to_deployment_id: string; by: { full_name: string } | null }[];
      av: { id: string; status: string; verification: string; reason: string | null; expected_return: string | null; recorded_at: string; notes: string | null; approval_status: string; company: { name: string } | null; by: { full_name: string } | null }[];
      leaves: { id: string; kind: string; reason: string | null; start_date: string; expected_end_date: string | null; actual_return_date: string | null; status: string; approval_status: string; notes: string | null; decision_note: string | null }[];
      susps: { id: string; reason: string; start_date: string; expected_end_date: string | null; actual_end_date: string | null; status: string; decision_note: string | null }[];
    };
  }, [id]);

  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <ErrorBox message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Empty title="Employee not found" />;
  const { o, quals, apps, deps, trs, av, leaves, susps } = q.data;
  const deployed = !!o.deployment_id;
  const suspended = o.employment_status === 'suspended';
  const depLabel = (depId: string) => {
    const d = deps.find((x) => x.id === depId);
    return d ? `${d.company?.name ?? ''}${d.department ? ' / ' + d.department.name : ''} (${d.job_position})` : '';
  };
  const emp: PickedEmployee = o;

  return (
    <div>
      <PageHeader
        title={o.full_name}
        subtitle={`${o.employee_no} - employed since ${fmtDate(o.start_date)}`}
        actions={<><EmploymentBadge value={o.employment_status} /><AvailabilityBadge value={o.availability_status} /></>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PhoneLink phone={o.phone} />
        {o.alt_phone && <PhoneLink phone={o.alt_phone} />}
        <IdStatus candidateId={o.candidate_id} />
        <span className="flex-1" />
        <Link href={`/communication/queries?new=${o.candidate_id}`} className="btn-secondary btn-sm">Raise query</Link>
        {!deployed && !suspended && o.employment_status !== 'ended' && <Link href={`/deployments/new?employee=${o.id}`} className="btn-primary btn-sm">Assign to client</Link>}
        {deployed && !suspended && <Link href={`/deployments/transfer?employee=${o.id}`} className="btn-primary btn-sm">Transfer</Link>}
        {deployed && <Button small variant="secondary" onClick={() => setModal('end')}>End assignment</Button>}
        {deployed && !suspended && <Button small variant="secondary" onClick={() => setModal('avail')}>Record availability</Button>}
        {!suspended && <Button small variant="secondary" onClick={() => setModal('leave')}>Leave / excuse</Button>}
        {o.employment_status === 'active' && <Button small variant="secondary" onClick={() => setModal('susp')}>{isManagement ? 'Suspend' : 'Request suspension'}</Button>}
        <Link href={`/people/candidates/${o.candidate_id}`} className="btn-ghost btn-sm">Original candidate profile</Link>
      </div>

      {(o.return_overdue || o.ending_soon) && (
        <div className="mb-4 space-y-2">
          {o.return_overdue && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Expected return date ({fmtDate(o.expected_return)}) has passed. Update the availability.</p>}
          {o.ending_soon && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The current assignment ends on {fmtDate(o.assignment_end)}.</p>}
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'movement', label: 'Movement history', count: deps.length },
          { key: 'availability', label: 'Availability history', count: av.length },
          { key: 'admin', label: 'Leave & suspensions', count: leaves.length + susps.length },
          { key: 'documents', label: 'Documents' },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Current assignment">
            {!deployed ? (
              <Empty title="Not currently deployed" hint="Assign this employee to a client company to place them on a workforce register." />
            ) : (
              <DL
                items={[
                  ['Client company', <Link key="c" href={`/companies/${o.company_id}`} className="font-medium text-brand-700 hover:underline">{o.company_name}</Link>],
                  ['Department', o.department_name], ['Job position', o.job_position], ['Workplace', o.workplace_name],
                  ['Assignment type', o.assignment_type ? ASSIGNMENT_TYPES[o.assignment_type]?.label : null],
                  ['Start date', fmtDate(o.assignment_start)], ['End date', o.assignment_end ? fmtDate(o.assignment_end) : 'Ongoing'],
                  ['Reporting date & time', o.report_at ? fmtDateTime(o.report_at) : null], ['Working schedule', o.working_schedule],
                  ['Supervisor / contact', o.supervisor_name ? <span key="s">{o.supervisor_name} {o.supervisor_phone && <PhoneLink phone={o.supervisor_phone} whatsapp={false} />}</span> : null],
                ]}
              />
            )}
          </Card>
          <Card title="Availability now">
            <DL
              items={[
                ['Status', <span key="a" className="flex items-center gap-2"><AvailabilityBadge value={o.availability_status} /><VerifiedTag value={o.verification} /></span>],
                ['Recorded', o.availability_recorded_at ? fmtDateTime(o.availability_recorded_at) : null],
                ['Reason', o.availability_reason], ['Expected return', o.expected_return ? fmtDate(o.expected_return) : null],
                ['Approval', o.availability_approval && o.availability_approval !== 'not_required' ? <ApprovalBadge key="p" value={o.availability_approval} /> : null],
              ]}
            />
          </Card>
          <Card title="Personal and contact details">
            <DL items={[['Gender', o.gender], ['Email', o.email], ['District', o.district], ['Town / area', o.town], ['Address', o.address]]} />
          </Card>
          <Card title="Qualifications and experience">
            {quals.length === 0 ? <p className="text-sm text-slate-500">None recorded.</p> : (
              <ul className="space-y-1.5 text-sm">
                {quals.map((x) => (
                  <li key={x.id}>
                    <Badge className="mr-2">{x.kind === 'experience' ? 'Experience' : x.kind === 'academic' ? 'Academic' : 'Professional'}</Badge>
                    <strong>{x.title}</strong>{x.institution ? ` - ${x.institution}` : ''}{x.period ? ` (${x.period})` : ''}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Original applications" className="lg:col-span-2">
            <ul className="divide-y divide-slate-100 text-sm">
              {apps.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span><strong>{a.position}</strong> <span className="text-slate-500">{a.application_no}</span></span>
                  <span className="text-slate-500">Applied {fmtDate(a.applied_on)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {tab === 'movement' && (
        <div className="space-y-4">
          <Card title="Assignments (newest first)">
            {deps.length === 0 ? <Empty title="No assignments yet" /> : (
              <Timeline
                items={deps.map((d) => ({
                  id: d.id,
                  when: d.start_date,
                  title: (
                    <span className="flex flex-wrap items-center gap-2">
                      {d.company?.name}{d.department ? ` / ${d.department.name}` : ''} - {d.job_position}
                      <Badge tone={d.status === 'active' ? 'green' : 'slate'}>{d.status === 'active' ? 'Current' : 'Ended'}</Badge>
                    </span>
                  ),
                  detail: (
                    <span>
                      {ASSIGNMENT_TYPES[d.assignment_type]?.label}{d.workplace ? ` at ${d.workplace.name}` : ''}. {fmtDate(d.start_date)} to{' '}
                      {d.status === 'ended' ? fmtDate(d.ended_on) : d.end_date ? fmtDate(d.end_date) + ' (planned)' : 'ongoing'}
                      {d.end_reason ? `. ${d.end_reason}` : ''}
                    </span>
                  ),
                }))}
              />
            )}
          </Card>
          <Card title="Transfers">
            {trs.length === 0 ? <p className="text-sm text-slate-500">No transfers.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {trs.map((t) => (
                  <li key={t.id} className="py-2.5">
                    <p className="font-medium">{fmtDate(t.effective_date)} - {t.reason}</p>
                    <p className="text-slate-600">From: {depLabel(t.from_deployment_id)}</p>
                    <p className="text-slate-600">To: {depLabel(t.to_deployment_id)}</p>
                    <p className="text-xs text-slate-500">{t.notes ? t.notes + ' - ' : ''}Authorised by {t.by?.full_name ?? 'unknown'}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === 'availability' && (
        <Card title="Availability history">
          <Timeline
            items={av.map((a) => ({
              id: a.id, when: a.recorded_at,
              title: <span className="flex flex-wrap items-center gap-2"><AvailabilityBadge value={a.status} /><VerifiedTag value={a.verification} />{a.company?.name && <span className="text-xs font-normal text-slate-500">{a.company.name}</span>}</span>,
              detail: <span>{[a.reason, a.expected_return ? `back ${fmtDate(a.expected_return)}` : null, a.notes].filter(Boolean).join(' - ')} <span className="text-xs text-slate-500">by {a.by?.full_name ?? 'system'}</span></span>,
            }))}
          />
        </Card>
      )}

      {tab === 'admin' && (
        <div className="space-y-4">
          <Card title="Leave, excuses and absences">
            {leaves.length === 0 ? <p className="text-sm text-slate-500">None recorded.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {leaves.map((l) => (
                  <li key={l.id} className="py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{LEAVE_KINDS[l.kind]}</strong>
                      <ApprovalBadge value={l.approval_status} />
                      <Badge tone={l.status === 'open' ? 'amber' : 'slate'}>{l.status === 'open' ? 'Open' : l.status === 'closed' ? 'Closed' : 'Rejected'}</Badge>
                    </div>
                    <p className="text-slate-600">
                      {fmtDate(l.start_date)} to {l.actual_return_date ? `returned ${fmtDate(l.actual_return_date)}` : l.expected_end_date ? `${fmtDate(l.expected_end_date)} (expected)` : 'open ended'}
                      {l.reason ? ` - ${l.reason}` : ''}
                    </p>
                    {l.decision_note && <p className="text-xs text-slate-500">Decision: {l.decision_note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Formal suspensions">
            {susps.length === 0 ? <p className="text-sm text-slate-500">None recorded.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {susps.map((s) => (
                  <li key={s.id} className="py-2.5">
                    <div className="flex flex-wrap items-center gap-2"><SuspensionBadge value={s.status} /><strong>{s.reason}</strong></div>
                    <p className="text-slate-600">{fmtDate(s.start_date)} to {s.actual_end_date ? fmtDate(s.actual_end_date) : s.expected_end_date ? `${fmtDate(s.expected_end_date)} (expected)` : 'open ended'}</p>
                    {s.decision_note && <p className="text-xs text-slate-500">Decision: {s.decision_note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === 'documents' && (
        <Card><DocumentsPanel owner={{ employee_id: o.id }} title="Employment documents" /></Card>
      )}

      <AvailabilityModal open={modal === 'avail'} employee={emp} onClose={() => setModal(null)} onSaved={q.reload} />
      <LeaveModal open={modal === 'leave'} employee={emp} onClose={() => setModal(null)} onSaved={q.reload} />
      <SuspensionModal open={modal === 'susp'} employee={emp} onClose={() => setModal(null)} onSaved={q.reload} />
      <EndAssignmentModal open={modal === 'end'} employee={emp} onClose={() => setModal(null)} onSaved={q.reload} />
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { LEAVE_KINDS } from '@/lib/constants';
import { errMsg, fmtDate, isPast } from '@/lib/utils';
import { Badge, Button, Empty, ErrorBox, Loading, Modal, PageHeader, Tabs, Field, Input, Textarea, useToast } from '@/components/ui';
import { ApprovalBadge } from '@/components/badges';
import { LeaveModal } from '@/components/employee-actions';
import { DocumentsPanel } from '@/components/common';

type L = {
  id: string; kind: string; reason: string | null; start_date: string; expected_end_date: string | null; actual_return_date: string | null;
  status: string; approval_status: string; notes: string | null; decision_note: string | null;
  employee: { id: string; employee_no: string; candidate: { full_name: string } };
};

export default function LeavePage() {
  const toast = useToast();
  const { isManagement } = useAuth();
  const [tab, setTab] = useState('open');
  const [add, setAdd] = useState(false);
  const [closing, setClosing] = useState<L | null>(null);
  const [date, setDate] = useState('');
  const [deciding, setDeciding] = useState<{ l: L; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [docsFor, setDocsFor] = useState<L | null>(null);

  const q = useQuery(async () => {
    const { data, error } = await supabase
      .from('leave_records')
      .select('*, employee:employee_id(id, employee_no, candidate:candidate_id(full_name))')
      .order('start_date', { ascending: false })
      .limit(300);
    if (error) throw error;
    return data as unknown as L[];
  });

  const rows = (q.data ?? []).filter((l) => (tab === 'open' ? l.status === 'open' : tab === 'pending' ? l.approval_status === 'pending' : tab === 'closed' ? l.status !== 'open' : true));
  const count = (f: (l: L) => boolean) => (q.data ?? []).filter(f).length;

  const close = async () => {
    if (!closing) return;
    const { error } = await supabase.rpc('close_leave', { p_leave: closing.id, p_return_date: date || null });
    if (error) return toast.error(errMsg(error));
    toast.success('Employee restored to available');
    setClosing(null);
    q.reload();
  };
  const decide = async () => {
    if (!deciding) return;
    const { error } = await supabase.rpc('approve_leave', { p_leave: deciding.l.id, p_approve: deciding.approve, p_note: note });
    if (error) return toast.error(errMsg(error));
    toast.success(deciding.approve ? 'Approved' : 'Rejected');
    setDeciding(null);
    setNote('');
    q.reload();
  };

  return (
    <div>
      <PageHeader
        title="Leave, excuses and absences"
        subtitle="Approved leave, excused absence, temporary unavailability, medical-related absence and absence without notice. None of these suspend an employee."
        actions={<Button onClick={() => setAdd(true)}>Record leave / excuse</Button>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'open', label: 'Open', count: count((l) => l.status === 'open') },
        { key: 'pending', label: 'Awaiting approval', count: count((l) => l.approval_status === 'pending') },
        { key: 'closed', label: 'Closed / rejected', count: count((l) => l.status !== 'open') },
        { key: 'all', label: 'All' },
      ]} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : rows.length === 0 ? <Empty title="Nothing to show" hint="Records appear here when leave or an excused absence is recorded." /> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.map((l) => {
            const overdue = l.status === 'open' && l.expected_end_date && isPast(l.expected_end_date);
            return (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
                <div className="min-w-0">
                  <Link href={`/people/employees/${l.employee.id}`} className="font-medium hover:text-brand-700 hover:underline">{l.employee.candidate.full_name}</Link>{' '}
                  <span className="text-sm text-slate-500">{l.employee.employee_no}</span>
                  <p className="text-sm text-slate-800">{LEAVE_KINDS[l.kind]}{l.kind !== 'medical' && l.reason ? ` - ${l.reason}` : ''}</p>
                  <p className="text-sm text-slate-500">
                    {fmtDate(l.start_date)} to {l.actual_return_date ? `returned ${fmtDate(l.actual_return_date)}` : l.expected_end_date ? `${fmtDate(l.expected_end_date)} (expected)` : 'open ended'}
                  </p>
                  {l.decision_note && <p className="text-xs text-slate-500">Decision: {l.decision_note}</p>}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex gap-1.5"><ApprovalBadge value={l.approval_status} /><Badge tone={l.status === 'open' ? 'amber' : 'slate'}>{l.status === 'open' ? 'Open' : l.status === 'closed' ? 'Closed' : 'Rejected'}</Badge></div>
                  {overdue && <Badge tone="red">Return overdue</Badge>}
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <Button small variant="ghost" onClick={() => setDocsFor(l)}>Documents</Button>
                    {isManagement && l.approval_status === 'pending' && (<>
                      <Button small onClick={() => { setDeciding({ l, approve: true }); setNote(''); }}>Approve</Button>
                      <Button small variant="danger" onClick={() => { setDeciding({ l, approve: false }); setNote(''); }}>Reject</Button>
                    </>)}
                    {l.status === 'open' && <Button small variant="secondary" onClick={() => { setClosing(l); setDate(''); }}>Employee returned</Button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <LeaveModal open={add} onClose={() => setAdd(false)} onSaved={q.reload} />
      <Modal open={!!closing} title="Employee returned" onClose={() => setClosing(null)} footer={<><Button variant="secondary" onClick={() => setClosing(null)}>Cancel</Button><Button onClick={close}>Restore to available</Button></>}>
        <p className="mb-3 text-sm text-slate-600">{closing?.employee.candidate.full_name} will be marked available and this record will be closed.</p>
        <Field label="Actual return date" hint="Leave empty for today."><Input type="date" min={closing?.start_date} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!deciding} title={deciding?.approve ? 'Approve request' : 'Reject request'} onClose={() => setDeciding(null)} footer={<><Button variant="secondary" onClick={() => setDeciding(null)}>Cancel</Button><Button variant={deciding?.approve ? 'primary' : 'danger'} onClick={decide}>{deciding?.approve ? 'Approve' : 'Reject'}</Button></>}>
        <Field label="Decision note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!docsFor} title="Supporting documents" onClose={() => setDocsFor(null)} wide>
        {docsFor && <DocumentsPanel owner={{ employee_id: docsFor.employee.id, leave_id: docsFor.id }} title="Documents for this record" />}
      </Modal>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { errMsg, fmtDate } from '@/lib/utils';
import { Button, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Tabs, Textarea, useToast } from '@/components/ui';
import { SuspensionBadge } from '@/components/badges';
import { SuspensionModal } from '@/components/employee-actions';

type S = {
  id: string; reason: string; start_date: string; expected_end_date: string | null; actual_end_date: string | null; status: string;
  decision_note: string | null; notes: string | null;
  employee: { id: string; employee_no: string; candidate: { full_name: string } };
  requester: { full_name: string } | null; decider: { full_name: string } | null;
};

export default function Suspensions() {
  const toast = useToast();
  const { isManagement } = useAuth();
  const [tab, setTab] = useState('active');
  const [add, setAdd] = useState(false);
  const [act, setAct] = useState<{ s: S; kind: 'approve' | 'reject' | 'lift' } | null>(null);
  const [note, setNote] = useState('');

  const q = useQuery(async () => {
    const { data, error } = await supabase
      .from('suspensions')
      .select('*, employee:employee_id(id, employee_no, candidate:candidate_id(full_name)), requester:requested_by(full_name), decider:decided_by(full_name)')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    return data as unknown as S[];
  });

  const rows = (q.data ?? []).filter((s) => (tab === 'active' ? s.status === 'active' : tab === 'pending' ? s.status === 'pending' : tab === 'history' ? ['lifted', 'rejected'].includes(s.status) : true));
  const n = (st: string[]) => (q.data ?? []).filter((s) => st.includes(s.status)).length;

  const run = async () => {
    if (!act) return;
    const { s, kind } = act;
    const { error } = kind === 'lift'
      ? await supabase.rpc('lift_suspension', { p_susp: s.id, p_note: note })
      : await supabase.rpc('decide_suspension', { p_susp: s.id, p_approve: kind === 'approve', p_note: note });
    if (error) return toast.error(errMsg(error));
    toast.success(kind === 'lift' ? 'Suspension lifted. The employee is active again.' : kind === 'approve' ? 'Suspension approved' : 'Request rejected');
    setAct(null);
    setNote('');
    q.reload();
  };

  return (
    <div>
      <PageHeader
        title="Formal suspensions"
        subtitle="Suspension is a separate, authorised action. It is never applied automatically for absence. HR officers request it; management decides."
        actions={<Button onClick={() => setAdd(true)}>{isManagement ? 'Suspend employee' : 'Request suspension'}</Button>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'active', label: 'Active', count: n(['active']) }, { key: 'pending', label: 'Awaiting decision', count: n(['pending']) },
        { key: 'history', label: 'Lifted / rejected', count: n(['lifted', 'rejected']) }, { key: 'all', label: 'All' },
      ]} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : rows.length === 0 ? <Empty title="No suspensions in this view" /> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
              <div className="min-w-0">
                <Link href={`/people/employees/${s.employee.id}`} className="font-medium hover:text-brand-700 hover:underline">{s.employee.candidate.full_name}</Link>{' '}
                <span className="text-sm text-slate-500">{s.employee.employee_no}</span>
                <p className="text-sm text-slate-800">{s.reason}</p>
                <p className="text-sm text-slate-500">{fmtDate(s.start_date)} to {s.actual_end_date ? fmtDate(s.actual_end_date) : s.expected_end_date ? `${fmtDate(s.expected_end_date)} (expected)` : 'open ended'}</p>
                <p className="text-xs text-slate-500">
                  Requested by {s.requester?.full_name ?? 'unknown'}{s.decider ? ` - decided by ${s.decider.full_name}` : ''}{s.decision_note ? ` - ${s.decision_note}` : ''}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <SuspensionBadge value={s.status} />
                {isManagement && s.status === 'pending' && (
                  <div className="flex gap-1.5"><Button small onClick={() => { setAct({ s, kind: 'approve' }); setNote(''); }}>Approve</Button><Button small variant="danger" onClick={() => { setAct({ s, kind: 'reject' }); setNote(''); }}>Reject</Button></div>
                )}
                {isManagement && s.status === 'active' && <Button small variant="secondary" onClick={() => { setAct({ s, kind: 'lift' }); setNote(''); }}>Lift suspension</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <SuspensionModal open={add} onClose={() => setAdd(false)} onSaved={q.reload} />
      <Modal
        open={!!act}
        title={act?.kind === 'lift' ? 'Lift suspension' : act?.kind === 'approve' ? 'Approve suspension' : 'Reject suspension request'}
        onClose={() => setAct(null)}
        footer={<><Button variant="secondary" onClick={() => setAct(null)}>Cancel</Button><Button variant={act?.kind === 'reject' ? 'danger' : 'primary'} onClick={run}>Confirm</Button></>}
      >
        <p className="mb-3 text-sm text-slate-600">
          {act?.kind === 'lift' ? 'The employee becomes active again. If they have a current assignment they are marked available.' : act?.kind === 'approve' ? 'The employee is suspended immediately.' : 'The employee stays active.'}
        </p>
        <Field label="Decision note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

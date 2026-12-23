'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { LEAVE_KINDS } from '@/lib/constants';
import { errMsg, fmtDate } from '@/lib/utils';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Textarea, useToast } from '@/components/ui';

type Emp = { id: string; employee_no: string; candidate: { full_name: string } };
type Item =
  | { type: 'leave'; id: string; emp: Emp; title: string; detail: string }
  | { type: 'susp'; id: string; emp: Emp; title: string; detail: string };

export default function Approvals() {
  const { isManagement } = useAuth();
  const toast = useToast();
  const [act, setAct] = useState<{ item: Item; approve: boolean } | null>(null);
  const [note, setNote] = useState('');

  const q = useQuery(async () => {
    const [l, s] = await Promise.all([
      supabase.from('leave_records').select('id, kind, reason, start_date, expected_end_date, employee:employee_id(id, employee_no, candidate:candidate_id(full_name))').eq('approval_status', 'pending').eq('status', 'open'),
      supabase.from('suspensions').select('id, reason, start_date, expected_end_date, employee:employee_id(id, employee_no, candidate:candidate_id(full_name))').eq('status', 'pending'),
    ]);
    if (l.error) throw l.error;
    if (s.error) throw s.error;
    const items: Item[] = [
      ...((l.data ?? []) as unknown as { id: string; kind: string; reason: string | null; start_date: string; expected_end_date: string | null; employee: Emp }[]).map((x): Item => ({
        type: 'leave', id: x.id, emp: x.employee, title: LEAVE_KINDS[x.kind],
        detail: `${fmtDate(x.start_date)}${x.expected_end_date ? ' to ' + fmtDate(x.expected_end_date) : ''}${x.kind !== 'medical' && x.reason ? ' - ' + x.reason : ''}`,
      })),
      ...((s.data ?? []) as unknown as { id: string; reason: string; start_date: string; expected_end_date: string | null; employee: Emp }[]).map((x): Item => ({
        type: 'susp', id: x.id, emp: x.employee, title: 'Formal suspension request',
        detail: `${fmtDate(x.start_date)}${x.expected_end_date ? ' to ' + fmtDate(x.expected_end_date) : ''} - ${x.reason}`,
      })),
    ];
    return items;
  });

  const decide = async () => {
    if (!act) return;
    const { item, approve } = act;
    const { error } = item.type === 'leave'
      ? await supabase.rpc('approve_leave', { p_leave: item.id, p_approve: approve, p_note: note })
      : await supabase.rpc('decide_suspension', { p_susp: item.id, p_approve: approve, p_note: note });
    if (error) return toast.error(errMsg(error));
    toast.success(approve ? 'Approved' : 'Rejected');
    setAct(null);
    setNote('');
    q.reload();
  };

  return (
    <div>
      <PageHeader title="Approvals" subtitle="Leave, excuses, medical absences and formal suspensions need a management decision." />
      {!isManagement && (
        <p className="mb-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
          Only management can approve or reject. You can see what is waiting.
        </p>
      )}
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty title="Nothing waiting for approval" />
      ) : (
        <div className="space-y-3">
          {q.data.map((i) => (
            <Card key={`${i.type}-${i.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={i.type === 'susp' ? 'rose' : 'amber'}>{i.title}</Badge>
                  </div>
                  <p className="mt-1">
                    <Link href={`/people/employees/${i.emp.id}`} className="font-medium hover:underline">{i.emp.candidate.full_name}</Link>{' '}
                    <span className="text-sm text-slate-500">{i.emp.employee_no}</span>
                  </p>
                  <p className="text-sm text-slate-600">{i.detail}</p>
                </div>
                {isManagement && (
                  <div className="flex gap-2">
                    <Button small onClick={() => { setAct({ item: i, approve: true }); setNote(''); }}>Approve</Button>
                    <Button small variant="danger" onClick={() => { setAct({ item: i, approve: false }); setNote(''); }}>Reject</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!act} title={act?.approve ? 'Approve' : 'Reject'} onClose={() => setAct(null)} footer={<><Button variant="secondary" onClick={() => setAct(null)}>Cancel</Button><Button variant={act?.approve ? 'primary' : 'danger'} onClick={decide}>Confirm</Button></>}>
        <Field label="Decision note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

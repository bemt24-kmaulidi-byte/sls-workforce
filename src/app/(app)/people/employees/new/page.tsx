'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { errMsg, fmtDate, todayISO } from '@/lib/utils';
import { Button, Empty, ErrorBox, Field, Input, LinkButton, Loading, Modal, PageHeader, useToast } from '@/components/ui';
import { PhoneLink } from '@/components/common';

type Sel = { id: string; full_name: string; phone: string; latest_position: string | null; town: string | null; district: string | null; last_interview_date: string | null };

export default function RegisterEmployee() {
  const router = useRouter();
  const toast = useToast();
  const [pick, setPick] = useState<Sel | null>(null);
  const [start, setStart] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const q = useQuery(async () => {
    const { data, error } = await supabase
      .from('candidate_overview')
      .select('id, full_name, phone, latest_position, town, district, last_interview_date')
      .eq('status', 'selected')
      .order('full_name');
    if (error) throw error;
    return (data ?? []) as Sel[];
  });

  const go = async () => {
    if (!pick) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('convert_candidate_to_employee', { p_candidate: pick.id, p_start_date: start });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Employee registered');
    router.push(`/people/employees/${data}`);
  };

  return (
    <div>
      <PageHeader
        title="Register employee"
        subtitle="Employees are created from successful candidates, so nothing has to be typed twice. Candidates with the status Selected are listed here."
        actions={<LinkButton href="/people" variant="secondary">Back to People</LinkButton>}
      />
      {q.loading && !q.data ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox message={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <Empty
          title="No selected candidates waiting"
          hint="Open a candidate and change their status to Selected, then come back here to register them as an employee."
          action={<LinkButton href="/people">Find a candidate</LinkButton>}
        />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {q.data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div>
                <Link href={`/people/candidates/${c.id}`} className="font-medium text-slate-900 hover:underline">{c.full_name}</Link>
                <p className="text-sm text-slate-500">
                  {c.latest_position ?? '-'} - {[c.town, c.district].filter(Boolean).join(', ') || 'No location'}
                  {c.last_interview_date ? ` - interviewed ${fmtDate(c.last_interview_date)}` : ''}
                </p>
                <PhoneLink phone={c.phone} />
              </div>
              <Button onClick={() => { setPick(c); setStart(todayISO()); setErr(null); }}>Register as employee</Button>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={!!pick} title={`Register ${pick?.full_name ?? ''}`} onClose={() => setPick(null)}
        footer={<><Button variant="secondary" onClick={() => setPick(null)}>Cancel</Button><Button loading={busy} onClick={go}>Register employee</Button></>}
      >
        <p className="mb-3 text-sm text-slate-600">A permanent employee ID will be generated. The candidate profile stays linked to the employee record.</p>
        <Field label="Employment start date"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        {err && <p className="mt-2 text-sm text-red-600" role="alert">{err}</p>}
      </Modal>
    </div>
  );
}

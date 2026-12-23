'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { unwrap, useQuery } from '@/lib/hooks';
import { CALL_OUTCOMES, OPEN_QUERY_STATUSES, QUERY_STATUS } from '@/lib/constants';
import { addDays, errMsg, fmtDate, fmtDateTime, todayISO } from '@/lib/utils';
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, PageHeader, Select, Textarea, useToast } from '@/components/ui';
import { QueryPriorityBadge, QueryStatusBadge } from '@/components/badges';
import { DL, PhoneLink } from '@/components/common';

type Q = {
  id: string; reference: string; subject: string; description: string | null; category: string; priority: string; status: string;
  raised_on: string; next_follow_up: string | null; resolved_at: string | null; resolution: string | null; assigned_to: string | null;
  candidates: { id: string; full_name: string; phone: string; alt_phone: string | null } | null;
  employees: { id: string; employee_no: string } | null;
  assignee: { full_name: string } | null;
};
type U = { id: string; kind: string; note: string | null; status_after: string | null; contact_outcome: string | null; created_at: string; author: { full_name: string } | null };

const KIND: Record<string, string> = {
  opened: 'Query logged', note: 'Note added', follow_up: 'Follow-up made', status_change: 'Status changed', resolved: 'Resolved', reopened: 'Reopened',
};

export default function QueryDetail() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [outcome, setOutcome] = useState('');
  const [follow, setFollow] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, loading, error, reload } = useQuery(async () => {
    const q = (await unwrap(
      supabase
        .from('queries')
        .select('*, candidates(id, full_name, phone, alt_phone), employees(id, employee_no), assignee:profiles!queries_assigned_to_fkey(full_name)')
        .eq('id', id)
        .single(),
    )) as unknown as Q;
    const u = (await unwrap(
      supabase.from('query_updates').select('*, author:profiles!query_updates_created_by_fkey(full_name)').eq('query_id', id).order('created_at', { ascending: false }),
    )) as unknown as U[];
    return { q, u };
  }, [id]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const { q, u } = data;
  const isOpen = OPEN_QUERY_STATUSES.includes(q.status);
  const overdue = isOpen && q.next_follow_up && q.next_follow_up < todayISO();

  const send = async (e: FormEvent, forceStatus?: string) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { error: er } = await supabase.rpc('update_query', {
      p_query: q.id, p_note: note, p_status: forceStatus ?? (status || (isOpen ? '' : 'open')), p_next_follow_up: follow || null, p_contact_outcome: outcome || null,
    });
    setBusy(false);
    if (er) return setErr(errMsg(er));
    toast.success(forceStatus === 'resolved' ? 'Query resolved' : 'Saved');
    setNote(''); setStatus(''); setOutcome(''); setFollow('');
    reload();
  };

  return (
    <div className="space-y-4">
      <Link href="/communication/queries" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> All queries</Link>
      <PageHeader
        title={q.subject}
        subtitle={`${q.reference} - ${q.category} - raised ${fmtDate(q.raised_on)}`}
        actions={<><QueryPriorityBadge value={q.priority} /><QueryStatusBadge value={q.status} /></>}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title="Details">
            <DL
              items={[
                ['Raised by', q.candidates ? <Link className="text-brand-700 hover:underline" href={q.employees ? `/people/employees/${q.employees.id}` : `/people/candidates/${q.candidates.id}`}>{q.candidates.full_name}{q.employees ? ` (${q.employees.employee_no})` : ''}</Link> : null],
                ['Phone', q.candidates ? <span className="flex gap-3"><PhoneLink phone={q.candidates.phone} />{q.candidates.alt_phone && <PhoneLink phone={q.candidates.alt_phone} />}</span> : null],
                ['Handled by', q.assignee?.full_name],
                ['Next follow-up', q.next_follow_up ? <span className={overdue ? 'font-semibold text-red-700' : ''}>{fmtDate(q.next_follow_up)}{overdue ? ' (overdue)' : ''}</span> : isOpen ? null : 'None, query closed'],
              ]}
            />
            {q.description && <p className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{q.description}</p>}
            {!isOpen && q.resolution && (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <p className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-4 w-4" /> Resolved {fmtDateTime(q.resolved_at)}</p>
                <p className="mt-1 whitespace-pre-wrap">{q.resolution}</p>
              </div>
            )}
          </Card>

          <Card title="History">
            <ol className="relative ml-2 space-y-4 border-l border-slate-200 pl-5">
              {u.map((x) => (
                <li key={x.id} className="relative">
                  <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${x.kind === 'resolved' ? 'bg-emerald-500' : x.kind === 'reopened' ? 'bg-red-500' : 'bg-brand-500'}`} />
                  <p className="text-xs text-slate-500">{fmtDateTime(x.created_at)}{x.author ? ` - ${x.author.full_name}` : ''}</p>
                  <p className="text-sm font-medium text-slate-900">
                    {KIND[x.kind] ?? x.kind}
                    {x.contact_outcome && <span className="ml-2 font-normal text-slate-500">({CALL_OUTCOMES[x.contact_outcome]?.label ?? x.contact_outcome})</span>}
                    {x.kind === 'status_change' && x.status_after && <span className="ml-2 font-normal text-slate-500">to {QUERY_STATUS[x.status_after]?.label}</span>}
                  </p>
                  {x.note && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600">{x.note}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div>
          <Card title={isOpen ? 'Record a follow-up' : 'Reopen this query'} className="lg:sticky lg:top-20">
            <form onSubmit={(e) => send(e)} className="space-y-3" noValidate>
              {err && <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800" role="alert">{err}</div>}
              {isOpen && (
                <Field label="How did you follow up?">
                  <Select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                    <option value="">Just a note</option>
                    {Object.entries(CALL_OUTCOMES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </Select>
                </Field>
              )}
              <Field label={isOpen ? 'What happened?' : 'Why is it being reopened?'}>
                <Textarea phrases="query" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was said or done, and what is still needed" />
              </Field>
              <Field label={isOpen ? 'Status' : 'New status'}>
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">{isOpen ? 'Keep as ' + QUERY_STATUS[q.status].label : 'Choose...'}</option>
                  {Object.entries(QUERY_STATUS).filter(([k]) => OPEN_QUERY_STATUSES.includes(k) && k !== q.status).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
              </Field>
              <Field label="Next follow-up date" hint="Required while the query is open.">
                <div className="flex gap-2">
                  <Input type="date" min={todayISO()} value={follow} onChange={(e) => setFollow(e.target.value)} />
                  <Button type="button" variant="secondary" small onClick={() => setFollow(addDays(todayISO(), 1))}>Tomorrow</Button>
                  <Button type="button" variant="secondary" small onClick={() => setFollow(addDays(todayISO(), 3))}>+3 days</Button>
                </div>
              </Field>
              <Button type="submit" loading={busy} className="w-full">{isOpen ? 'Save follow-up' : 'Reopen query'}</Button>
              {isOpen && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs text-slate-500">Issue sorted? Write how it was resolved in the box above, then:</p>
                  <Button type="button" variant="secondary" className="w-full !border-emerald-300 !text-emerald-800 hover:!bg-emerald-50" loading={busy} onClick={(e) => send(e as unknown as FormEvent, 'resolved')}>
                    <CheckCircle2 className="h-4 w-4" /> Mark as resolved
                  </Button>
                </div>
              )}
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}

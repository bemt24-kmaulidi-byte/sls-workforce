'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { unwrap, useDebounced, useQuery } from '@/lib/hooks';
import { OPEN_QUERY_STATUSES, QUERY_CATEGORIES, QUERY_PRIORITY } from '@/lib/constants';
import { cleanSearch, errMsg, fmtDate, todayISO, addDays } from '@/lib/utils';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Pager, Select, Tabs, Textarea, useToast } from '@/components/ui';
import { QueryPriorityBadge, QueryStatusBadge } from '@/components/badges';
import { PhoneLink } from '@/components/common';

type Q = {
  id: string; reference: string; subject: string; category: string; priority: string; status: string; raised_on: string;
  next_follow_up: string | null; assigned_to: string | null;
  candidates: { id: string; full_name: string; phone: string } | null;
  assignee: { full_name: string } | null;
};
type Person = { id: string; full_name: string; phone: string; employee_no: string | null };
type Staff = { id: string; full_name: string };
const PAGE = 20;

function NewQueryModal({ open, onClose, presetPerson, onCreated }: {
  open: boolean; onClose: () => void; presetPerson: string | null; onCreated: (id: string) => void;
}) {
  const toast = useToast();
  const [text, setText] = useState('');
  const dText = useDebounced(text, 300);
  const [person, setPerson] = useState<Person | null>(null);
  const [results, setResults] = useState<Person[]>([]);
  const [f, setF] = useState({ category: 'General', priority: 'normal', subject: '', description: '', follow: addDays(todayISO(), 1), assigned: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const staff = useQuery(async () => (await unwrap(supabase.from('profiles').select('id, full_name').eq('is_active', true).order('full_name'))) as Staff[], []);

  useEffect(() => {
    if (!presetPerson) return;
    supabase.from('candidate_overview').select('id, full_name, phone, employee_no').eq('id', presetPerson).maybeSingle()
      .then(({ data }) => data && setPerson(data as Person));
  }, [presetPerson]);

  useEffect(() => {
    const t = cleanSearch(dText);
    if (t.length < 2) { setResults([]); return; }
    const digitsOnly = t.replace(/\D/g, '');
    const filter = digitsOnly.length >= 4 ? `full_name.ilike.%${t}%,phone.ilike.%${digitsOnly}%,employee_no.ilike.%${t}%` : `full_name.ilike.%${t}%,employee_no.ilike.%${t}%`;
    supabase.from('candidate_overview').select('id, full_name, phone, employee_no').or(filter).order('full_name').limit(8)
      .then(({ data }) => setResults((data as Person[]) ?? []));
  }, [dText]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!person) return setErr('Choose the person who raised the query.');
    if (f.subject.trim().length < 2) return setErr('Write what the query is about.');
    if (!f.follow) return setErr('Set the date of the first follow-up.');
    setBusy(true);
    const { data, error } = await supabase.rpc('create_query', {
      p_candidate: person.id, p_category: f.category, p_subject: f.subject, p_description: f.description,
      p_priority: f.priority, p_next_follow_up: f.follow, p_assigned_to: f.assigned || null,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Query logged');
    onCreated(data as string);
  };

  return (
    <Modal open={open} onClose={onClose} title="Log a query" wide>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {err && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{err}</div>}
        <Field label="Who raised it?" required>
          {person ? (
            <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
              <span><strong>{person.full_name}</strong> - {person.phone}{person.employee_no ? ` - ${person.employee_no}` : ''}</span>
              <button type="button" className="text-brand-700 hover:underline" onClick={() => { setPerson(null); setText(''); }}>Change</button>
            </div>
          ) : (
            <div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input className="pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, phone or employee ID" autoFocus />
              </div>
              {results.length > 0 && (
                <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {results.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => setPerson(r)}>
                        <span className="font-medium">{r.full_name}</span>
                        <span className="text-slate-500">{r.phone}{r.employee_no ? ` - ${r.employee_no}` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of query">
            <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {QUERY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
              {Object.entries(QUERY_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          <Field label="What is the query about?" required className="sm:col-span-2">
            <Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="e.g. October salary not received" />
          </Field>
          <Field label="Details" className="sm:col-span-2">
            <Textarea phrases="query" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What the person said, dates, amounts, who they spoke to" />
          </Field>
          <Field label="First follow-up date" required hint="The query stays on your list until it is resolved.">
            <Input type="date" min={todayISO()} value={f.follow} onChange={(e) => setF({ ...f, follow: e.target.value })} />
          </Field>
          <Field label="Handled by">
            <Select value={f.assigned} onChange={(e) => setF({ ...f, assigned: e.target.value })}>
              <option value="">Me</option>
              {(staff.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save query</Button>
        </div>
      </form>
    </Modal>
  );
}

function QueriesPage() {
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = useState('open');
  const [text, setText] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(0);
  const [newOpen, setNewOpen] = useState(!!sp.get('new'));
  const dText = useDebounced(text, 300);
  useEffect(() => setPage(0), [tab, dText, priority]);

  const { data, loading, error, reload } = useQuery(async () => {
    let q = supabase
      .from('queries')
      .select('id, reference, subject, category, priority, status, raised_on, next_follow_up, assigned_to, candidates(id, full_name, phone), assignee:profiles!queries_assigned_to_fkey(full_name)', { count: 'exact' })
      .order('next_follow_up', { ascending: true, nullsFirst: false })
      .order('raised_on', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (tab === 'open') q = q.in('status', OPEN_QUERY_STATUSES);
    if (tab === 'due') q = q.in('status', OPEN_QUERY_STATUSES).lte('next_follow_up', todayISO());
    if (tab === 'done') q = q.in('status', ['resolved', 'closed']);
    if (priority) q = q.eq('priority', priority);
    const t = cleanSearch(dText);
    if (t) q = q.or(`subject.ilike.%${t}%,reference.ilike.%${t}%,category.ilike.%${t}%`);
    const res = await q;
    if (res.error) throw res.error;
    return { rows: (res.data ?? []) as unknown as Q[], total: res.count ?? 0 };
  }, [tab, dText, priority, page]);

  const counts = useQuery(async () => {
    const { data } = await supabase.rpc('query_stats');
    return data as { open: number; due: number; urgent: number } | null;
  }, []);

  return (
    <div>
      <PageHeader
        title="Queries"
        subtitle="Log what people ask or complain about, follow it up, and close it only when it is resolved."
        actions={<Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Log a query</Button>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card border-l-4 border-l-red-500 p-3.5"><p className="text-xs font-medium text-slate-500">Open queries</p><p className="mt-1 text-2xl font-semibold">{counts.data?.open ?? '-'}</p></div>
        <div className="card border-l-4 border-l-amber-500 p-3.5"><p className="text-xs font-medium text-slate-500">Follow-up due today or late</p><p className="mt-1 text-2xl font-semibold">{counts.data?.due ?? '-'}</p></div>
        <div className="card border-l-4 border-l-purple-500 p-3.5"><p className="text-xs font-medium text-slate-500">High or urgent</p><p className="mt-1 text-2xl font-semibold">{counts.data?.urgent ?? '-'}</p></div>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[{ key: 'open', label: 'Open' }, { key: 'due', label: 'Follow-up due' }, { key: 'done', label: 'Resolved' }, { key: 'all', label: 'All' }]}
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search subject or reference" />
        </div>
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="!w-auto" aria-label="Priority">
          <option value="">Any priority</option>
          {Object.entries(QUERY_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data || data.rows.length === 0 ? (
        <Empty title={tab === 'done' ? 'No resolved queries yet' : 'No queries here'} hint={tab === 'open' ? 'Nothing is waiting. Log a query when someone raises one.' : undefined} />
      ) : (
        <Card bodyClass="!p-0">
          <ul className="divide-y divide-slate-100">
            {data.rows.map((q) => {
              const late = q.next_follow_up && q.next_follow_up < todayISO() && OPEN_QUERY_STATUSES.includes(q.status);
              const due = q.next_follow_up && q.next_follow_up <= todayISO() && OPEN_QUERY_STATUSES.includes(q.status);
              return (
                <li key={q.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{q.reference} - {q.category} - raised {fmtDate(q.raised_on)}</p>
                    <Link href={`/communication/queries/${q.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">{q.subject}</Link>
                    <p className="text-sm text-slate-600">
                      {q.candidates ? <Link href={`/people/candidates/${q.candidates.id}`} className="hover:underline">{q.candidates.full_name}</Link> : '-'}
                      {q.assignee && <span className="text-slate-400"> - handled by {q.assignee.full_name}</span>}
                    </p>
                    {q.candidates && <div className="mt-1"><PhoneLink phone={q.candidates.phone} /></div>}
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex gap-1.5"><QueryPriorityBadge value={q.priority} /><QueryStatusBadge value={q.status} /></div>
                    {q.next_follow_up && <Badge tone={late ? 'red' : due ? 'amber' : 'slate'}>{late ? 'Overdue: ' : 'Follow up '}{fmtDate(q.next_follow_up)}</Badge>}
                    <Link href={`/communication/queries/${q.id}`} className="btn-secondary btn-sm">{OPEN_QUERY_STATUSES.includes(q.status) ? 'Follow up' : 'View'}</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {data && <Pager page={page} pageSize={PAGE} total={data.total} onChange={setPage} />}
      <NewQueryModal
        open={newOpen}
        presetPerson={sp.get('new')}
        onClose={() => { setNewOpen(false); if (sp.get('new')) router.replace('/communication/queries'); }}
        onCreated={(id) => router.push(`/communication/queries/${id}`)}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <QueriesPage />
    </Suspense>
  );
}

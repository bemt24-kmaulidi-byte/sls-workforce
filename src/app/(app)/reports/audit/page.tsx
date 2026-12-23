'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, titleCase } from '@/lib/utils';
import { Badge, Empty, ErrorBox, Loading, PageHeader, Pager, Select } from '@/components/ui';

type A = { id: number; created_at: string; action: string; table_name: string; record_id: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; user: { full_name: string } | null };
const PAGE = 30;
const TABLES = ['candidates', 'applications', 'interviews', 'qualifications', 'employees', 'client_companies', 'departments', 'workplaces', 'deployments', 'transfers', 'availability_records', 'leave_records', 'suspensions', 'documents', 'call_logs', 'profiles'];
const IGNORE = new Set(['updated_at', 'created_at']);

function changes(a: A) {
  if (a.action === 'UPDATE' && a.old_data && a.new_data) {
    return Object.keys(a.new_data).filter((k) => !IGNORE.has(k) && JSON.stringify(a.old_data![k]) !== JSON.stringify(a.new_data![k])).map((k) => `${k}: ${JSON.stringify(a.old_data![k]) ?? 'null'} -> ${JSON.stringify(a.new_data![k]) ?? 'null'}`);
  }
  const d = a.new_data ?? a.old_data ?? {};
  return Object.entries(d).filter(([k, v]) => !IGNORE.has(k) && v !== null && !['id'].includes(k)).slice(0, 8).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
}

export default function Audit() {
  const { isManagement } = useAuth();
  const [table, setTable] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setPage(0), [table, action]);

  const q = useQuery(async () => {
    let r = supabase.from('audit_logs').select('id, created_at, action, table_name, record_id, old_data, new_data, user:user_id(full_name)', { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (table) r = r.eq('table_name', table);
    if (action) r = r.eq('action', action);
    const { data, error, count } = await r;
    if (error) throw error;
    return { rows: data as unknown as A[], total: count ?? 0 };
  }, [table, action, page]);

  if (!isManagement) return <Empty title="Only management can view the audit log" />;
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every change to records, with who made it and when. The log cannot be edited or deleted." />
      <div className="mb-3 flex flex-wrap gap-2">
        <Select className="!w-auto" value={table} onChange={(e) => setTable(e.target.value)} aria-label="Record type"><option value="">All record types</option>{TABLES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
        <Select className="!w-auto" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action"><option value="">All actions</option><option value="INSERT">Created</option><option value="UPDATE">Changed</option><option value="DELETE">Deleted</option></Select>
      </div>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : !q.data?.rows.length ? <Empty title="No activity recorded" /> : (
        <>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {q.data.rows.map((a) => (
              <li key={a.id} className="p-3 text-sm">
                <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id}>
                  <Badge tone={a.action === 'INSERT' ? 'green' : a.action === 'DELETE' ? 'red' : 'blue'}>{a.action === 'INSERT' ? 'Created' : a.action === 'DELETE' ? 'Deleted' : 'Changed'}</Badge>
                  <span className="font-medium">{titleCase(a.table_name)}</span>
                  <span className="text-slate-500">by {a.user?.full_name ?? 'system / unknown'}</span>
                  <span className="ml-auto text-xs text-slate-400">{fmtDateTime(a.created_at)}</span>
                </button>
                {open === a.id && (
                  <div className="mt-2 rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-700">
                    <p className="mb-1 text-slate-400">Record {a.record_id}</p>
                    {changes(a).map((c, i) => <p key={i} className="break-all">{c}</p>)}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={PAGE} total={q.data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}

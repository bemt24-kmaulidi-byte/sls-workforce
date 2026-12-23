'use client';
import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/utils';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, useToast } from '@/components/ui';

type P = { id: string; full_name: string; email: string | null; role: 'management' | 'hr'; is_active: boolean; created_at: string };

async function call(method: 'POST' | 'PATCH', body: Record<string, unknown>) {
  const r = await fetch('/api/admin/users', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Request failed');
  return j;
}

export default function Users() {
  const { isManagement, profile } = useAuth();
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ full_name: '', email: '', password: '', role: 'hr' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reset, setReset] = useState<P | null>(null);
  const [pw, setPw] = useState('');

  const q = useQuery(async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at');
    if (error) throw error;
    return data as P[];
  });

  if (!isManagement) return <Empty title="Only management can manage users" />;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (f.password.length < 10) return setErr('The password must be at least 10 characters.');
    setBusy(true);
    try {
      await call('POST', f);
      toast.success('User created. Share the password with them securely and ask them to keep it private.');
      setAdd(false);
      setF({ full_name: '', email: '', password: '', role: 'hr' });
      q.reload();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const patch = async (id: string, body: Record<string, unknown>, ok: string) => {
    try {
      await call('PATCH', { id, ...body });
      toast.success(ok);
      q.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div>
      <PageHeader title="Users and permissions" subtitle="Management has full access. HR officers can work with candidates, employees, deployments and availability, but sensitive decisions need management approval." actions={<Button onClick={() => setAdd(true)}>Add user</Button>} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {q.data?.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div>
                <p className="font-medium">{u.full_name} {u.id === profile?.id && <span className="text-xs text-slate-400">(you)</span>}</p>
                <p className="text-sm text-slate-500">{u.email} - added {fmtDate(u.created_at)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={u.role === 'management' ? 'indigo' : 'blue'}>{u.role === 'management' ? 'Management' : 'HR officer'}</Badge>
                {!u.is_active && <Badge tone="red">Deactivated</Badge>}
                {u.id !== profile?.id && (
                  <>
                    <Button small variant="secondary" onClick={() => patch(u.id, { role: u.role === 'hr' ? 'management' : 'hr' }, 'Role updated')}>{u.role === 'hr' ? 'Make management' : 'Make HR officer'}</Button>
                    <Button small variant="secondary" onClick={() => { setReset(u); setPw(''); }}>Reset password</Button>
                    <Button small variant={u.is_active ? 'danger' : 'secondary'} onClick={() => patch(u.id, { is_active: !u.is_active }, u.is_active ? 'User deactivated' : 'User reactivated')}>{u.is_active ? 'Deactivate' : 'Reactivate'}</Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Card className="mt-4" title="Access summary">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li><strong>Management:</strong> everything, including client companies, approvals, suspensions, user accounts and the audit log.</li>
          <li><strong>HR officer:</strong> candidates, employees, deployments, transfers, availability, calls and reports. Leave, excuses and suspensions are requested and then approved by management. Medical records are visible only to management and the officer who recorded them.</li>
          <li>Client companies have no login access.</li>
        </ul>
      </Card>

      <Modal open={add} title="Add user" onClose={() => setAdd(false)}>
        <form onSubmit={create} className="space-y-3">
          <Field label="Full name" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></Field>
          <Field label="Email address" required><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <Field label="Temporary password" required hint="At least 10 characters."><Input type="text" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="hr">HR officer</option><option value="management">Management</option></Select></Field>
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setAdd(false)}>Cancel</Button><Button type="submit" loading={busy}>Create user</Button></div>
        </form>
      </Modal>
      <Modal open={!!reset} title={`Reset password - ${reset?.full_name ?? ''}`} onClose={() => setReset(null)} footer={<><Button variant="secondary" onClick={() => setReset(null)}>Cancel</Button><Button disabled={pw.length < 10} onClick={async () => { if (reset) { await patch(reset.id, { password: pw }, 'Password reset'); setReset(null); } }}>Reset password</Button></>}>
        <Field label="New password" hint="At least 10 characters. Tell the user to keep it private."><Input type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

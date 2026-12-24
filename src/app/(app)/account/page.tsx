'use client';
import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { Button, Card, Field, Input, PageHeader, useToast } from '@/components/ui';

export default function Account() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!user?.email) return setErr('Could not find your sign-in email.');
    if (pw.length < 10) return setErr('The new password must be at least 10 characters.');
    if (pw !== pw2) return setErr('The two new passwords do not match.');
    if (pw === cur) return setErr('Choose a password different from the current one.');
    setBusy(true);
    const check = await supabase.auth.signInWithPassword({ email: user.email, password: cur });
    if (check.error) { setBusy(false); return setErr('The current password is not correct.'); }
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(error.message);
    setCur(''); setPw(''); setPw2('');
    toast.success('Password changed');
  };

  return (
    <div className="max-w-xl">
      <PageHeader title="My account" subtitle={`${profile?.full_name ?? ''} · ${profile?.role === 'management' ? 'Management' : 'HR Officer'} · ${user?.email ?? ''}`} />
      <Card title="Change password">
        <form onSubmit={submit} className="space-y-3" noValidate>
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password" hint="At least 10 characters. Use a phrase only you know."><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Repeat new password"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
          <Button type="submit" loading={busy}><KeyRound className="h-4 w-4" /> Change password</Button>
        </form>
      </Card>
      <p className="mt-3 text-xs text-slate-500">Forgotten your password? Ask management to reset it from Reports → Users.</p>
    </div>
  );
}

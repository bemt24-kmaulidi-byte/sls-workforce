'use client';
import { COMPANY } from '@/lib/company';
import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, isConfigured } from '@/lib/supabase/client';
import { Button, Field, Input } from '@/components/ui';
import { AlertCircle, ShieldCheck } from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message);
      setBusy(false);
      return;
    }
    router.replace('/');
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!isConfigured && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The system is not connected to a database yet. Copy <code>.env.local.example</code> to <code>.env.local</code>,
            add your Supabase URL and key, then restart. See the README.
          </p>
        </div>
      )}
      {params.get('reason') === 'idle' && (
        <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-800">You were signed out after a period of inactivity.</p>
      )}
      <Field label="Email address">
        <Input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <Button type="submit" loading={busy} className="w-full">Sign in</Button>
      <p className="text-center text-xs text-slate-500">
        Forgot your password? Ask SLS management to reset it for you.
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-brand-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="SLS logo" className="h-12 w-auto rounded bg-white p-1" />
          <span className="text-lg font-semibold">Supreme Labour Suppliers</span>
        </div>
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-white">
            Know who your people are,<br />where they work, and whether they are there.
          </h1>
          <p className="mt-4 max-w-md text-brand-200">
            Recruitment, deployment, transfers and workplace availability in one secure system.
          </p>
        </div>
        <div className="space-y-1 text-sm text-brand-200">
          <p className="italic">{COMPANY.tagline}</p>
          <p>{COMPANY.address}</p>
          <p>Tel: {COMPANY.phones.join(' / ')} | {COMPANY.email}</p>
        </div>
        <p className="flex items-center gap-2 text-sm text-brand-200">
          <ShieldCheck className="h-4 w-4" /> Authorised SLS staff only. Activity is recorded.
        </p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-6 lg:hidden">
            <img src="/logo.png" alt="SLS logo" className="mb-3 h-12 w-auto" />
            <p className="text-sm font-medium text-slate-600">Supreme Labour Suppliers</p>
          </div>
          <h2 className="mb-1 text-2xl font-semibold text-slate-900">Sign in</h2>
          <p className="mb-6 text-sm text-slate-500">Use your SLS staff account.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

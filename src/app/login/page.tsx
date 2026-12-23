'use client';
import { COMPANY } from '@/lib/company';
import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, isConfigured } from '@/lib/supabase/client';
import { InstallButton } from '@/components/pwa';
import { AlertCircle, ArrowRight, BarChart3, Building2, Eye, EyeOff, Loader2, Lock, Mail, MapPin, Phone, ShieldCheck, Users } from 'lucide-react';

const FEATURES = [
  { icon: Users, title: 'People and recruitment', text: 'Candidates, interviews and employees in one record.' },
  { icon: Building2, title: 'Deployments and transfers', text: 'Know who works where, with full movement history.' },
  { icon: BarChart3, title: 'Workplace availability', text: 'See at a glance who is at work, away or on leave.' },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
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
    <form onSubmit={submit} className="space-y-5">
      {!isConfigured && (
        <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The system is not connected to a database yet. Copy <code>.env.local.example</code> to <code>.env.local</code>,
            add your Supabase URL and key, then restart. See the README.
          </p>
        </div>
      )}
      {params.get('reason') === 'idle' && (
        <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">You were signed out after a period of inactivity.</p>
      )}
      <div>
        <label htmlFor="email" className="label">Email address</label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
          <input
            id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" className="input !min-h-[48px] !pl-11"
          />
        </div>
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
          <input
            id="password" type={show ? 'text' : 'password'} required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="Your password" className="input !min-h-[48px] !pl-11 !pr-11"
          />
          <button
            type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      <button
        type="submit" disabled={busy}
        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sls-700 via-sls-600 to-brand-600 text-base font-semibold text-white shadow-lg shadow-sls-700/25 transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-sls-400 focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Sign in <ArrowRight className="h-5 w-5" /></>}
      </button>
      <p className="text-center text-xs text-slate-500">Forgot your password? Ask SLS management to reset it for you.</p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* brand panel */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#2a0838] via-[#1d1450] to-brand-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-sls-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="relative">
          <div className="inline-block rounded-2xl bg-white p-3 shadow-2xl shadow-black/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Supreme Labour Suppliers logo" className="h-28 w-auto" />
          </div>
          <h1 className="mt-8 text-4xl font-semibold leading-tight tracking-tight text-white xl:text-5xl">
            {COMPANY.shortName}
          </h1>
          <p className="mt-2 text-lg italic text-sls-200">{COMPANY.tagline}</p>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-white/75">
            Recruitment, deployment and workforce management in one secure system, built for the SLS team.
          </p>
          <ul className="mt-10 space-y-5">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                  <f.icon className="h-5 w-5 text-sls-200" />
                </span>
                <span>
                  <span className="block font-medium text-white">{f.title}</span>
                  <span className="block text-sm text-white/65">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative space-y-1.5 text-sm text-white/70">
          <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-sls-300" /> {COMPANY.address}</p>
          <p className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0 text-sls-300" /> {COMPANY.phones.join('  /  ')}</p>
          <p className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-sls-300" /> {COMPANY.email}</p>
        </div>
      </div>

      {/* sign-in panel */}
      <div className="flex flex-col justify-center bg-gradient-to-b from-white to-slate-50 px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 text-center lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Supreme Labour Suppliers logo" className="mx-auto h-28 w-auto" />
            <p className="mt-3 text-lg font-semibold text-slate-900">{COMPANY.shortName}</p>
            <p className="text-sm italic text-sls-700">{COMPANY.tagline}</p>
          </div>
          <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-9">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h2>
            <p className="mb-7 mt-1 text-sm text-slate-500">Sign in with your SLS staff account to continue.</p>
            <Suspense>
              <LoginForm />
            </Suspense>
          </div>
          <div className="mt-5 flex justify-center"><InstallButton /></div>
          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-sls-600" /> Authorised SLS staff only. Activity is recorded.
          </p>
          <p className="mt-4 text-center text-xs text-slate-400 lg:hidden">{COMPANY.phones.join('  /  ')} - {COMPANY.email}</p>
        </div>
      </div>
    </div>
  );
}

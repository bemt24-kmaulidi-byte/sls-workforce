'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRightLeft, BarChart3, Bell, Building2, DatabaseBackup, KeyRound, LayoutDashboard, LogOut, Menu, Phone, Search, UserCheck, Users, X,
} from 'lucide-react';
import { InstallButton } from './pwa';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Loading } from './ui';

const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, match: (p: string) => p === '/' },
  { href: '/people', label: 'People', icon: Users, match: (p: string) => p.startsWith('/people') },
  { href: '/companies', label: 'Client Companies', icon: Building2, match: (p: string) => p.startsWith('/companies') },
  { href: '/deployments', label: 'Deployments & Transfers', icon: ArrowRightLeft, match: (p: string) => p.startsWith('/deployments') },
  { href: '/availability', label: 'Workplace Availability', icon: UserCheck, match: (p: string) => p.startsWith('/availability') },
  { href: '/communication', label: 'Communication', icon: Phone, match: (p: string) => p.startsWith('/communication') },
  { href: '/reports', label: 'Reports & Administration', icon: BarChart3, match: (p: string) => p.startsWith('/reports') },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, profile, loading, signOut, isManagement } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [backupDue, setBackupDue] = useState<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!isManagement) return;
    void supabase.rpc('last_backup_at').then(({ data, error }) => {
      if (error) return;
      setBackupDue(data ? Math.floor((Date.now() - new Date(data as string).getTime()) / 86400000) : 999);
    });
  }, [isManagement]);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => setOpen(false), [path]);

  // refresh the bell count whenever the user moves around
  useEffect(() => {
    if (!profile) return;
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false)
      .then(({ count }) => setUnread(count ?? 0));
  }, [profile, path]);

  if (loading || !user) return <Loading label="Opening SLS Workforce..." />;

  if (!profile || !profile.is_active) {
    return (
      <div className="mx-auto mt-24 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold">Access not available</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account is not active on this system. Please contact SLS management.
        </p>
        <button onClick={signOut} className="btn-secondary mt-4">Sign out</button>
      </div>
    );
  }

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/people?q=${encodeURIComponent(q.trim())}` : '/people');
    setQ('');
  };

  const navList = (
    <nav className="flex flex-col gap-1 p-3" aria-label="Main">
      {NAV.map((n) => {
        const active = n.match(path);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={cn(
              'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
              active ? 'bg-white/15 text-white shadow-inner' : 'text-white/70 hover:bg-white/10 hover:text-white',
            )}
          >
            {active && <span className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-sls-300" />}
            <n.icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-sls-200' : 'text-white/60 group-hover:text-white')} />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const brand = (
    <div className="px-4 pb-3 pt-5">
      <div className="rounded-2xl bg-white p-2.5 shadow-lg shadow-black/20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Supreme Labour Suppliers logo" className="mx-auto h-20 w-auto" />
      </div>
      <p className="mt-3 text-center text-sm font-semibold tracking-wide text-white">Supreme Labour Suppliers</p>
      <p className="text-center text-xs text-sls-200">Workforce Management</p>
    </div>
  );

  const initials = (profile?.full_name || profile?.email || '?')
    .split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="min-h-screen lg:flex">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-gradient-to-b from-[#2a0838] via-[#1d1450] to-brand-950 lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
          {brand}
          <div className="flex-1 overflow-y-auto">{navList}</div>
          <div className="m-3 flex items-center gap-3 rounded-xl bg-white/10 p-3 text-xs text-white/70">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sls-400 to-brand-400 text-sm font-semibold text-white">{initials}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-white">{profile.full_name || profile.email}</span>
              <span>{isManagement ? 'Management' : 'HR Officer'}</span>
            </span>
          </div>
        </div>
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/50" />
          <aside className="relative h-full w-72 max-w-[85%] bg-gradient-to-b from-[#2a0838] via-[#1d1450] to-brand-950" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pr-3">
              {brand}
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="rounded p-1 text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {navList}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200/70 bg-white/85 backdrop-blur px-3 py-2.5 sm:px-5">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <form onSubmit={submitSearch} className="relative min-w-0 flex-1 sm:max-w-md" role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, phone, ID, location...  ( / )"
              aria-label="Search people"
              className="input pl-9"
            />
          </form>
          <div className="ml-auto flex items-center gap-1">
            <InstallButton className="mr-1" />
            <Link href="/reports/notifications" aria-label="Notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <Link href="/account" aria-label="My account" title="My account and password" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <KeyRound className="h-5 w-5" />
            </Link>
            <button onClick={signOut} className="btn-ghost btn-sm" title="Sign out">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>
        {isManagement && backupDue !== null && backupDue >= 7 && path !== '/reports/backup' && (
          <Link href="/reports/backup" className="flex items-center justify-center gap-2 bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-900 hover:bg-amber-100">
            <DatabaseBackup className="h-4 w-4 shrink-0" />
            {backupDue >= 999 ? 'No backup has been taken yet.' : `Last backup was ${backupDue} days ago.`} Tap to download one.
          </Link>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-28 pt-5 sm:px-5 sm:pb-8 sm:pt-6">{children}</main>
      </div>
    </div>
  );
}

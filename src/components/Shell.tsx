'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRightLeft, BarChart3, Bell, Building2, LayoutDashboard, LogOut, Menu, Phone, Search, UserCheck, Users, X,
} from 'lucide-react';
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
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
              active ? 'bg-white/15 text-white' : 'text-brand-100 hover:bg-white/10 hover:text-white',
            )}
          >
            <n.icon className="h-[18px] w-[18px] shrink-0" />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const brand = (
    <div className="flex items-center gap-3 px-4 py-4">
      <img src="/logo.png" alt="SLS logo" className="h-9 w-auto rounded bg-white p-0.5" />
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">Supreme Labour</p>
        <p className="text-xs text-brand-200">Workforce Management</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-brand-900 lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
          {brand}
          <div className="flex-1 overflow-y-auto">{navList}</div>
          <div className="border-t border-white/10 p-4 text-xs text-brand-200">
            <p className="truncate font-medium text-white">{profile.full_name || profile.email}</p>
            <p>{isManagement ? 'Management' : 'HR Officer'}</p>
          </div>
        </div>
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/50" />
          <aside className="relative h-full w-72 max-w-[85%] bg-brand-900" onClick={(e) => e.stopPropagation()}>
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
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <form onSubmit={submitSearch} className="relative min-w-0 flex-1 sm:max-w-md" role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, phone, ID, location..."
              aria-label="Search people"
              className="input pl-9"
            />
          </form>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/reports/notifications" aria-label="Notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <button onClick={signOut} className="btn-ghost btn-sm" title="Sign out">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-5 sm:py-6">{children}</main>
      </div>
    </div>
  );
}

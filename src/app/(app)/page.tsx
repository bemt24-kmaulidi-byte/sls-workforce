'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import {
  Building2, ClipboardList, Phone, Search, UserCheck, UserPlus, UserRoundCheck, Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { AVAILABILITY, CANDIDATE_STATUS } from '@/lib/constants';
import { Card, Empty, ErrorBox, Loading, PageHeader, StatCard } from '@/components/ui';
import { fmtDateTime } from '@/lib/utils';

type Stats = {
  candidates: number; interviewed: number; employees: number; deployed: number; companies: number;
  available: number; unavailable: number; on_leave: number; suspended: number; ending_soon: number;
  follow_ups_due: number; overdue_returns: number; awaiting_deployment: number;
  by_status: Record<string, number>; by_company: { name: string; count: number }[]; by_availability: Record<string, number>;
};

const ACTIONS = [
  { href: '/people/candidates/new', label: 'Add Candidate', icon: UserPlus },
  { href: '/people/employees/new', label: 'Register Employee', icon: UserRoundCheck },
  { href: '/people', label: 'Search Candidate', icon: Search },
  { href: '/deployments/new', label: 'Assign Employee', icon: ClipboardList },
  { href: '/companies/new', label: 'Register Client Company', icon: Building2 },
  { href: '/availability?record=1', label: 'Record Workplace Availability', icon: UserCheck },
  { href: '/communication', label: 'Contact Candidate', icon: Phone },
  { href: '/companies', label: 'View Workforce Register', icon: Users },
];

function Bars({ rows, empty }: { rows: { label: string; value: number; color?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => r.value === 0)) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(90px,38%)_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate text-slate-600">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? '#1f5a9f' }} />
          </span>
          <span className="w-8 text-right font-medium text-slate-800">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

const AV_COLORS: Record<string, string> = {
  available: '#059669', temporarily_away: '#d97706', excused: '#0284c7', on_leave: '#4f46e5', unavailable: '#dc2626',
  suspended: '#e11d48', awaiting_deployment: '#9333ea', assignment_ended: '#94a3b8', transferred: '#94a3b8',
};

export default function Dashboard() {
  const { profile } = useAuth();

  // refresh reminders (safe to run repeatedly)
  useEffect(() => {
    void supabase.rpc('generate_notifications');
  }, []);

  const stats = useQuery(async () => {
    const { data, error } = await supabase.rpc('dashboard_stats');
    if (error) throw error;
    return data as Stats;
  });
  const notes = useQuery(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, title, body, link, created_at')
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(5);
    if (error) throw error;
    return data as { id: string; title: string; body: string; link: string | null; created_at: string }[];
  });

  const s = stats.data;
  return (
    <div>
      <PageHeader
        title={`Welcome${profile?.full_name ? ', ' + profile.full_name.split(' ')[0] : ''}`}
        subtitle="A quick view of recruitment, deployments and workplace availability."
      />

      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {ACTIONS.map((a) => (
          <Link
            key={a.label}
            href={a.href}
            className="card flex items-center gap-3 p-3 text-sm font-medium text-slate-800 transition hover:border-brand-300 hover:shadow-md"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <a.icon className="h-[18px] w-[18px]" />
            </span>
            {a.label}
          </Link>
        ))}
      </div>

      {stats.loading && !s ? (
        <Loading />
      ) : stats.error ? (
        <ErrorBox message={stats.error} onRetry={stats.reload} />
      ) : s ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            <StatCard label="Registered candidates" value={s.candidates} href="/people" />
            <StatCard label="Interviewed candidates" value={s.interviewed} href="/people?status=interviewed" />
            <StatCard label="Registered employees" value={s.employees} href="/people?tab=employees" tone="blue" />
            <StatCard label="Currently deployed" value={s.deployed} href="/deployments" tone="blue" />
            <StatCard label="Client companies" value={s.companies} href="/companies" tone="indigo" />
            <StatCard label="Available at workplace" value={s.available} href="/availability?status=available" tone="green" />
            <StatCard label="Temporarily unavailable" value={s.unavailable} href="/availability?status=away" tone="amber" />
            <StatCard label="On approved leave" value={s.on_leave} href="/availability?status=on_leave" tone="indigo" />
            <StatCard label="Under formal suspension" value={s.suspended} href="/availability/suspensions" tone="rose" />
            <StatCard label="Assignments ending soon" value={s.ending_soon} href="/deployments?filter=ending" tone="amber" hint="Next 7 days" />
            <StatCard label="Follow-ups due" value={s.follow_ups_due} href="/communication" tone="purple" hint="Candidate calls" />
            <StatCard label="Overdue return dates" value={s.overdue_returns} href="/availability?status=overdue" tone="red" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Employees by availability">
              <Bars
                empty="No employees yet."
                rows={Object.entries(s.by_availability).map(([k, v]) => ({
                  label: AVAILABILITY[k]?.label ?? k, value: v, color: AV_COLORS[k],
                }))}
              />
            </Card>
            <Card title="Employees by client company">
              <Bars empty="No deployments yet." rows={s.by_company.slice(0, 8).map((c) => ({ label: c.name, value: c.count }))} />
            </Card>
            <Card title="Candidates by status">
              <Bars
                empty="No candidates yet."
                rows={Object.keys(CANDIDATE_STATUS)
                  .filter((k) => s.by_status[k])
                  .map((k) => ({ label: CANDIDATE_STATUS[k].label, value: s.by_status[k] }))}
              />
            </Card>
          </div>

          <Card
            className="mt-4"
            title="Notifications"
            actions={<Link href="/reports/notifications" className="text-sm font-medium text-brand-700 hover:underline">View all</Link>}
          >
            {notes.loading ? (
              <Loading />
            ) : !notes.data?.length ? (
              <Empty title="You are all caught up" hint="Reminders about assignments, returns and follow-ups appear here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {notes.data.map((n) => (
                  <li key={n.id} className="py-2.5">
                    <Link href={n.link ?? '/reports/notifications'} className="block">
                      <p className="text-sm font-medium text-slate-900">{n.title}</p>
                      <p className="text-sm text-slate-600">{n.body}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{fmtDateTime(n.created_at)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {s.awaiting_deployment > 0 && (
            <p className="mt-4 text-sm text-slate-600">
              <Link href="/deployments?tab=awaiting" className="font-medium text-brand-700 hover:underline">
                {s.awaiting_deployment} employee{s.awaiting_deployment === 1 ? ' is' : 's are'} awaiting deployment
              </Link>
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

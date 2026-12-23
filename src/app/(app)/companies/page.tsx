'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { Badge, Empty, ErrorBox, Input, LinkButton, Loading, PageHeader } from '@/components/ui';
import { PhoneLink } from '@/components/common';

type Co = { id: string; name: string; district: string | null; town: string | null; contact_person: string | null; contact_phone: string | null; is_active: boolean; is_sample: boolean };

export default function Companies() {
  const { isManagement } = useAuth();
  const [text, setText] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const q = useQuery(async () => {
    const [c, s] = await Promise.all([
      supabase.from('client_companies').select('id, name, district, town, contact_person, contact_phone, is_active, is_sample').order('name'),
      supabase.rpc('company_summary'),
    ]);
    if (c.error) throw c.error;
    if (s.error) throw s.error;
    const sum = new Map((s.data as { company_id: string; total: number; available: number; away: number }[]).map((r) => [r.company_id, r]));
    return (c.data as Co[]).map((x) => ({ ...x, total: Number(sum.get(x.id)?.total ?? 0), available: Number(sum.get(x.id)?.available ?? 0), away: Number(sum.get(x.id)?.away ?? 0) }));
  });

  const list = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (q.data ?? []).filter(
      (c) => (showInactive || c.is_active) && (!t || [c.name, c.district, c.town, c.contact_person].some((v) => v?.toLowerCase().includes(t))),
    );
  }, [q.data, text, showInactive]);

  return (
    <div>
      <PageHeader
        title="Client Companies"
        subtitle="Open a company to see the employees SLS has deployed there."
        actions={isManagement ? <LinkButton href="/companies/new">Register client company</LinkButton> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search companies..." aria-label="Search companies" />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive
        </label>
      </div>

      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : list.length === 0 ? (
        <Empty
          title={text ? 'No matching companies' : 'No client companies registered yet'}
          hint={isManagement ? 'Register the first client company to start deploying employees.' : 'Management registers client companies.'}
          action={isManagement && !text ? <LinkButton href="/companies/new">Register client company</LinkButton> : undefined}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <Link key={c.id} href={`/companies/${c.id}`} className="card block p-4 transition hover:border-brand-300 hover:shadow-md">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Building2 className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{c.name}</p>
                  <p className="text-sm text-slate-500">{[c.town, c.district].filter(Boolean).join(', ') || 'No location'}</p>
                </div>
                {!c.is_active && <Badge>Inactive</Badge>}
                {c.is_sample && <Badge tone="amber">Sample</Badge>}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 py-2"><p className="text-lg font-semibold">{c.total}</p><p className="text-xs text-slate-500">Employees</p></div>
                <div className="rounded-lg bg-emerald-50 py-2"><p className="text-lg font-semibold text-emerald-700">{c.available}</p><p className="text-xs text-slate-500">Available</p></div>
                <div className="rounded-lg bg-amber-50 py-2"><p className="text-lg font-semibold text-amber-700">{c.away}</p><p className="text-xs text-slate-500">Not available</p></div>
              </div>
              {c.contact_person && (
                <p className="mt-3 text-sm text-slate-600" onClick={(e) => e.preventDefault()}>
                  {c.contact_person} {c.contact_phone && <PhoneLink phone={c.contact_phone} whatsapp={false} />}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

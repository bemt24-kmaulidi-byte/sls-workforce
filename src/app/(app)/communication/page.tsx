'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useDebounced, useQuery } from '@/lib/hooks';
import { CALL_OUTCOMES, CANDIDATE_STATUS, DISTRICTS } from '@/lib/constants';
import { cleanSearch, digits, errMsg, fmtDate, fmtDateTime, normalizePhone, todayISO } from '@/lib/utils';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Pager, Select, Tabs, Textarea, useToast } from '@/components/ui';
import { CallOutcomeBadge, CandidateStatusBadge } from '@/components/badges';
import { CallModal, PhoneLink } from '@/components/common';

type C = {
  id: string; full_name: string; phone: string; alt_phone: string | null; district: string | null; town: string | null; status: string;
  latest_position: string | null; next_follow_up: string | null; last_call_outcome: string | null; last_call_at: string | null;
};
const PAGE = 20;
const COLS = 'id, full_name, phone, alt_phone, district, town, status, latest_position, next_follow_up, last_call_outcome, last_call_at';

function CandidateRow({ c, onCall, onSms, sms }: { c: C; onCall: (c: C) => void; onSms: (c: C) => void; sms: boolean }) {
  const due = c.next_follow_up && c.next_follow_up <= todayISO();
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3.5">
      <div className="min-w-0">
        <Link href={`/people/candidates/${c.id}`} className="font-medium hover:text-brand-700 hover:underline">{c.full_name}</Link>
        <p className="text-sm text-slate-500">{c.latest_position ?? '-'} - {[c.town, c.district].filter(Boolean).join(', ') || 'No location'}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          <PhoneLink phone={c.phone} onCall={() => setTimeout(() => onCall(c), 500)} />
          {c.alt_phone && <PhoneLink phone={c.alt_phone} />}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <CandidateStatusBadge value={c.status} />
        {c.next_follow_up && <Badge tone={due ? 'amber' : 'slate'}>Follow up {fmtDate(c.next_follow_up)}</Badge>}
        {c.last_call_outcome && <span className="flex items-center gap-1 text-xs text-slate-500"><CallOutcomeBadge value={c.last_call_outcome} /></span>}
        <div className="flex gap-1.5">
          {sms && <Button small variant="ghost" onClick={() => onSms(c)}><MessageSquare className="h-3.5 w-3.5" /> SMS</Button>}
          <Button small variant="secondary" onClick={() => onCall(c)}>Record call</Button>
        </div>
      </div>
    </li>
  );
}

export default function Communication() {
  const toast = useToast();
  const [tab, setTab] = useState('due');
  const [callFor, setCallFor] = useState<C | null>(null);
  const [smsFor, setSmsFor] = useState<C | null>(null);
  const [smsText, setSmsText] = useState('');
  const [smsBusy, setSmsBusy] = useState(false);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [district, setDistrict] = useState('');
  const [outcome, setOutcome] = useState('');
  const [page, setPage] = useState(0);
  const dText = useDebounced(text, 300);

  useEffect(() => setPage(0), [tab, dText, status, district, outcome]);

  const smsCfg = useQuery(async () => {
    try {
      const r = await fetch('/api/integrations/sms');
      return r.ok ? ((await r.json()) as { configured: boolean }).configured : false;
    } catch {
      return false;
    }
  });
  const smsOn = !!smsCfg.data;

  const due = useQuery(async () => {
    const { data, error } = await supabase.from('candidate_overview').select(COLS).not('next_follow_up', 'is', null).lte('next_follow_up', todayISO()).not('status', 'in', '(converted,not_selected)').order('next_follow_up');
    if (error) throw error;
    return (data ?? []) as C[];
  });
  const upcoming = useQuery(async () => {
    const { data, error } = await supabase.from('candidate_overview').select(COLS).gt('next_follow_up', todayISO()).not('status', 'in', '(converted,not_selected)').order('next_follow_up').limit(50);
    if (error) throw error;
    return (data ?? []) as C[];
  });

  const find = useQuery(async () => {
    if (tab !== 'find') return { rows: [] as C[], total: 0 };
    let q = supabase.from('candidate_overview').select(COLS, { count: 'exact' }).neq('status', 'converted').order('full_name').range(page * PAGE, page * PAGE + PAGE - 1);
    for (const w of cleanSearch(dText).split(' ').filter(Boolean)) {
      const parts = ['full_name', 'phone', 'district', 'town', 'address', 'positions', 'latest_category', 'qualifications_text'].map((c) => `${c}.ilike.%${w}%`);
      if (digits(w).length >= 3) parts.push(`phone_key.ilike.%${normalizePhone(w).replace(/^0/, '')}%`);
      q = q.or(parts.join(','));
    }
    if (status) q = q.eq('status', status);
    if (district) q = q.ilike('district', district);
    const { data, error, count } = await q;
    if (error) throw error;
    return { rows: (data ?? []) as C[], total: count ?? 0 };
  }, [tab, page, dText, status, district]);

  const history = useQuery(async () => {
    if (tab !== 'history') return { rows: [], total: 0 };
    let q = supabase.from('call_logs').select('id, called_at, phone_called, channel, outcome, notes, next_follow_up, candidate:candidate_id(id, full_name), officer:officer_id(full_name)', { count: 'exact' }).order('called_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (outcome) q = q.eq('outcome', outcome);
    const { data, error, count } = await q;
    if (error) throw error;
    return { rows: (data ?? []) as unknown as { id: string; called_at: string; phone_called: string; channel: string; outcome: string; notes: string | null; next_follow_up: string | null; candidate: { id: string; full_name: string }; officer: { full_name: string } | null }[], total: count ?? 0 };
  }, [tab, page, outcome]);

  const refresh = () => { due.reload(); upcoming.reload(); find.reload(); history.reload(); };

  const sendSms = async (e: FormEvent) => {
    e.preventDefault();
    if (!smsFor) return;
    setSmsBusy(true);
    const r = await fetch('/api/integrations/sms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: smsFor.phone, message: smsText }) });
    const j = await r.json().catch(() => ({}));
    setSmsBusy(false);
    if (!r.ok) return toast.error(j.error ?? 'SMS failed');
    toast.success('SMS sent. Remember to record the contact if you also called.');
    setSmsFor(null);
    setSmsText('');
  };

  return (
    <div>
      <PageHeader title="Communication" subtitle="Call candidates, record what happened, and never lose a follow-up. Tap a phone number to open your dialler." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'due', label: 'Follow-ups due', count: due.data?.length },
        { key: 'upcoming', label: 'Planned follow-ups', count: upcoming.data?.length },
        { key: 'find', label: 'Find candidate' },
        { key: 'history', label: 'Call history' },
      ]} />

      {tab === 'due' && (due.loading && !due.data ? <Loading /> : due.error ? <ErrorBox message={due.error} onRetry={due.reload} /> : !due.data?.length ? <Empty title="No follow-up calls due" hint="When you record a call with a follow-up date, it will appear here on that day." /> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{due.data.map((c) => <CandidateRow key={c.id} c={c} onCall={setCallFor} onSms={setSmsFor} sms={smsOn} />)}</ul>
      ))}

      {tab === 'upcoming' && (upcoming.loading && !upcoming.data ? <Loading /> : !upcoming.data?.length ? <Empty title="No planned follow-ups" /> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{upcoming.data.map((c) => <CandidateRow key={c.id} c={c} onCall={setCallFor} onSms={setSmsFor} sms={smsOn} />)}</ul>
      ))}

      {tab === 'find' && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, phone, town, job, qualification..." aria-label="Search candidates" />
            </div>
            <Select className="!w-auto" value={district} onChange={(e) => setDistrict(e.target.value)} aria-label="District"><option value="">Any district</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select>
            <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option>{Object.entries(CANDIDATE_STATUS).filter(([k]) => k !== 'converted').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          </div>
          {find.loading && !find.data ? <Loading /> : find.error ? <ErrorBox message={find.error} onRetry={find.reload} /> : !find.data?.rows.length ? <Empty title="No candidates found" hint="Search by location to find everyone registered in an area, whatever job they applied for." /> : (
            <>
              <p className="mb-2 text-sm text-slate-500">{find.data.total} found</p>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{find.data.rows.map((c) => <CandidateRow key={c.id} c={c} onCall={setCallFor} onSms={setSmsFor} sms={smsOn} />)}</ul>
              <Pager page={page} pageSize={PAGE} total={find.data.total} onChange={setPage} />
            </>
          )}
        </>
      )}

      {tab === 'history' && (
        <>
          <div className="mb-3"><Select className="!w-auto" value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome"><option value="">All outcomes</option>{Object.entries(CALL_OUTCOMES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
          {history.loading && !history.data ? <Loading /> : history.error ? <ErrorBox message={history.error} onRetry={history.reload} /> : !history.data?.rows.length ? <Empty title="No calls recorded yet" /> : (
            <>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {history.data.rows.map((l) => (
                  <li key={l.id} className="p-3.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/people/candidates/${l.candidate.id}`} className="font-medium hover:underline">{l.candidate.full_name}</Link>
                      <CallOutcomeBadge value={l.outcome} />
                      <span className="text-xs text-slate-500">{l.channel === 'whatsapp' ? 'WhatsApp' : 'Phone'} {l.phone_called}</span>
                    </div>
                    {l.notes && <p className="text-slate-600">{l.notes}</p>}
                    <p className="text-xs text-slate-500">{fmtDateTime(l.called_at)} by {l.officer?.full_name ?? 'unknown'}{l.next_follow_up ? ` - follow up ${fmtDate(l.next_follow_up)}` : ''}</p>
                  </li>
                ))}
              </ul>
              <Pager page={page} pageSize={PAGE} total={history.data.total} onChange={setPage} />
            </>
          )}
        </>
      )}

      <Card className="mt-6" title="Integrations">
        <p className="text-sm text-slate-600">
          Calls open your phone&apos;s dialler, so the system cannot know whether a call was answered; always record the outcome yourself.
          WhatsApp links open the WhatsApp app with the number filled in.
        </p>
        <p className="mt-2 text-sm">
          SMS gateway: {smsOn ? <Badge tone="green">Configured</Badge> : <Badge>Not configured</Badge>}
          {!smsOn && <span className="text-slate-500"> Set <code>SMS_WEBHOOK_URL</code> and <code>SMS_API_KEY</code> on the server (see README) to enable SMS buttons.</span>}
        </p>
      </Card>

      <CallModal candidate={callFor} onClose={() => setCallFor(null)} onSaved={refresh} />
      <Modal open={!!smsFor} title={`SMS to ${smsFor?.full_name ?? ''}`} onClose={() => setSmsFor(null)}>
        <form onSubmit={sendSms} className="space-y-3">
          <Field label="Message" hint={`${smsText.length}/480 characters`}><Textarea value={smsText} onChange={(e) => setSmsText(e.target.value)} maxLength={480} required /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setSmsFor(null)}>Cancel</Button><Button type="submit" loading={smsBusy} disabled={!smsText.trim()}>Send SMS</Button></div>
        </form>
      </Modal>
    </div>
  );
}

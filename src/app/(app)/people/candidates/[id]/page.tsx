'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Lock, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { CANDIDATE_STATUS, DISTRICTS, JOB_CATEGORIES, MANUAL_CANDIDATE_STATUSES } from '@/lib/constants';
import { errMsg, fmtDate, fmtDateTime, todayISO } from '@/lib/utils';
import {
  Badge, Button, Card, ConfirmModal, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea, useToast,
} from '@/components/ui';
import { CallOutcomeBadge, CandidateStatusBadge, InterviewBadge } from '@/components/badges';
import { IdStatus } from '@/components/id-photo';
import { CallModal, DL, DocumentsPanel, PhoneLink, Timeline } from '@/components/common';

type Cand = {
  id: string; full_name: string; national_id: string | null; gender: string | null; date_of_birth: string | null; phone: string; alt_phone: string | null;
  email: string | null; district: string | null; town: string | null; address: string | null; status: string;
  next_follow_up: string | null; created_at: string; is_sample: boolean;
  home_village: string | null; village_headman: string | null; traditional_authority: string | null; home_district: string | null;
  nok_name: string | null; nok_phone: string | null; nok_relationship: string | null;
};
type Sens = { criminal_record: string; criminal_details: string | null; health_complications: string; health_details: string | null; updated_at: string };
const YES_NO: Record<string, string> = { not_asked: 'Not asked yet', none: 'No', yes: 'Yes', not_disclosed: 'Prefers not to say' };
type App = {
  id: string; application_no: string; position: string; job_category: string | null; applied_on: string; hr_comments: string | null;
  interviews: { id: string; interview_date: string; outcome: string; interviewer: string | null; comments: string | null }[];
};
type Qual = { id: string; kind: string; title: string; institution: string | null; period: string | null };

function Detail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { isManagement } = useAuth();
  const [tab, setTab] = useState('overview');
  const [modal, setModal] = useState<null | 'status' | 'edit' | 'app' | 'convert' | 'qual' | 'delete' | 'sens'>(null);
  const [interviewFor, setInterviewFor] = useState<App | null>(null);
  const [callOpen, setCallOpen] = useState(false);

  const q = useQuery(async () => {
    const [c, apps, quals, calls, hist, emp, sens] = await Promise.all([
      supabase.from('candidates').select('*').eq('id', id).maybeSingle(),
      supabase.from('applications').select('*, interviews(*)').eq('candidate_id', id).order('applied_on', { ascending: false }),
      supabase.from('qualifications').select('*').eq('candidate_id', id).order('created_at'),
      supabase.from('call_logs').select('*, officer:officer_id(full_name)').eq('candidate_id', id).order('called_at', { ascending: false }),
      supabase.from('candidate_status_history').select('*, by:changed_by(full_name)').eq('candidate_id', id).order('changed_at', { ascending: false }),
      supabase.from('employees').select('id, employee_no').eq('candidate_id', id).maybeSingle(),
      supabase.from('candidate_sensitive').select('*').eq('candidate_id', id).maybeSingle(),
    ]);
    for (const r of [c, apps, quals, calls, hist]) if (r.error) throw r.error;
    return {
      cand: c.data as Cand | null,
      apps: (apps.data ?? []) as App[],
      quals: (quals.data ?? []) as Qual[],
      calls: (calls.data ?? []) as { id: string; called_at: string; phone_called: string; channel: string; outcome: string; notes: string | null; next_follow_up: string | null; officer: { full_name: string } | null }[],
      hist: (hist.data ?? []) as { id: string; status: string; note: string | null; changed_at: string; by: { full_name: string } | null }[],
      emp: emp.data as { id: string; employee_no: string } | null,
      sens: (sens.data ?? null) as Sens | null,
    };
  }, [id]);

  useEffect(() => {
    if (sp.get('addApplication') && q.data) setModal('app');
    // only react once the data has loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!q.data]);

  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <ErrorBox message={q.error} onRetry={q.reload} />;
  const d = q.data!;
  if (!d.cand) return <Empty title="Candidate not found" hint="The record may have been removed." />;
  const c = d.cand;
  const converted = c.status === 'converted';

  return (
    <div>
      <PageHeader
        title={c.full_name}
        subtitle={[d.apps[0]?.position, [c.town, c.district].filter(Boolean).join(', ')].filter(Boolean).join(' - ')}
        actions={
          <>
            <CandidateStatusBadge value={c.status} />
            {c.is_sample && <Badge tone="amber">Sample data</Badge>}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PhoneLink phone={c.phone} onCall={() => setTimeout(() => setCallOpen(true), 400)} />
        {c.alt_phone && <PhoneLink phone={c.alt_phone} />}
        <IdStatus candidateId={c.id} />
        <span className="flex-1" />
        <Link href={`/communication/queries?new=${c.id}`} className="btn-secondary btn-sm">Raise query</Link>
        {!converted && <Button variant="secondary" small onClick={() => setCallOpen(true)}><Phone className="h-3.5 w-3.5" /> Record call</Button>}
        <Button variant="secondary" small onClick={() => setModal('edit')}><Pencil className="h-3.5 w-3.5" /> Edit details</Button>
        {!converted && <Button variant="secondary" small onClick={() => setModal('status')}>Change status</Button>}
        {c.status === 'selected' && <Button small onClick={() => setModal('convert')}>Register as employee</Button>}
        {d.emp && (
          <Link href={`/people/employees/${d.emp.id}`} className="btn-primary btn-sm">Open employee profile ({d.emp.employee_no})</Link>
        )}
      </div>

      {c.next_follow_up && !converted && (
        <p className={`mb-4 rounded-lg px-3 py-2 text-sm ${c.next_follow_up <= todayISO() ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
          Follow-up call {c.next_follow_up <= todayISO() ? 'due' : 'planned'}: {fmtDate(c.next_follow_up)}
        </p>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'applications', label: 'Applications', count: d.apps.length },
          { key: 'qualifications', label: 'Qualifications', count: d.quals.length },
          { key: 'contact', label: 'Contact history', count: d.calls.length },
          { key: 'history', label: 'Status history', count: d.hist.length },
          { key: 'documents', label: 'Documents' },
        ]}
      />

      {tab === 'overview' && (
        <Card title="Personal information">
          <DL
            items={[
              ['Full name', c.full_name], ['National ID number', c.national_id], ['Phone', <PhoneLink key="p" phone={c.phone} />], ['Alternative phone', c.alt_phone ? <PhoneLink key="a" phone={c.alt_phone} /> : null],
              ['Email', c.email], ['Gender', c.gender], ['Date of birth', c.date_of_birth ? fmtDate(c.date_of_birth) : null],
              ['District', c.district], ['Town / area', c.town], ['Residential address', c.address], ['Registered', fmtDate(c.created_at)],
            ]}
          />
          <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-900">Home village address</h3>
          <DL items={[['Village', c.home_village], ['Village headman', c.village_headman], ['Traditional Authority', c.traditional_authority], ['District', c.home_district]]} />
          <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-900">Next of kin</h3>
          <DL items={[['Name', c.nok_name], ['Phone', c.nok_phone ? <PhoneLink key="nok" phone={c.nok_phone} /> : null], ['Relationship', c.nok_relationship]]} />
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Lock className="h-4 w-4" /> Sensitive information</h3>
              <Button variant="secondary" small onClick={() => setModal('sens')}>Update</Button>
            </div>
            <DL
              items={[
                ['Criminal record', d.sens ? YES_NO[d.sens.criminal_record] : 'Not asked yet'],
                ['Criminal record details', d.sens?.criminal_details],
                ['Health complications', d.sens ? YES_NO[d.sens.health_complications] : 'Not asked yet'],
                ['Health details', d.sens?.health_details],
              ]}
            />
            <p className="mt-2 text-xs text-amber-800">Visible to SLS staff only. Not included in reports or exports. Changes are logged.</p>
          </div>
          {isManagement && !d.emp && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <Button variant="ghost" small onClick={() => setModal('delete')} className="text-red-600">
                <Trash2 className="h-3.5 w-3.5" /> Delete this candidate (management only)
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'applications' && (
        <div className="space-y-3">
          <div className="flex justify-end"><Button small onClick={() => setModal('app')}><Plus className="h-3.5 w-3.5" /> Add application</Button></div>
          {d.apps.length === 0 && <Empty title="No applications" />}
          {d.apps.map((a) => (
            <Card
              key={a.id}
              title={<span>{a.position} <span className="ml-1 text-sm font-normal text-slate-500">{a.application_no}</span></span>}
              actions={<Button small variant="secondary" onClick={() => setInterviewFor(a)}>Record interview</Button>}
            >
              <DL items={[['Job category', a.job_category], ['Applied on', fmtDate(a.applied_on)], ['HR comments', a.hr_comments]]} />
              <h4 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Interviews</h4>
              {a.interviews.length === 0 ? (
                <p className="text-sm text-slate-500">No interview recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {[...a.interviews].sort((x, y) => y.interview_date.localeCompare(x.interview_date)).map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-medium">{fmtDate(i.interview_date)}</span>
                      <InterviewBadge value={i.outcome} />
                      {i.interviewer && <span className="text-slate-500">Panel: {i.interviewer}</span>}
                      {i.comments && <span className="w-full text-slate-600">{i.comments}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'qualifications' && (
        <Card title="Qualifications and experience" actions={<Button small onClick={() => setModal('qual')}><Plus className="h-3.5 w-3.5" /> Add</Button>}>
          {d.quals.length === 0 ? (
            <Empty title="Nothing recorded" />
          ) : (
            (['academic', 'professional', 'experience'] as const).map((k) => {
              const list = d.quals.filter((x) => x.kind === k);
              if (!list.length) return null;
              return (
                <div key={k} className="mb-4 last:mb-0">
                  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {k === 'academic' ? 'Academic' : k === 'professional' ? 'Professional' : 'Previous work experience'}
                  </h4>
                  <ul className="divide-y divide-slate-100">
                    {list.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <strong>{x.title}</strong>
                          {x.institution && <span className="text-slate-600"> - {x.institution}</span>}
                          {x.period && <span className="text-slate-500"> ({x.period})</span>}
                        </span>
                        <button
                          aria-label="Remove" className="text-slate-400 hover:text-red-600"
                          onClick={async () => {
                            const { error } = await supabase.from('qualifications').delete().eq('id', x.id);
                            if (error) toast.error(errMsg(error)); else q.reload();
                          }}
                        ><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </Card>
      )}

      {tab === 'contact' && (
        <Card title="Contact history">
          {d.calls.length === 0 ? (
            <Empty title="No calls recorded yet" hint="Tap the phone number, then record the outcome." />
          ) : (
            <Timeline
              items={d.calls.map((l) => ({
                id: l.id,
                when: l.called_at,
                title: <span className="flex flex-wrap items-center gap-2">{l.channel === 'whatsapp' ? 'WhatsApp' : 'Call'} to {l.phone_called} <CallOutcomeBadge value={l.outcome} /></span>,
                detail: (
                  <>
                    {l.notes && <p>{l.notes}</p>}
                    <p className="text-xs text-slate-500">
                      By {l.officer?.full_name ?? 'unknown'}{l.next_follow_up ? ` - follow up ${fmtDate(l.next_follow_up)}` : ''}
                    </p>
                  </>
                ),
              }))}
            />
          )}
        </Card>
      )}

      {tab === 'history' && (
        <Card title="Status history">
          <Timeline
            items={d.hist.map((h) => ({
              id: h.id, when: h.changed_at,
              title: <CandidateStatusBadge value={h.status} />,
              detail: <span>{h.note ? h.note + ' - ' : ''}<span className="text-xs text-slate-500">by {h.by?.full_name ?? 'system'}</span></span>,
            }))}
          />
        </Card>
      )}

      {tab === 'documents' && (
        <Card><DocumentsPanel owner={{ candidate_id: c.id }} title="CV and documents" /></Card>
      )}

      <CallModal candidate={callOpen ? c : null} onClose={() => setCallOpen(false)} onSaved={q.reload} />
      <StatusModal open={modal === 'status'} cand={c} onClose={() => setModal(null)} onSaved={q.reload} />
      <SensModal open={modal === 'sens'} candidateId={c.id} sens={d.sens} onClose={() => setModal(null)} onSaved={q.reload} />
      <EditModal open={modal === 'edit'} cand={c} onClose={() => setModal(null)} onSaved={q.reload} />
      <AppModal open={modal === 'app'} candidateId={c.id} initialPosition={sp.get('position') ?? ''} onClose={() => setModal(null)} onSaved={() => { setTab('applications'); q.reload(); }} />
      <InterviewModal app={interviewFor} onClose={() => setInterviewFor(null)} onSaved={q.reload} />
      <QualModal open={modal === 'qual'} candidateId={c.id} onClose={() => setModal(null)} onSaved={q.reload} />
      <ConvertModal open={modal === 'convert'} cand={c} onClose={() => setModal(null)} onDone={(empId) => router.push(`/people/employees/${empId}`)} />
      <ConfirmModal
        open={modal === 'delete'} danger title="Delete candidate" confirmLabel="Delete permanently"
        message="This permanently deletes the candidate, their applications, interviews and call history. This cannot be undone."
        onClose={() => setModal(null)}
        onConfirm={async () => {
          const { error } = await supabase.from('candidates').delete().eq('id', c.id);
          if (error) return toast.error(errMsg(error));
          toast.success('Candidate deleted');
          router.replace('/people');
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ modals */
function StatusModal({ open, cand, onClose, onSaved }: { open: boolean; cand: Cand; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState(cand.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setStatus(cand.status === 'converted' ? 'selected' : cand.status); setNote(''); setErr(null); } }, [open, cand.status]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc('set_candidate_status', { p_candidate: cand.id, p_status: status, p_note: note });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Status updated. The previous status is kept in the history.');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Change candidate status" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="New status" required>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {MANUAL_CANDIDATE_STATUSES.map((k) => <option key={k} value={k}>{CANDIDATE_STATUS[k].label}</option>)}
          </Select>
        </Field>
        <Field label="Reason / note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={status === cand.status}>Save status</Button>
        </div>
      </form>
    </Modal>
  );
}

function EditModal({ open, cand, onClose, onSaved }: { open: boolean; cand: Cand; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState(cand);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF(cand); setErr(null); } }, [open, cand]);
  const set = (k: keyof Cand) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (f.full_name.trim().length < 2) return setErr('Enter the full name.');
    if (f.phone.replace(/\D/g, '').length < 9) return setErr('Enter a valid phone number.');
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return setErr('Enter a valid email address.');
    setBusy(true);
    const idRes = await supabase.rpc('set_candidate_national_id', { p_candidate: cand.id, p_national_id: f.national_id ?? '' });
    if (idRes.error) {
      setBusy(false);
      return setErr(/DUPLICATE_ID/.test(idRes.error.message) ? 'That national ID number belongs to another person.' : errMsg(idRes.error));
    }
    const { error } = await supabase.from('candidates').update({
      full_name: f.full_name.trim(), phone: f.phone.trim(), alt_phone: f.alt_phone?.trim() || null, email: f.email?.trim() || null,
      gender: f.gender || null, date_of_birth: f.date_of_birth || null, district: f.district || null, town: f.town?.trim() || null,
      address: f.address?.trim() || null,
      home_village: f.home_village?.trim() || null, village_headman: f.village_headman?.trim() || null,
      traditional_authority: f.traditional_authority?.trim() || null, home_district: f.home_district || null,
      nok_name: f.nok_name?.trim() || null, nok_phone: f.nok_phone?.trim() || null, nok_relationship: f.nok_relationship?.trim() || null,
    }).eq('id', cand.id);
    setBusy(false);
    if (error) return setErr(error.code === '23505' ? 'That phone number belongs to another candidate.' : errMsg(error));
    toast.success('Details updated');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Edit personal details" onClose={onClose} wide>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required className="sm:col-span-2"><Input value={f.full_name} onChange={set('full_name')} /></Field>
          <Field label="National ID number"><Input value={f.national_id ?? ''} onChange={set('national_id')} className="font-mono uppercase" /></Field>
          <Field label="Phone" required><Input type="tel" value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Alternative phone"><Input type="tel" value={f.alt_phone ?? ''} onChange={set('alt_phone')} /></Field>
          <Field label="Email"><Input type="email" value={f.email ?? ''} onChange={set('email')} /></Field>
          <Field label="Gender">
            <Select value={f.gender ?? ''} onChange={set('gender')}>
              <option value="">Not recorded</option><option>Male</option><option>Female</option><option>Other</option>
            </Select>
          </Field>
          <Field label="Date of birth"><Input type="date" max={todayISO()} value={f.date_of_birth ?? ''} onChange={set('date_of_birth')} /></Field>
          <Field label="District">
            <Select value={f.district ?? ''} onChange={set('district')}>
              <option value="">Select district</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Town / area"><Input value={f.town ?? ''} onChange={set('town')} /></Field>
          <Field label="Residential address"><Input value={f.address ?? ''} onChange={set('address')} /></Field>
          <p className="text-sm font-semibold text-slate-900 sm:col-span-2">Home village address</p>
          <Field label="Village"><Input value={f.home_village ?? ''} onChange={set('home_village')} /></Field>
          <Field label="Village headman"><Input value={f.village_headman ?? ''} onChange={set('village_headman')} /></Field>
          <Field label="Traditional Authority (T/A)"><Input value={f.traditional_authority ?? ''} onChange={set('traditional_authority')} /></Field>
          <Field label="Home district">
            <Select value={f.home_district ?? ''} onChange={set('home_district')}>
              <option value="">Select district</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}
            </Select>
          </Field>
          <p className="text-sm font-semibold text-slate-900 sm:col-span-2">Next of kin</p>
          <Field label="Name"><Input value={f.nok_name ?? ''} onChange={set('nok_name')} /></Field>
          <Field label="Phone"><Input type="tel" value={f.nok_phone ?? ''} onChange={set('nok_phone')} /></Field>
          <Field label="Relationship"><Input value={f.nok_relationship ?? ''} onChange={set('nok_relationship')} /></Field>
        </div>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}

function InterviewFields({ v, set }: { v: { date: string; outcome: string; who: string; notes: string }; set: (k: 'date' | 'outcome' | 'who' | 'notes', val: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Interview date" required><Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></Field>
      <Field label="Outcome">
        <Select value={v.outcome} onChange={(e) => set('outcome', e.target.value)}>
          <option value="pending">Pending</option><option value="successful">Successful</option>
          <option value="unsuccessful">Unsuccessful</option><option value="absent">Did not attend</option>
        </Select>
      </Field>
      <Field label="Interviewer / panel"><Input value={v.who} onChange={(e) => set('who', e.target.value)} /></Field>
      <Field label="Comments"><Input value={v.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
    </div>
  );
}

function AppModal({ open, candidateId, initialPosition, onClose, onSaved }: { open: boolean; candidateId: string; initialPosition: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [pos, setPos] = useState('');
  const [cat, setCat] = useState('');
  const [applied, setApplied] = useState(todayISO());
  const [comments, setComments] = useState('');
  const [withInt, setWithInt] = useState(false);
  const [iv, setIv] = useState({ date: '', outcome: 'pending', who: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setPos(initialPosition); setCat(''); setApplied(todayISO()); setComments(''); setWithInt(false); setIv({ date: '', outcome: 'pending', who: '', notes: '' }); setErr(null); } }, [open, initialPosition]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!pos.trim()) return setErr('Enter the position applied for.');
    if (withInt && !iv.date) return setErr('Enter the interview date or untick the interview box.');
    setBusy(true);
    const { error } = await supabase.rpc('add_application', {
      p_candidate: candidateId,
      p_application: { position: pos, job_category: cat, applied_on: applied, hr_comments: comments },
      p_interview: withInt ? { interview_date: iv.date, outcome: iv.outcome, interviewer: iv.who, comments: iv.notes } : null,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Application added');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Add another application" onClose={onClose} wide>
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-slate-500">The person keeps the same profile; only a new application is added.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Position applied for" required><Input value={pos} onChange={(e) => setPos(e.target.value)} /></Field>
          <Field label="Job category">
            <Select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Select category</option>{JOB_CATEGORIES.map((j) => <option key={j}>{j}</option>)}</Select>
          </Field>
          <Field label="Date of application"><Input type="date" max={todayISO()} value={applied} onChange={(e) => setApplied(e.target.value)} /></Field>
          <Field label="HR comments"><Input value={comments} onChange={(e) => setComments(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withInt} onChange={(e) => setWithInt(e.target.checked)} /> Record an interview for this application</label>
        {withInt && <InterviewFields v={iv} set={(k, val) => setIv((p) => ({ ...p, [k]: val }))} />}
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Add application</Button>
        </div>
      </form>
    </Modal>
  );
}

function InterviewModal({ app, onClose, onSaved }: { app: App | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [iv, setIv] = useState({ date: todayISO(), outcome: 'pending', who: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (app) { setIv({ date: todayISO(), outcome: 'pending', who: '', notes: '' }); setErr(null); } }, [app]);
  if (!app) return null;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc('add_interview', {
      p_application: app.id, p_date: iv.date, p_outcome: iv.outcome, p_interviewer: iv.who, p_comments: iv.notes,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Interview recorded');
    onSaved(); onClose();
  };
  return (
    <Modal open title={`Record interview - ${app.position}`} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-3">
        <InterviewFields v={iv} set={(k, val) => setIv((p) => ({ ...p, [k]: val }))} />
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save interview</Button>
        </div>
      </form>
    </Modal>
  );
}

function QualModal({ open, candidateId, onClose, onSaved }: { open: boolean; candidateId: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ kind: 'academic', title: '', institution: '', period: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF({ kind: 'academic', title: '', institution: '', period: '' }); setErr(null); } }, [open]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setErr('Enter the qualification or job title.');
    setBusy(true);
    const { error } = await supabase.from('qualifications').insert({
      candidate_id: candidateId, kind: f.kind, title: f.title.trim(), institution: f.institution.trim() || null, period: f.period.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Added');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Add qualification or experience" onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Type">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="academic">Academic qualification</option><option value="professional">Professional qualification</option><option value="experience">Previous work experience</option>
          </Select>
        </Field>
        <Field label={f.kind === 'experience' ? 'Job title' : 'Qualification'} required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={f.kind === 'experience' ? 'Employer' : 'Institution'}><Input value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })} /></Field>
        <Field label="Period"><Input value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} placeholder="e.g. 2019 - 2022" /></Field>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Add</Button>
        </div>
      </form>
    </Modal>
  );
}

function ConvertModal({ open, cand, onClose, onDone }: { open: boolean; cand: Cand; onClose: () => void; onDone: (empId: string) => void }) {
  const toast = useToast();
  const [start, setStart] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setStart(todayISO()); setErr(null); } }, [open]);
  const go = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('convert_candidate_to_employee', { p_candidate: cand.id, p_start_date: start });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Employee registered. You can now assign them to a client company.');
    onDone(data as string);
  };
  return (
    <Modal
      open={open} title={`Register ${cand.full_name} as an employee`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>Register employee</Button></>}
    >
      <p className="mb-3 text-sm text-slate-600">
        A permanent employee ID is generated and all the candidate&apos;s details, qualifications and documents carry over. Nothing needs to be typed again.
      </p>
      <Field label="Employment start date"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      {err && <p className="mt-2 text-sm text-red-600" role="alert">{err}</p>}
    </Modal>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}

function SensModal({ open, candidateId, sens, onClose, onSaved }: { open: boolean; candidateId: string; sens: Sens | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ cr: 'not_asked', crd: '', hc: 'not_asked', hcd: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setF({ cr: sens?.criminal_record ?? 'not_asked', crd: sens?.criminal_details ?? '', hc: sens?.health_complications ?? 'not_asked', hcd: sens?.health_details ?? '' });
      setErr(null);
    }
  }, [open, sens]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc('save_candidate_sensitive', {
      p_candidate: candidateId, p_criminal: f.cr, p_criminal_details: f.crd, p_health: f.hc, p_health_details: f.hcd,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Saved');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Criminal record and health" onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Sensitive information. Record only what the person tells you. Changes are logged.</p>
        <Field label="Criminal record">
          <Select value={f.cr} onChange={(e) => setF({ ...f, cr: e.target.value })}>
            {Object.entries(YES_NO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {f.cr === 'yes' && <Field label="Details"><Textarea phrases="detail" value={f.crd} onChange={(e) => setF({ ...f, crd: e.target.value })} /></Field>}
        <Field label="Health complications">
          <Select value={f.hc} onChange={(e) => setF({ ...f, hc: e.target.value })}>
            {Object.entries(YES_NO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {f.hc === 'yes' && <Field label="Details"><Textarea phrases="detail" value={f.hcd} onChange={(e) => setF({ ...f, hcd: e.target.value })} /></Field>}
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

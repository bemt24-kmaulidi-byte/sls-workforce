'use client';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Camera, FileText, MessageCircle, Phone, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useDebounced, useQuery, unwrap } from '@/lib/hooks';
import { cleanSearch, errMsg, fmtDate, fmtDateTime, telHref, todayISO, waHref } from '@/lib/utils';
import { ALLOWED_EXT, compressImage, deleteDocument, openDocument, uploadDocument, type DocOwner } from '@/lib/storage';
import { CALL_OUTCOMES, DOC_TYPES } from '@/lib/constants';
import { Button, Empty, Field, Input, Loading, Modal, Select, Textarea, useToast } from './ui';

/* ------------------------------------------------------------------ phone link */
/** Clickable number: opens the phone's dialler. Optional shortcut to record the call afterwards. */
export function PhoneLink({
  phone, onCall, whatsapp = true,
}: { phone?: string | null; onCall?: () => void; whatsapp?: boolean }) {
  if (!phone) return <span className="text-slate-400">-</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <a
        href={telHref(phone)}
        onClick={() => onCall?.()}
        className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
      >
        <Phone className="h-3.5 w-3.5" />
        {phone}
      </a>
      {whatsapp && (
        <a
          href={waHref(phone)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`WhatsApp ${phone}`}
          title="Open WhatsApp"
          className="text-emerald-600 hover:text-emerald-700"
        >
          <MessageCircle className="h-4 w-4" />
        </a>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ call logging */
export function CallModal({
  candidate, onClose, onSaved,
}: {
  candidate: { id: string; full_name: string; phone: string; alt_phone?: string | null } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [number, setNumber] = useState('');
  const [channel, setChannel] = useState('phone');
  const [outcome, setOutcome] = useState('');
  const [notes, setNotes] = useState('');
  const [follow, setFollow] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (candidate) {
      setNumber(candidate.phone);
      setChannel('phone');
      setOutcome('');
      setNotes('');
      setFollow('');
      setErr(null);
    }
  }, [candidate]);

  if (!candidate) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!outcome) return setErr('Choose what happened with the call.');
    if (follow && follow < todayISO()) return setErr('Follow-up date cannot be in the past.');
    if (outcome === 'callback_requested' && !follow) return setErr('Set the date to call back.');
    setBusy(true);
    setErr(null);
    const { error } = await supabase.from('call_logs').insert({
      candidate_id: candidate.id,
      phone_called: number,
      channel,
      outcome,
      notes: notes.trim() || null,
      next_follow_up: follow || null,
      officer_id: user?.id,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Call recorded');
    onSaved();
    onClose();
  };

  const numbers = [candidate.phone, candidate.alt_phone].filter(Boolean) as string[];
  return (
    <Modal open title={`Record call - ${candidate.full_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          Use the phone number link first to place the call, then record what happened. The system cannot tell by itself whether a
          call was answered.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Number called">
            <Select value={number} onChange={(e) => setNumber(e.target.value)}>
              {numbers.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Field>
          <Field label="Contact method">
            <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="phone">Phone call</option>
              <option value="whatsapp">WhatsApp</option>
            </Select>
          </Field>
        </div>
        <Field label="Call outcome" required>
          <Select value={outcome} onChange={(e) => setOutcome(e.target.value)} required>
            <option value="">Select outcome...</option>
            {Object.entries(CALL_OUTCOMES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Follow-up notes">
          <Textarea phrases="call" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </Field>
        <Field label="Next follow-up date" hint="Leave empty if no further call is needed.">
          <Input type="date" min={todayISO()} value={follow} onChange={(e) => setFollow(e.target.value)} />
        </Field>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save call record</Button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ employee picker */
export type PickedEmployee = {
  id: string; employee_no: string; full_name: string; company_name: string | null; job_position: string | null;
  availability_status: string; employment_status: string; deployment_id: string | null;
};

export function EmployeePicker({
  value, onChange, label = 'Employee', only, required = true,
}: {
  value: PickedEmployee | null;
  onChange: (e: PickedEmployee | null) => void;
  label?: string;
  only?: 'deployed' | 'undeployed';
  required?: boolean;
}) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [results, setResults] = useState<PickedEmployee[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = cleanSearch(dq);
    if (term.length < 2) return setResults([]);
    let cancelled = false;
    setBusy(true);
    let query = supabase
      .from('employee_overview')
      .select('id, employee_no, full_name, company_name, job_position, availability_status, employment_status, deployment_id')
      .or(`full_name.ilike.%${term}%,employee_no.ilike.%${term}%,phone.ilike.%${term}%`)
      .limit(8);
    if (only === 'deployed') query = query.not('deployment_id', 'is', null);
    if (only === 'undeployed') query = query.is('deployment_id', null);
    query.then(({ data }) => {
      if (!cancelled) {
        setResults((data as PickedEmployee[]) ?? []);
        setBusy(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dq, only]);

  if (value) {
    return (
      <Field label={label} required={required}>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
          <span>
            <strong>{value.full_name}</strong> <span className="text-slate-500">({value.employee_no})</span>
            {value.company_name && <span className="text-slate-500"> - {value.company_name}</span>}
          </span>
          <button type="button" onClick={() => onChange(null)} aria-label="Change employee" className="text-slate-500 hover:text-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      </Field>
    );
  }
  return (
    <Field label={label} required={required} hint="Type at least 2 letters of the name, employee ID or phone number.">
      <div className="relative">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee..." autoComplete="off" />
        {(results.length > 0 || busy) && (
          <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
            {busy && <li className="px-3 py-2 text-sm text-slate-500">Searching...</li>}
            {results.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() => {
                    onChange(r);
                    setQ('');
                    setResults([]);
                  }}
                >
                  <span className="font-medium">{r.full_name}</span>{' '}
                  <span className="text-slate-500">
                    {r.employee_no} - {r.company_name ?? 'Not deployed'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  );
}

/** Loads one employee for pre-filling a form from ?employee=ID */
export async function fetchEmployee(id: string): Promise<PickedEmployee | null> {
  const { data } = await supabase
    .from('employee_overview')
    .select('id, employee_no, full_name, company_name, job_position, availability_status, employment_status, deployment_id')
    .eq('id', id)
    .maybeSingle();
  return (data as PickedEmployee) ?? null;
}

/* ------------------------------------------------------------------ documents */
export function DocumentsPanel({
  owner, types = DOC_TYPES, title = 'Documents',
}: { owner: DocOwner; types?: string[]; title?: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState(types[0]);
  const [busy, setBusy] = useState(false);
  const ownerKey = JSON.stringify(owner);

  const { data, loading, reload } = useQuery(async () => {
    let q = supabase.from('documents').select('*').order('created_at', { ascending: false });
    if (owner.candidate_id) q = q.eq('candidate_id', owner.candidate_id);
    if (owner.employee_id) q = q.eq('employee_id', owner.employee_id);
    if (owner.leave_id) q = q.eq('leave_id', owner.leave_id);
    return unwrap(q);
  }, [ownerKey]);

  const onFile = async (file?: File) => {
    if (!file || !user) return;
    setBusy(true);
    try {
      await uploadDocument(await compressImage(file), docType, owner, user.id);
      toast.success('Document uploaded');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
      if (camRef.current) camRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <h3 className="mr-auto text-sm font-semibold text-slate-900">{title}</h3>
        <Select value={docType} onChange={(e) => setDocType(e.target.value)} className="!w-auto" aria-label="Document type">
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept={ALLOWED_EXT.map((e) => '.' + e).join(',')}
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <Button variant="secondary" small loading={busy} onClick={() => camRef.current?.click()}>
          <Camera className="h-3.5 w-3.5" /> Take photo
        </Button>
        <Button variant="secondary" small loading={busy} onClick={() => fileRef.current?.click()}>
          <Upload className="h-3.5 w-3.5" /> Upload
        </Button>
      </div>
      {loading ? (
        <Loading />
      ) : !data || (data as unknown[]).length === 0 ? (
        <Empty title="No documents yet" hint={`PDF, image, Word or Excel files up to 10 MB.`} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {(data as { id: string; doc_type: string; file_name: string; storage_path: string; created_at: string }[]).map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
              <button
                className="min-w-0 flex-1 truncate text-left font-medium text-brand-700 hover:underline"
                onClick={() => openDocument(d.storage_path).catch((e) => toast.error(errMsg(e)))}
              >
                {d.file_name}
              </button>
              <span className="hidden text-xs text-slate-500 sm:inline">
                {d.doc_type} - {fmtDate(d.created_at)}
              </span>
              <button
                aria-label="Delete document"
                className="text-slate-400 hover:text-red-600"
                onClick={async () => {
                  if (!confirm(`Delete ${d.file_name}?`)) return;
                  try {
                    await deleteDocument(d.id, d.storage_path);
                    reload();
                  } catch (e) {
                    toast.error(errMsg(e));
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ small helpers */
export function DL({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt>
          <dd className="mt-0.5 text-sm text-slate-900">{v || <span className="text-slate-400">-</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Timeline({
  items,
}: { items: { id: string; when: string; title: ReactNode; detail?: ReactNode }[] }) {
  if (!items.length) return <Empty title="Nothing recorded yet" />;
  return (
    <ol className="relative ml-2 space-y-4 border-l border-slate-200 pl-5">
      {items.map((i) => (
        <li key={i.id} className="relative">
          <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
          <p className="text-xs text-slate-500">{fmtDateTime(i.when)}</p>
          <div className="text-sm font-medium text-slate-900">{i.title}</div>
          {i.detail && <div className="text-sm text-slate-600">{i.detail}</div>}
        </li>
      ))}
    </ol>
  );
}

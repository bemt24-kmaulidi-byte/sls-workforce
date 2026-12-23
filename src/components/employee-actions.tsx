'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { errMsg, todayISO } from '@/lib/utils';
import { LEAVE_KINDS, LEAVE_NEEDS_APPROVAL, MANUAL_AVAILABILITY, AVAILABILITY } from '@/lib/constants';
import { uploadDocument, validateFile } from '@/lib/storage';
import { Button, Field, Input, Modal, Select, Textarea, useToast } from './ui';
import { EmployeePicker, type PickedEmployee } from './common';

type BaseProps = {
  open: boolean;
  employee?: PickedEmployee | null;
  onClose: () => void;
  onSaved: () => void;
};

/** Shared wrapper: employee picker (when none given), error line and footer buttons. */
function ActionModal({
  open, title, employee, onClose, submitLabel, busy, error, onSubmit, children, need = 'any',
}: {
  open: boolean; title: string; employee?: PickedEmployee | null; onClose: () => void; submitLabel: string; busy: boolean;
  error: string | null; onSubmit: (emp: PickedEmployee) => void; children: (emp: PickedEmployee) => React.ReactNode;
  need?: 'any' | 'deployed';
}) {
  const [picked, setPicked] = useState<PickedEmployee | null>(employee ?? null);
  useEffect(() => {
    if (open) setPicked(employee ?? null);
  }, [open, employee]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (picked) onSubmit(picked);
  };
  return (
    <Modal open={open} title={title} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {!employee && <EmployeePicker value={picked} onChange={setPicked} only={need === 'deployed' ? 'deployed' : undefined} />}
        {picked ? (
          <>
            {employee && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <strong>{picked.full_name}</strong> <span className="text-slate-500">({picked.employee_no})</span>
                {picked.company_name && <span className="text-slate-500"> - {picked.company_name}</span>}
              </p>
            )}
            {children(picked)}
          </>
        ) : (
          !employee && <p className="text-sm text-slate-500">Choose an employee to continue.</p>
        )}
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!picked}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ availability */
export function AvailabilityModal({ open, employee, onClose, onSaved }: BaseProps) {
  const toast = useToast();
  const [status, setStatus] = useState('available');
  const [verification, setVerification] = useState('reported');
  const [reason, setReason] = useState('');
  const [expected, setExpected] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStatus('available'); setVerification('reported'); setReason(''); setExpected(''); setNotes(''); setErr(null);
    }
  }, [open]);

  const save = async (emp: PickedEmployee) => {
    setErr(null);
    if (status !== 'available' && !reason.trim()) return setErr('Give the reason the employee is not available.');
    if (expected && expected < todayISO()) return setErr('Expected return date cannot be in the past.');
    setBusy(true);
    const { error } = await supabase.rpc('record_availability', {
      p_employee: emp.id, p_status: status, p_verification: verification, p_reason: reason,
      p_expected: expected || null, p_notes: notes,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success(status === 'available' ? 'Employee marked available' : 'Availability recorded');
    onSaved();
    onClose();
  };

  return (
    <ActionModal
      open={open} title="Record workplace availability" employee={employee} onClose={onClose}
      submitLabel="Save" busy={busy} error={err} onSubmit={save} need="deployed"
    >
      {(emp) => (
        <>
          {emp.employment_status === 'suspended' && (
            <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              This employee is under formal suspension. Only management can lift it from Leave, Excuses & Suspensions.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Availability status" required>
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                {MANUAL_AVAILABILITY.map((k) => <option key={k} value={k}>{AVAILABILITY[k].label}</option>)}
              </Select>
            </Field>
            <Field label="Reported or verified?" required hint="Verified means HR or the client confirmed it.">
              <Select value={verification} onChange={(e) => setVerification(e.target.value)}>
                <option value="reported">Reported</option>
                <option value="verified">Verified</option>
              </Select>
            </Field>
          </div>
          {status !== 'available' && (
            <>
              <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              <Field label="Expected return date">
                <Input type="date" min={todayISO()} value={expected} onChange={(e) => setExpected(e.target.value)} />
              </Field>
            </>
          )}
          <p className="text-xs text-slate-500">
            For approved leave, excused absence or medical absence use <strong>Leave, Excuses & Suspensions</strong>. Changing availability never changes employment status.
          </p>
          <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </>
      )}
    </ActionModal>
  );
}

/* ------------------------------------------------------------------ leave / excuse */
export function LeaveModal({ open, employee, onClose, onSaved }: BaseProps) {
  const toast = useToast();
  const { user, isManagement } = useAuth();
  const [kind, setKind] = useState('approved_leave');
  const [reason, setReason] = useState('');
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setKind('approved_leave'); setReason(''); setStart(todayISO()); setEnd(''); setNotes(''); setFile(null); setErr(null);
    }
  }, [open]);

  const save = async (emp: PickedEmployee) => {
    setErr(null);
    if (!start) return setErr('Enter the start date.');
    if (start > todayISO()) return setErr('Record leave on the day it starts.');
    if (end && end < start) return setErr('Expected end date cannot be before the start date.');
    if (file) {
      const p = validateFile(file);
      if (p) return setErr(p);
    }
    setBusy(true);
    const { data, error } = await supabase.rpc('create_leave_record', {
      p_employee: emp.id, p_kind: kind, p_reason: reason, p_start: start, p_expected_end: end || null, p_notes: notes,
    });
    if (error) {
      setBusy(false);
      return setErr(errMsg(error));
    }
    if (file && user) {
      try {
        await uploadDocument(file, kind === 'medical' ? 'Medical note' : 'Letter', { employee_id: emp.id, leave_id: data as string }, user.id);
      } catch (e) {
        toast.error('Record saved, but the document failed to upload: ' + errMsg(e));
      }
    }
    setBusy(false);
    toast.success(LEAVE_NEEDS_APPROVAL.includes(kind) && !isManagement ? 'Recorded. Waiting for management approval.' : 'Recorded');
    onSaved();
    onClose();
  };

  return (
    <ActionModal
      open={open} title="Record leave, excuse or absence" employee={employee} onClose={onClose}
      submitLabel="Save record" busy={busy} error={err} onSubmit={save}
    >
      {() => (
        <>
          <Field label="Type" required>
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(LEAVE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          {LEAVE_NEEDS_APPROVAL.includes(kind) && !isManagement && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This type needs management approval. It will show as awaiting approval.</p>
          )}
          {kind === 'absence_without_notice' && (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              This does not suspend the employee. Formal suspension is a separate, authorised action.
            </p>
          )}
          <Field label={kind === 'medical' ? 'Reason (kept private)' : 'Reason'}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Start date" required><Input type="date" max={todayISO()} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Expected last day away"><Input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <Field label="Supporting document" hint={kind === 'medical' ? 'Visible only to management and you.' : 'Optional'}>
            <input type="file" className="input" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="HR notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </>
      )}
    </ActionModal>
  );
}

/* ------------------------------------------------------------------ suspension request */
export function SuspensionModal({ open, employee, onClose, onSaved }: BaseProps) {
  const toast = useToast();
  const { isManagement } = useAuth();
  const [reason, setReason] = useState('');
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setReason(''); setStart(todayISO()); setEnd(''); setNotes(''); setErr(null); }
  }, [open]);

  const save = async (emp: PickedEmployee) => {
    setErr(null);
    if (!reason.trim()) return setErr('A reason is required for a formal suspension.');
    if (end && end < start) return setErr('Expected end date cannot be before the start date.');
    setBusy(true);
    const { error } = await supabase.rpc('request_suspension', {
      p_employee: emp.id, p_reason: reason, p_start: start, p_expected_end: end || null, p_notes: notes,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success(isManagement ? 'Suspension recorded' : 'Suspension request sent to management');
    onSaved();
    onClose();
  };

  return (
    <ActionModal
      open={open} title={isManagement ? 'Formal suspension' : 'Request formal suspension'} employee={employee}
      onClose={onClose} submitLabel={isManagement ? 'Suspend employee' : 'Send request'} busy={busy} error={err} onSubmit={save}
    >
      {() => (
        <>
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {isManagement
              ? 'The suspension takes effect immediately and the employee cannot be deployed or transferred until it is lifted.'
              : 'A suspension only takes effect once management approves it.'}
          </p>
          <Field label="Reason / administrative classification" required><Textarea phrases="leave" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Start date" required><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Expected end date"><Input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <Field label="HR notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </>
      )}
    </ActionModal>
  );
}

/* ------------------------------------------------------------------ end assignment */
export function EndAssignmentModal({ open, employee, onClose, onSaved }: BaseProps) {
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setDate(todayISO()); setReason(''); setErr(null); }
  }, [open]);

  const save = async (emp: PickedEmployee) => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('end_deployment', { p_employee: emp.id, p_end_date: date, p_reason: reason });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    toast.success('Assignment ended. The employee is now awaiting deployment.');
    onSaved();
    onClose();
  };

  return (
    <ActionModal
      open={open} title="End current assignment" employee={employee} onClose={onClose}
      submitLabel="End assignment" busy={busy} error={err} onSubmit={save} need="deployed"
    >
      {() => (
        <>
          <p className="text-sm text-slate-600">
            The assignment stays in the employee&apos;s history. The employee remains employed and becomes available for a new assignment.
          </p>
          <Field label="End date" required><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Contract completed" /></Field>
        </>
      )}
    </ActionModal>
  );
}

'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { ASSIGNMENT_TYPES, TRANSFER_REASONS } from '@/lib/constants';
import { errMsg, fmtDate, todayISO } from '@/lib/utils';
import { Button, Card, Field, Input, Loading, Select, Textarea, useToast } from './ui';
import { EmployeePicker, fetchEmployee, type PickedEmployee } from './common';

type Opt = { id: string; name: string };

/** Malawi has no daylight saving: local datetime + 02:00 offset. */
const toIso = (local: string) => (local ? new Date(local + ':00+02:00').toISOString() : null);

export function AssignmentForm({ mode }: { mode: 'assign' | 'transfer' }) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const transfer = mode === 'transfer';

  const [emp, setEmp] = useState<PickedEmployee | null>(null);
  const [company, setCompany] = useState(sp.get('company') ?? '');
  const [dept, setDept] = useState('');
  const [place, setPlace] = useState('');
  const [position, setPosition] = useState('');
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [type, setType] = useState('permanent');
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState('');
  const [reportAt, setReportAt] = useState('');
  const [schedule, setSchedule] = useState('');
  const [instr, setInstr] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = sp.get('employee');
    if (id) fetchEmployee(id).then((e) => e && setEmp(e));
  }, [sp]);

  const companies = useQuery(async () => {
    const { data } = await supabase.from('client_companies').select('id, name').eq('is_active', true).order('name');
    return (data ?? []) as Opt[];
  });
  const depts = useQuery(async () => {
    if (!company) return [] as Opt[];
    const { data } = await supabase.from('departments').select('id, name').eq('company_id', company).order('name');
    return (data ?? []) as Opt[];
  }, [company]);
  const places = useQuery(async () => {
    if (!company) return [] as Opt[];
    const { data } = await supabase.from('workplaces').select('id, name').eq('company_id', company).order('name');
    return (data ?? []) as Opt[];
  }, [company]);
  const current = useQuery(async () => {
    if (!transfer || !emp) return null;
    const { data } = await supabase.from('employee_overview').select('company_id, company_name, department_name, workplace_name, job_position, assignment_start').eq('id', emp.id).maybeSingle();
    return data as { company_id: string; company_name: string; department_name: string | null; workplace_name: string | null; job_position: string; assignment_start: string } | null;
  }, [emp?.id, transfer]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!emp) e.emp = 'Choose an employee.';
    if (!company) e.company = 'Choose a client company.';
    if (!position.trim()) e.position = 'Enter the job position.';
    if (!start) e.start = 'Enter the date.';
    if (type === 'temporary' && !end) e.end = 'A temporary assignment needs an end date.';
    if (end && start && end < start) e.end = 'End date cannot be before the start date.';
    if (type === 'scheduled' && !reportAt) e.reportAt = 'Enter the reporting date and time.';
    if (transfer && !reason) e.reason = 'Choose the reason for the movement.';
    if (transfer && current.data && start < current.data.assignment_start) e.start = 'Effective date cannot be before the current assignment started.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!validate() || !emp) return toast.error('Please correct the highlighted fields.');
    setBusy(true);
    const common = {
      p_employee: emp.id, p_company: company, p_department: dept || null, p_workplace: place || null, p_position: position,
      p_supervisor_name: supName, p_supervisor_phone: supPhone, p_type: type, p_end: type === 'permanent' ? null : end || null,
      p_report_at: type === 'scheduled' ? toIso(reportAt) : null, p_schedule: schedule, p_instructions: instr,
    };
    const { error } = transfer
      ? await supabase.rpc('transfer_employee', { ...common, p_effective: start, p_reason: reason, p_notes: notes })
      : await supabase.rpc('assign_employee', { ...common, p_start: start });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success(transfer ? 'Transfer completed. Registers updated.' : 'Employee assigned');
    router.replace(`/people/employees/${emp.id}`);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Card title="Employee">
        <EmployeePicker value={emp} onChange={setEmp} only={transfer ? 'deployed' : 'undeployed'} />
        {errors.emp && <p className="mt-1 text-xs text-red-600">{errors.emp}</p>}
        {emp && emp.employment_status === 'suspended' && <p className="mt-2 text-sm text-rose-700">This employee is under formal suspension and cannot be deployed.</p>}
        {transfer && current.loading && emp && <Loading />}
        {transfer && current.data && (
          <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            <strong>Currently:</strong> {current.data.job_position} at {current.data.company_name}
            {current.data.department_name ? ` / ${current.data.department_name}` : ''}
            {current.data.workplace_name ? ` (${current.data.workplace_name})` : ''}, since {fmtDate(current.data.assignment_start)}. This assignment will be closed and kept in the history.
          </p>
        )}
      </Card>

      <Card title={transfer ? 'New assignment' : 'Assignment'}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client company" required error={errors.company}>
            <Select value={company} onChange={(e) => { setCompany(e.target.value); setDept(''); setPlace(''); }}>
              <option value="">Select company</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Job position" required error={errors.position}><Input value={position} onChange={(e) => setPosition(e.target.value)} /></Field>
          <Field label="Department">
            <Select value={dept} onChange={(e) => setDept(e.target.value)} disabled={!company}>
              <option value="">{company ? 'No department' : 'Choose a company first'}</option>{depts.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Workplace location">
            <Select value={place} onChange={(e) => setPlace(e.target.value)} disabled={!company}>
              <option value="">{company ? 'Not specified' : 'Choose a company first'}</option>{places.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Reporting supervisor / contact"><Input value={supName} onChange={(e) => setSupName(e.target.value)} /></Field>
          <Field label="Supervisor phone"><Input type="tel" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="Assignment type and dates">
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          {Object.entries(ASSIGNMENT_TYPES).map(([k, v]) => (
            <label key={k} className={`cursor-pointer rounded-lg border p-3 text-sm ${type === k ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white'}`}>
              <input type="radio" name="atype" value={k} checked={type === k} onChange={() => setType(k)} className="mr-2" />
              <span className="font-medium">{v.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{v.hint}</span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={transfer ? 'Effective date' : 'Assignment start date'} required error={errors.start}><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          {type !== 'permanent' && (
            <Field label="Assignment end date" required={type === 'temporary'} error={errors.end}><Input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          )}
          {type === 'scheduled' && (
            <Field label="Reporting date and time" required error={errors.reportAt}><Input type="datetime-local" value={reportAt} onChange={(e) => setReportAt(e.target.value)} /></Field>
          )}
          <Field label="Working schedule"><Input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="e.g. Mon-Fri 07:30-16:30" /></Field>
          <Field label="Assignment instructions" className="sm:col-span-2"><Textarea value={instr} onChange={(e) => setInstr(e.target.value)} /></Field>
        </div>
      </Card>

      {transfer && (
        <Card title="Reason for movement">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Reason" required error={errors.reason}>
              <Select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Select reason</option>{TRANSFER_REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
            </Field>
            <Field label="Notes"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </Card>
      )}

      <p className="text-xs text-slate-500">Authorising officer: recorded automatically as the person signed in.</p>
      <div className="flex justify-end gap-2 pb-6">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={busy}>{transfer ? 'Complete transfer' : 'Assign employee'}</Button>
      </div>
    </form>
  );
}

'use client';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { ASSIGNMENT_TYPES, AVAILABILITY } from '@/lib/constants';
import { errMsg, fmtDate } from '@/lib/utils';
import { exportExcel, exportPdf, type Col } from '@/lib/export';
import {
  Badge, Button, Card, Empty, ErrorBox, Field, Input, LinkButton, Loading, Modal, PageHeader, Select, StatCard, Tabs, useToast,
} from '@/components/ui';
import { AvailabilityBadge } from '@/components/badges';
import { DL, PhoneLink } from '@/components/common';
import { CompanyFields, validateCompany, type CompanyValues } from '@/components/company-form';

type Emp = {
  id: string; employee_no: string; full_name: string; phone: string; department_id: string | null; department_name: string | null;
  job_position: string | null; workplace_name: string | null; assignment_type: string | null; assignment_start: string | null;
  assignment_end: string | null; working_schedule: string | null; availability_status: string; verification: string | null;
  ending_soon: boolean; return_overdue: boolean;
};
type Stats = {
  total: number; available: number; verified: number; unavailable: number; excused: number; on_leave: number; suspended: number;
  temporary: number; ending_soon: number; overdue: number; awaiting_reassignment: number; by_department: { name: string; count: number }[];
} | null;

const REGISTER_COLS: Col[] = [
  { key: 'name', label: 'Employee' }, { key: 'no', label: 'Employee ID' }, { key: 'phone', label: 'Phone' },
  { key: 'dept', label: 'Department' }, { key: 'pos', label: 'Job position' }, { key: 'place', label: 'Workplace' },
  { key: 'type', label: 'Assignment type' }, { key: 'start', label: 'Start date' }, { key: 'end', label: 'End date' },
  { key: 'sched', label: 'Reporting schedule' }, { key: 'avail', label: 'Availability' },
];

export default function CompanyRegister() {
  const { id } = useParams<{ id: string }>();
  const { isManagement } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('register');
  const [text, setText] = useState('');
  const [fDept, setFDept] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [edit, setEdit] = useState(false);

  const q = useQuery(async () => {
    const [co, deps, wps, emps, st] = await Promise.all([
      supabase.from('client_companies').select('*').eq('id', id).maybeSingle(),
      supabase.from('departments').select('*').eq('company_id', id).order('name'),
      supabase.from('workplaces').select('*').eq('company_id', id).order('name'),
      supabase.from('employee_overview').select('id, employee_no, full_name, phone, department_id, department_name, job_position, workplace_name, assignment_type, assignment_start, assignment_end, working_schedule, availability_status, verification, ending_soon, return_overdue').eq('company_id', id).order('full_name'),
      supabase.rpc('company_stats', { p_company: id }),
    ]);
    for (const r of [co, deps, wps, emps, st]) if (r.error) throw r.error;
    return {
      co: co.data as (CompanyValues & { id: string; is_active: boolean; is_sample: boolean }) | null,
      deps: (deps.data ?? []) as { id: string; name: string }[],
      wps: (wps.data ?? []) as { id: string; name: string; address: string | null }[],
      emps: (emps.data ?? []) as Emp[],
      stats: st.data as Stats,
    };
  }, [id]);

  const filtered = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (q.data?.emps ?? []).filter((e) => {
      if (fDept && e.department_id !== fDept) return false;
      if (fStatus === 'overdue' ? !e.return_overdue : fStatus === 'ending' ? !e.ending_soon : fStatus && e.availability_status !== fStatus) return false;
      return !t || [e.full_name, e.employee_no, e.phone, e.job_position, e.department_name, e.workplace_name].some((v) => v?.toLowerCase().includes(t));
    });
  }, [q.data, text, fDept, fStatus]);

  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <ErrorBox message={q.error} onRetry={q.reload} />;
  if (!q.data?.co) return <Empty title="Company not found" />;
  const { co, deps, wps } = q.data;
  const s = q.data.stats;

  const exportRows = () =>
    filtered.map((e) => ({
      name: e.full_name, no: e.employee_no, phone: e.phone, dept: e.department_name ?? '', pos: e.job_position ?? '', place: e.workplace_name ?? '',
      type: e.assignment_type ? ASSIGNMENT_TYPES[e.assignment_type]?.label : '', start: fmtDate(e.assignment_start), end: e.assignment_end ? fmtDate(e.assignment_end) : 'Ongoing',
      sched: e.working_schedule ?? '', avail: (AVAILABILITY[e.availability_status]?.label ?? e.availability_status) + (e.verification === 'verified' ? ' (verified)' : ''),
    }));

  return (
    <div>
      <PageHeader
        title={co.name}
        subtitle={[co.town, co.district].filter(Boolean).join(', ')}
        actions={
          <>
            {!co.is_active && <Badge>Inactive</Badge>}
            {co.is_sample && <Badge tone="amber">Sample data</Badge>}
            <LinkButton href={`/deployments/new?company=${co.id}`}>Assign employee here</LinkButton>
            {isManagement && <Button variant="secondary" onClick={() => setEdit(true)}>Edit company</Button>}
          </>
        }
      />

      {s && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Total employees assigned" value={s.total} />
            <StatCard label="Currently available" value={s.available} tone="green" hint={`${s.verified} verified`} />
            <StatCard label="Temporarily unavailable" value={s.unavailable} tone="amber" />
            <StatCard label="On leave" value={s.on_leave} tone="indigo" />
            <StatCard label="Excused" value={s.excused} tone="blue" />
            <StatCard label="Under formal suspension" value={s.suspended} tone="rose" />
            <StatCard label="Temporary assignments" value={s.temporary} tone="purple" />
            <StatCard label="Ending soon" value={s.ending_soon} tone="amber" hint="Next 7 days" />
            <StatCard label="Awaiting reassignment" value={s.awaiting_reassignment} tone="slate" hint="Previously here, now unassigned" />
            <StatCard label="Overdue returns" value={s.overdue} tone="red" />
          </div>
          {s.by_department.length > 0 && (
            <Card title="Workforce by department" className="mb-4">
              <ul className="space-y-2">
                {s.by_department.map((d) => (
                  <li key={d.name} className="grid grid-cols-[minmax(100px,30%)_1fr_auto] items-center gap-2 text-sm">
                    <span className="truncate text-slate-600">{d.name}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${(d.count / Math.max(1, s.total)) * 100}%` }} /></span>
                    <span className="w-8 text-right font-medium">{d.count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'register', label: 'Workforce register', count: q.data.emps.length }, { key: 'details', label: 'Company details' }]} />

      {tab === 'register' && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Input className="min-w-[200px] flex-1 sm:max-w-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search this register..." aria-label="Search register" />
            <Select className="!w-auto" value={fDept} onChange={(e) => setFDept(e.target.value)} aria-label="Department">
              <option value="">All departments</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Select className="!w-auto" value={fStatus} onChange={(e) => setFStatus(e.target.value)} aria-label="Availability">
              <option value="">Any availability</option>
              {['available', 'temporarily_away', 'excused', 'on_leave', 'unavailable', 'suspended'].map((k) => <option key={k} value={k}>{AVAILABILITY[k].label}</option>)}
              <option value="ending">Assignment ending soon</option><option value="overdue">Overdue return</option>
            </Select>
            <span className="flex-1" />
            <Button variant="secondary" disabled={!filtered.length} onClick={() => exportPdf(`${co.name} workforce register`, `Workforce register - ${co.name}`, REGISTER_COLS, exportRows(), [co.town, co.district].filter(Boolean).join(', ')).catch((e) => toast.error(errMsg(e)))}><FileText className="h-4 w-4" /> PDF</Button>
            <Button variant="secondary" disabled={!filtered.length} onClick={() => exportExcel(`${co.name} workforce register`, 'Workforce register', REGISTER_COLS, exportRows()).catch((e) => toast.error(errMsg(e)))}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          </div>
          {filtered.length === 0 ? (
            <Empty title={q.data.emps.length ? 'No employees match' : 'No employees deployed here yet'} hint={q.data.emps.length ? 'Clear the search or filters.' : 'Assign an employee to this company to build its register.'} action={!q.data.emps.length ? <LinkButton href={`/deployments/new?company=${co.id}`}>Assign employee</LinkButton> : undefined} />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>{['Employee', 'Phone', 'Department', 'Position', 'Workplace', 'Type', 'Start', 'End', 'Schedule', 'Availability'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="td"><Link href={`/people/employees/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.full_name}</Link><br /><span className="text-xs text-slate-500">{e.employee_no}</span></td>
                      <td className="td whitespace-nowrap"><PhoneLink phone={e.phone} /></td>
                      <td className="td">{e.department_name ?? '-'}</td>
                      <td className="td">{e.job_position}</td>
                      <td className="td">{e.workplace_name ?? '-'}</td>
                      <td className="td whitespace-nowrap">{e.assignment_type ? ASSIGNMENT_TYPES[e.assignment_type]?.label : '-'}</td>
                      <td className="td whitespace-nowrap">{fmtDate(e.assignment_start)}</td>
                      <td className="td whitespace-nowrap">{e.assignment_end ? fmtDate(e.assignment_end) : 'Ongoing'}{e.ending_soon && <Badge tone="amber" className="ml-1">Soon</Badge>}</td>
                      <td className="td">{e.working_schedule ?? '-'}</td>
                      <td className="td"><AvailabilityBadge value={e.availability_status} />{e.return_overdue && <Badge tone="red" className="ml-1">Overdue</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'details' && (
        <div className="space-y-4">
          <Card title="Company information">
            <DL items={[
              ['Registration details', co.registration_no], ['Physical address', co.address], ['District', co.district], ['Town / location', co.town],
              ['Contact person', co.contact_person], ['Contact telephone', co.contact_phone ? <PhoneLink key="p" phone={co.contact_phone} /> : null],
              ['Email', co.email], ['Administrative notes', co.notes],
            ]} />
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <ListEditor title="Departments" items={deps.map((d) => ({ id: d.id, name: d.name }))} table="departments" companyId={co.id} canEdit={isManagement} onChanged={q.reload} />
            <ListEditor title="Workplace locations" items={wps.map((w) => ({ id: w.id, name: w.name, sub: w.address }))} table="workplaces" companyId={co.id} canEdit={isManagement} onChanged={q.reload} />
          </div>
        </div>
      )}

      <EditCompany open={edit} co={co} onClose={() => setEdit(false)} onSaved={q.reload} />
    </div>
  );
}

function ListEditor({
  title, items, table, companyId, canEdit, onChanged,
}: { title: string; items: { id: string; name: string; sub?: string | null }[]; table: 'departments' | 'workplaces'; companyId: string; canEdit: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await supabase.from(table).insert({ company_id: companyId, name: name.trim() });
    setBusy(false);
    if (error) return toast.error(error.code === '23505' ? 'That name already exists for this company.' : errMsg(error));
    setName('');
    onChanged();
  };
  return (
    <Card title={title}>
      {items.length === 0 ? <p className="text-sm text-slate-500">None added yet.</p> : (
        <ul className="mb-3 divide-y divide-slate-100 text-sm">
          {items.map((i) => <li key={i.id} className="py-2">{i.name}{i.sub && <span className="text-slate-500"> - {i.sub}</span>}</li>)}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={add} className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Add ${table === 'departments' ? 'department' : 'workplace'}`} aria-label={`Add ${title}`} />
          <Button type="submit" variant="secondary" loading={busy}>Add</Button>
        </form>
      )}
    </Card>
  );
}

function EditCompany({ open, co, onClose, onSaved }: { open: boolean; co: CompanyValues & { id: string; is_active: boolean }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<CompanyValues>(co);
  const [active, setActive] = useState(co.is_active);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setV({ ...co, registration_no: co.registration_no ?? '', address: co.address ?? '', district: co.district ?? '', town: co.town ?? '', contact_person: co.contact_person ?? '', contact_phone: co.contact_phone ?? '', email: co.email ?? '', notes: co.notes ?? '' });
    setActive(co.is_active);
    setErrors({});
  }
  if (!open && wasOpen) setWasOpen(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const er = validateCompany(v);
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const { error } = await supabase.from('client_companies').update({
      name: v.name.trim(), registration_no: v.registration_no.trim() || null, address: v.address.trim() || null, district: v.district || null,
      town: v.town.trim() || null, contact_person: v.contact_person.trim() || null, contact_phone: v.contact_phone.trim() || null,
      email: v.email.trim() || null, notes: v.notes.trim() || null, is_active: active,
    }).eq('id', co.id);
    setBusy(false);
    if (error) return toast.error(error.code === '23505' ? 'A company with this name already exists.' : errMsg(error));
    toast.success('Company updated');
    onSaved(); onClose();
  };
  return (
    <Modal open={open} title="Edit client company" onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4" noValidate>
        <CompanyFields v={v} onChange={(k, val) => setV((p) => ({ ...p, [k]: val }))} errors={errors} />
        <Field label="Status" hint="Inactive companies cannot receive new assignments. Their history is kept.">
          <Select value={active ? '1' : '0'} onChange={(e) => setActive(e.target.value === '1')}><option value="1">Active</option><option value="0">Inactive</option></Select>
        </Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save changes</Button></div>
      </form>
    </Modal>
  );
}

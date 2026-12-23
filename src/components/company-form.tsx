'use client';
import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { DISTRICTS } from '@/lib/constants';
import { errMsg } from '@/lib/utils';
import { Button, Card, Field, Input, Select, Textarea } from './ui';

export type CompanyValues = {
  name: string; registration_no: string; address: string; district: string; town: string;
  contact_person: string; contact_phone: string; email: string; notes: string;
};
export const EMPTY_COMPANY: CompanyValues = {
  name: '', registration_no: '', address: '', district: '', town: '', contact_person: '', contact_phone: '', email: '', notes: '',
};

export function validateCompany(v: CompanyValues) {
  const e: Record<string, string> = {};
  if (v.name.trim().length < 2) e.name = 'Enter the company name.';
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) e.email = 'Enter a valid email address.';
  if (v.contact_phone && v.contact_phone.replace(/\D/g, '').length < 9) e.contact_phone = 'Enter a valid phone number.';
  return e;
}

export function CompanyFields({
  v, onChange, errors,
}: { v: CompanyValues; onChange: (k: keyof CompanyValues, val: string) => void; errors: Record<string, string> }) {
  const set = (k: keyof CompanyValues) => (e: { target: { value: string } }) => onChange(k, e.target.value);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Company name" required error={errors.name} className="sm:col-span-2"><Input value={v.name} onChange={set('name')} /></Field>
      <Field label="Registration details" hint="Registration or tax number, where relevant."><Input value={v.registration_no} onChange={set('registration_no')} /></Field>
      <Field label="Physical address"><Input value={v.address} onChange={set('address')} /></Field>
      <Field label="District">
        <Select value={v.district} onChange={set('district')}><option value="">Select district</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select>
      </Field>
      <Field label="Town / location"><Input value={v.town} onChange={set('town')} /></Field>
      <Field label="Contact person"><Input value={v.contact_person} onChange={set('contact_person')} /></Field>
      <Field label="Contact telephone" error={errors.contact_phone}><Input type="tel" value={v.contact_phone} onChange={set('contact_phone')} /></Field>
      <Field label="Email address" error={errors.email}><Input type="email" value={v.email} onChange={set('email')} /></Field>
      <Field label="Administrative notes" className="sm:col-span-2"><Textarea value={v.notes} onChange={set('notes')} /></Field>
    </div>
  );
}

/** Used on the "Register client company" page: company + departments + workplaces in one go. */
export function NewCompanyForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [v, setV] = useState<CompanyValues>(EMPTY_COMPANY);
  const [depts, setDepts] = useState<string[]>(['']);
  const [places, setPlaces] = useState<{ name: string; address: string }[]>([{ name: '', address: '' }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const er = validateCompany(v);
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('client_companies')
      .insert({
        name: v.name.trim(), registration_no: v.registration_no.trim() || null, address: v.address.trim() || null,
        district: v.district || null, town: v.town.trim() || null, contact_person: v.contact_person.trim() || null,
        contact_phone: v.contact_phone.trim() || null, email: v.email.trim() || null, notes: v.notes.trim() || null,
      })
      .select('id')
      .single();
    if (error || !data) {
      setBusy(false);
      return setFormErr(error?.code === '23505' ? 'A company with this name is already registered.' : errMsg(error));
    }
    const dn = [...new Set(depts.map((d) => d.trim()).filter(Boolean))];
    const wn = places.filter((p) => p.name.trim());
    if (dn.length) await supabase.from('departments').insert(dn.map((name) => ({ company_id: data.id, name })));
    if (wn.length) {
      await supabase.from('workplaces').insert(
        wn.map((p) => ({ company_id: data.id, name: p.name.trim(), address: p.address.trim() || null, district: v.district || null })),
      );
    }
    onCreated(data.id);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Card title="Company details"><CompanyFields v={v} onChange={(k, val) => setV((p) => ({ ...p, [k]: val }))} errors={errors} /></Card>
      <Card
        title="Departments"
        actions={<Button type="button" small variant="secondary" onClick={() => setDepts((l) => [...l, ''])}><Plus className="h-3.5 w-3.5" /> Add</Button>}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {depts.map((d, i) => (
            <div key={i} className="flex gap-1">
              <Input value={d} onChange={(e) => setDepts((l) => l.map((x, j) => (j === i ? e.target.value : x)))} placeholder="e.g. Production" aria-label="Department" />
              {depts.length > 1 && <button type="button" aria-label="Remove" onClick={() => setDepts((l) => l.filter((_, j) => j !== i))} className="p-2 text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>}
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="Workplace locations"
        actions={<Button type="button" small variant="secondary" onClick={() => setPlaces((l) => [...l, { name: '', address: '' }])}><Plus className="h-3.5 w-3.5" /> Add</Button>}
      >
        <div className="space-y-2">
          {places.map((p, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input value={p.name} onChange={(e) => setPlaces((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Site name, e.g. Main Factory" aria-label="Workplace name" />
              <Input value={p.address} onChange={(e) => setPlaces((l) => l.map((x, j) => (j === i ? { ...x, address: e.target.value } : x)))} placeholder="Address (optional)" aria-label="Workplace address" />
              {places.length > 1 && <button type="button" aria-label="Remove" onClick={() => setPlaces((l) => l.filter((_, j) => j !== i))} className="p-2 text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>}
            </div>
          ))}
        </div>
      </Card>
      {formErr && <p className="text-sm text-red-600" role="alert">{formErr}</p>}
      <div className="flex justify-end pb-6"><Button type="submit" loading={busy}>Register company</Button></div>
    </form>
  );
}

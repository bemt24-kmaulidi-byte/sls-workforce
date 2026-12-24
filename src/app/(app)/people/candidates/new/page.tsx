'use client';
import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { DISTRICTS, JOB_CATEGORIES, POSITIONS } from '@/lib/constants';
import { errMsg, normalizePhone, todayISO } from '@/lib/utils';
import { uploadDocument, validateFile } from '@/lib/storage';
import { readIdNumber } from '@/lib/ocr';
import { DocSlot, packFiles } from '@/components/doc-capture';
import { IdPhotoPicker } from '@/components/id-photo';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Textarea, useToast } from '@/components/ui';

type Qual = { kind: 'academic' | 'professional' | 'experience'; title: string; institution: string; period: string };
const QUAL_LABEL = { academic: 'Academic qualification', professional: 'Professional qualification' };
const normId = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');
const YES_NO = { not_asked: 'Not asked yet', none: 'No', yes: 'Yes', not_disclosed: 'Prefers not to say' };

function NewCandidate() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();
  const [f, setF] = useState({
    full_name: '', national_id: '', gender: '', date_of_birth: '', phone: '', alt_phone: '', email: '', district: '', town: '', address: '',
    position: '', job_category: '', applied_on: todayISO(), hr_comments: '',
    interview_date: '', outcome: 'pending', interviewer: '', interview_comments: '',
    home_village: '', village_headman: '', traditional_authority: '', home_district: '',
    nok_name: '', nok_phone: '', nok_relationship: '',
    criminal_record: 'not_asked', criminal_details: '', health_complications: 'not_asked', health_details: '',
  });
  const [quals, setQuals] = useState<Qual[]>([
    { kind: 'academic', title: '', institution: '', period: '' },
    { kind: 'experience', title: '', institution: '', period: '' },
  ]);
  const [cvs, setCvs] = useState<File[]>([]);
  const [certs, setCerts] = useState<File[]>([]);
  const [letters, setLetters] = useState<File[]>([]);
  const [forms, setForms] = useState<File[]>([]);
  const [reading, setReading] = useState(false);
  const [autoId, setAutoId] = useState(false);
  const [idFront, setIdFront] = useState<File | null>(null);
  const [idBack, setIdBack] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dupId, setDupId] = useState<string | null>(null);
  const [dupKind, setDupKind] = useState<'phone' | 'id'>('phone');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const autoRead = async (file: File | null) => {
    if (!file || f.national_id.trim()) return;
    setReading(true);
    const n = await readIdNumber(file);
    setReading(false);
    if (n) {
      setF((p) => (p.national_id.trim() ? p : { ...p, national_id: n }));
      setAutoId(true);
    }
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (f.full_name.trim().length < 2) e.full_name = 'Enter the full name.';
    const n = normalizePhone(f.phone);
    if (n.length < 10) e.phone = 'Enter a valid phone number, e.g. 0999 123 456.';
    if (f.alt_phone && normalizePhone(f.alt_phone).length < 10) e.alt_phone = 'Enter a valid phone number.';
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) e.email = 'Enter a valid email address.';
    if (f.date_of_birth && f.date_of_birth > todayISO()) e.date_of_birth = 'Date of birth cannot be in the future.';
    if (f.nok_phone && normalizePhone(f.nok_phone).length < 10) e.nok_phone = 'Enter a valid phone number.';
    if (f.nok_name.trim() && !f.nok_phone.trim()) e.nok_phone = 'Add a phone number for the next of kin.';
    if (f.criminal_record === 'yes' && !f.criminal_details.trim()) e.criminal_details = 'Give details of the criminal record.';
    if (f.health_complications === 'yes' && !f.health_details.trim()) e.health_details = 'Give details of the health complication.';
    if (!f.position.trim()) e.position = 'Enter the position applied for.';
    if (f.interview_date && f.interview_date > todayISO() && f.outcome !== 'pending') e.outcome = 'A future interview can only be "Pending".';
    for (const fl of [...cvs, ...certs, ...letters, ...forms]) {
      const p = validateFile(fl);
      if (p) { e.docs = `${fl.name}: ${p}`; break; }
    }
    if (f.national_id && normId(f.national_id).length < 6) e.national_id = 'This looks too short. Check the ID number on the card.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setDupId(null);
    if (!validate()) return toast.error('Please correct the highlighted fields.');
    setBusy(true);
    const { data, error } = await supabase.rpc('register_candidate', {
      p_candidate: {
        full_name: f.full_name, national_id: f.national_id, gender: f.gender, date_of_birth: f.date_of_birth, phone: f.phone, alt_phone: f.alt_phone,
        email: f.email, district: f.district, town: f.town, address: f.address,
        home_village: f.home_village, village_headman: f.village_headman, traditional_authority: f.traditional_authority,
        home_district: f.home_district, nok_name: f.nok_name, nok_phone: f.nok_phone, nok_relationship: f.nok_relationship,
        criminal_record: f.criminal_record, criminal_details: f.criminal_details,
        health_complications: f.health_complications, health_details: f.health_details,
      },
      p_application: { position: f.position, job_category: f.job_category, applied_on: f.applied_on, hr_comments: f.hr_comments },
      p_interview: f.interview_date
        ? { interview_date: f.interview_date, outcome: f.outcome, interviewer: f.interviewer, comments: f.interview_comments }
        : null,
      p_quals: quals.filter((q) => q.title.trim()),
    });
    if (error) {
      setBusy(false);
      const m = error.message.match(/DUPLICATE(_ID)?:([0-9a-f-]{36})/);
      if (m) {
        setDupId(m[2]);
        setDupKind(m[1] ? 'id' : 'phone');
        return;
      }
      return toast.error(errMsg(error));
    }
    const id = data as string;
    if (user && (cvs.length || certs.length || letters.length || forms.length || idFront || idBack)) {
      const failed: string[] = [];
      const jobs: [File[], string, string][] = [
        [idFront ? [idFront] : [], 'National ID (front)', 'National ID front'],
        [idBack ? [idBack] : [], 'National ID (back)', 'National ID back'],
        [await packFiles(cvs, 'CV'), 'CV', 'CV'],
        [await packFiles(certs, 'Certificates'), 'Certificate', 'Certificates'],
        [await packFiles(letters, 'Application-letter'), 'Application letter', 'Application letter'],
        [await packFiles(forms, 'Contact-form'), 'Contact form', 'Contact form'],
      ];
      for (const [list, type, label] of jobs) {
        for (const file of list) {
          try {
            await uploadDocument(file, type, { candidate_id: id }, user.id);
          } catch (e) {
            failed.push(`${label}: ${errMsg(e)}`);
          }
        }
      }
      if (failed.length) {
        toast.error('Candidate saved, but some files could not be uploaded. Add them from the profile. ' + failed.join('; '));
        router.replace(`/people/candidates/${id}`);
        return;
      }
    }
    toast.success('Candidate registered');
    router.replace(`/people/candidates/${id}`);
  };

  const updQual = (i: number, k: keyof Qual, v: string) => setQuals((l) => l.map((q, j) => (j === i ? { ...q, [k]: v } : q)));

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <PageHeader title="Add candidate" subtitle="Register a person who applied or attended an interview. A phone number can only be registered once." />

      {dupId && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          <p className="font-medium">{dupKind === 'id' ? 'This national ID number is already registered.' : 'This phone number is already registered.'}</p>
          <p className="mt-1">
            To avoid duplicate records, open the existing profile and add a new application there.{' '}
            <Link href={`/people/candidates/${dupId}?addApplication=1&position=${encodeURIComponent(f.position)}`} className="font-semibold underline">
              Open existing profile
            </Link>
          </p>
        </div>
      )}

      <Card title="Personal information">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.full_name} className="sm:col-span-2">
            <Input value={f.full_name} onChange={set('full_name')} autoFocus />
          </Field>
          <Field label="Phone number" required error={errors.phone}>
            <Input type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="0999 123 456" />
          </Field>
          <Field label="Alternative phone" error={errors.alt_phone}>
            <Input type="tel" inputMode="tel" value={f.alt_phone} onChange={set('alt_phone')} />
          </Field>
          <Field label="Email address" error={errors.email}>
            <Input type="email" value={f.email} onChange={set('email')} />
          </Field>
          <Field label="Gender" hint="Record only where relevant and lawfully required.">
            <Select value={f.gender} onChange={set('gender')}>
              <option value="">Not recorded</option>
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </Select>
          </Field>
          <Field label="Date of birth" error={errors.date_of_birth} hint="Only where necessary.">
            <Input type="date" max={todayISO()} value={f.date_of_birth} onChange={set('date_of_birth')} />
          </Field>
          <Field label="District">
            <Select value={f.district} onChange={set('district')}>
              <option value="">Select district</option>
              {DISTRICTS.map((d) => <option key={d}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Town / area of residence">
            <Input value={f.town} onChange={set('town')} placeholder="e.g. Ndirande" />
          </Field>
          <Field label="Residential address">
            <Input value={f.address} onChange={set('address')} />
          </Field>
        </div>
      </Card>

      <Card title="Home village address">
        <p className="mb-3 text-sm text-slate-600">The person&apos;s home village, used to trace and contact family.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Village">
            <Input value={f.home_village} onChange={set('home_village')} placeholder="e.g. Kachere" />
          </Field>
          <Field label="Village headman">
            <Input value={f.village_headman} onChange={set('village_headman')} placeholder="e.g. Gvh Chimwala" />
          </Field>
          <Field label="Traditional Authority (T/A)">
            <Input value={f.traditional_authority} onChange={set('traditional_authority')} placeholder="e.g. T/A Kapeni" />
          </Field>
          <Field label="District">
            <Select value={f.home_district} onChange={set('home_district')}>
              <option value="">Select district</option>
              {DISTRICTS.map((d) => <option key={d}>{d}</option>)}
            </Select>
          </Field>
        </div>
      </Card>

      <Card title="Next of kin">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Full name">
            <Input value={f.nok_name} onChange={set('nok_name')} />
          </Field>
          <Field label="Phone number" error={errors.nok_phone}>
            <Input type="tel" inputMode="tel" value={f.nok_phone} onChange={set('nok_phone')} placeholder="0888 123 456" />
          </Field>
          <Field label="Relationship">
            <Input value={f.nok_relationship} onChange={set('nok_relationship')} list="relationships" placeholder="e.g. Mother" />
          </Field>
          <datalist id="relationships">
            {['Mother', 'Father', 'Wife', 'Husband', 'Brother', 'Sister', 'Son', 'Daughter', 'Uncle', 'Aunt', 'Guardian', 'Friend'].map((r) => <option key={r} value={r} />)}
          </datalist>
        </div>
      </Card>

      <Card title="National ID">
        <p className="mb-3 text-sm text-slate-600">
          Take a photo of the national ID, front and back, with the phone camera. The photos are kept in the private document store and only SLS staff can open them.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <IdPhotoPicker label="Front of ID" file={idFront} onChange={(fl) => { setIdFront(fl); void autoRead(fl); }} />
          <IdPhotoPicker label="Back of ID" file={idBack} onChange={(fl) => { setIdBack(fl); void autoRead(fl); }} />
        </div>
        <div className="mt-4 max-w-sm">
          <Field label="National ID number" error={errors.national_id}
            hint={reading ? 'Reading the number from the photo…' : autoId ? 'Read from the photo. Please check it against the card.' : 'Type it, or take the photo and it is read for you. Each ID can be registered once.'}>
            <Input value={f.national_id} onChange={(e) => { setAutoId(false); set('national_id')(e); }} className="font-mono uppercase tracking-wider" autoComplete="off" />
          </Field>
        </div>
      </Card>

      <Card title="Application">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Position applied for" required error={errors.position}>
            <Input value={f.position} onChange={set('position')} list="positions" autoComplete="off" />
          </Field>
          <datalist id="positions">{POSITIONS.map((p) => <option key={p} value={p} />)}</datalist>
          <Field label="Department / job category">
            <Select value={f.job_category} onChange={set('job_category')}>
              <option value="">Select category</option>
              {JOB_CATEGORIES.map((d) => <option key={d}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Date of application">
            <Input type="date" max={todayISO()} value={f.applied_on} onChange={set('applied_on')} />
          </Field>
          <Field label="HR comments" className="sm:col-span-2">
            <Textarea phrases="hr" value={f.hr_comments} onChange={set('hr_comments')} />
          </Field>
        </div>
      </Card>

      <Card title="Documents (where available)">
        <p className="mb-3 text-sm text-slate-600">Take a photo of each paper with the phone camera, or choose a file. Several photos of one paper are saved together as one PDF.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <DocSlot label="CV" hint="One document" files={cvs} onChange={setCvs} multi />
          <DocSlot label="Certificates" hint="Add a page for each certificate" files={certs} onChange={setCerts} multi />
          <DocSlot label="Application letter" files={letters} onChange={setLetters} multi />
          <DocSlot label="Contact form" files={forms} onChange={setForms} multi />
        </div>
        {errors.docs && <p className="mt-2 text-xs text-red-600">{errors.docs}</p>}
      </Card>

      <Card title="Interview (optional)">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Interview date">
            <Input type="date" value={f.interview_date} onChange={set('interview_date')} />
          </Field>
          <Field label="Outcome" error={errors.outcome}>
            <Select value={f.outcome} onChange={set('outcome')} disabled={!f.interview_date}>
              <option value="pending">Pending</option>
              <option value="successful">Successful</option>
              <option value="unsuccessful">Unsuccessful</option>
              <option value="absent">Did not attend</option>
            </Select>
          </Field>
          <Field label="Interviewer / panel">
            <Input value={f.interviewer} onChange={set('interviewer')} disabled={!f.interview_date} />
          </Field>
          <Field label="Interview comments">
            <Input value={f.interview_comments} onChange={set('interview_comments')} disabled={!f.interview_date} />
          </Field>
        </div>
      </Card>

      <Card
        title="Qualifications"
        actions={
          <Button type="button" variant="secondary" small onClick={() => setQuals((l) => [...l, { kind: 'academic', title: '', institution: '', period: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Add row
          </Button>
        }
      >
        <div className="space-y-3">
          {quals.map((q, i) => q.kind === 'experience' ? null : (
            <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[170px_1fr_1fr_120px_auto]">
              <Select value={q.kind} onChange={(e) => updQual(i, 'kind', e.target.value)} aria-label="Type">
                {Object.entries(QUAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
              <Input value={q.title} onChange={(e) => updQual(i, 'title', e.target.value)} placeholder="Qualification, e.g. MSCE" aria-label="Title" />
              <Input value={q.institution} onChange={(e) => updQual(i, 'institution', e.target.value)} placeholder="School / institution" aria-label="Institution" />
              <Input value={q.period} onChange={(e) => updQual(i, 'period', e.target.value)} placeholder="Year" aria-label="Period" />
              <button type="button" aria-label="Remove row" onClick={() => setQuals((l) => l.filter((_, j) => j !== i))} className="justify-self-end rounded p-2 text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Work experience"
        actions={
          <Button type="button" variant="secondary" small onClick={() => setQuals((l) => [...l, { kind: 'experience', title: '', institution: '', period: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Add job
          </Button>
        }
      >
        <div className="space-y-3">
          {quals.every((q) => q.kind !== 'experience') && <p className="text-sm text-slate-500">No previous jobs added. Use &quot;Add job&quot; to record past employment.</p>}
          {quals.map((q, i) => q.kind !== 'experience' ? null : (
            <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_160px_auto]">
              <Input value={q.title} onChange={(e) => updQual(i, 'title', e.target.value)} placeholder="Job title / work done" aria-label="Job title" list="positions" />
              <Input value={q.institution} onChange={(e) => updQual(i, 'institution', e.target.value)} placeholder="Employer" aria-label="Employer" />
              <Input value={q.period} onChange={(e) => updQual(i, 'period', e.target.value)} placeholder="Period, e.g. 2019-2022" aria-label="Period" />
              <button type="button" aria-label="Remove job" onClick={() => setQuals((l) => l.filter((_, j) => j !== i))} className="justify-self-end rounded p-2 text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Criminal record and health">
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          Sensitive information. Ask politely, record only what the person tells you, and keep it confidential. It is shown only to SLS staff, is never included in reports or exports, and every change is logged.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Field label="Has the person ever been convicted of a crime?">
              <Select value={f.criminal_record} onChange={set('criminal_record')}>
                {Object.entries(YES_NO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            {f.criminal_record === 'yes' && (
              <Field label="Details" error={errors.criminal_details}>
                <Textarea phrases="detail" value={f.criminal_details} onChange={set('criminal_details')} placeholder="What for, when, and the outcome" />
              </Field>
            )}
          </div>
          <div className="space-y-2">
            <Field label="Any health complications?">
              <Select value={f.health_complications} onChange={set('health_complications')}>
                {Object.entries(YES_NO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            {f.health_complications === 'yes' && (
              <Field label="Details" error={errors.health_details}>
                <Textarea phrases="detail" value={f.health_details} onChange={set('health_details')} placeholder="Condition and anything that limits the work" />
              </Field>
            )}
          </div>
        </div>
      </Card>

      <div className="flex justify-end gap-2 pb-6">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={busy}>Save candidate</Button>
      </div>
    </form>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <NewCandidate />
    </Suspense>
  );
}

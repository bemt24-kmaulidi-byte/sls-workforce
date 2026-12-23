'use client';
import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { AVAILABILITY, CANDIDATE_STATUS, DISTRICTS } from '@/lib/constants';
import { errMsg, todayISO } from '@/lib/utils';
import { exportExcel, exportPdf } from '@/lib/export';
import { REPORTS, type Filters, type Result } from '@/lib/reports';
import { Button, Card, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select, useToast } from '@/components/ui';

const BLANK: Filters = { from: '', to: '', company: '', dept: '', district: '', empStatus: '', avail: '', candStatus: '' };
const SHOW = 300;

export default function Reports() {
  const toast = useToast();
  const [key, setKey] = useState(REPORTS[0].key);
  const [f, setF] = useState<Filters>(BLANK);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const def = REPORTS.find((r) => r.key === key)!;
  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const companies = useQuery(async () => {
    const { data } = await supabase.from('client_companies').select('id, name').order('name');
    return (data ?? []) as { id: string; name: string }[];
  });

  useEffect(() => {
    setRes(null);
    setErr(null);
  }, [key]);

  const run = async () => {
    if (f.from && f.to && f.to < f.from) return setErr('The end date cannot be before the start date.');
    setBusy(true);
    setErr(null);
    try {
      setRes(await def.run(f));
    } catch (e) {
      setErr(errMsg(e));
      setRes(null);
    } finally {
      setBusy(false);
    }
  };

  const subtitle = [
    f.from && `From ${f.from}`, f.to && `To ${f.to}`, f.company && companies.data?.find((c) => c.id === f.company)?.name,
    f.dept && `Dept: ${f.dept}`, f.district && `District: ${f.district}`, f.avail && AVAILABILITY[f.avail]?.label,
  ].filter(Boolean).join(' | ');
  const fileName = `${def.title} ${todayISO()}`;
  const groups = [...new Set(REPORTS.map((r) => r.group))];
  const has = (k: string) => def.filters.includes(k as never);

  return (
    <div>
      <PageHeader title="Reports" subtitle="Choose a report, set filters, then generate. Every report can be downloaded as Excel or PDF." />
      <Card className="mb-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Report" className="sm:col-span-2">
            <Select value={key} onChange={(e) => { setKey(e.target.value); setF(BLANK); }}>
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {REPORTS.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <p className="self-end pb-2 text-sm text-slate-500 sm:col-span-2">{def.description}</p>
          {has('dates') && (<>
            <Field label="From date"><Input type="date" value={f.from} onChange={set('from')} /></Field>
            <Field label="To date"><Input type="date" value={f.to} onChange={set('to')} /></Field>
          </>)}
          {has('company') && (
            <Field label="Client company"><Select value={f.company} onChange={set('company')}><option value="">All companies</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          )}
          {has('dept') && <Field label="Department"><Input value={f.dept} onChange={set('dept')} placeholder="Any" /></Field>}
          {has('district') && (
            <Field label="District"><Select value={f.district} onChange={set('district')}><option value="">All districts</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
          )}
          {has('empStatus') && (
            <Field label="Employment status"><Select value={f.empStatus} onChange={set('empStatus')}><option value="">Any</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="ended">Ended</option></Select></Field>
          )}
          {has('avail') && (
            <Field label="Availability"><Select value={f.avail} onChange={set('avail')}><option value="">Any</option>{['available', 'temporarily_away', 'excused', 'on_leave', 'unavailable', 'suspended'].map((k) => <option key={k} value={k}>{AVAILABILITY[k].label}</option>)}</Select></Field>
          )}
          {has('candStatus') && (
            <Field label="Candidate status"><Select value={f.candStatus} onChange={set('candStatus')}><option value="">Any</option>{Object.entries(CANDIDATE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={run} loading={busy}>Generate report</Button>
          <Button variant="ghost" onClick={() => setF(BLANK)}>Clear filters</Button>
          <span className="flex-1" />
          <Button variant="secondary" disabled={!res?.rows.length} onClick={() => res && exportPdf(fileName, def.title, res.cols, res.rows, subtitle).catch((e) => toast.error(errMsg(e)))}><FileText className="h-4 w-4" /> PDF</Button>
          <Button variant="secondary" disabled={!res?.rows.length} onClick={() => res && exportExcel(fileName, def.title, res.cols, res.rows).catch((e) => toast.error(errMsg(e)))}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
        </div>
      </Card>

      {err && <ErrorBox message={err} onRetry={run} />}
      {busy && <Loading label="Generating report..." />}
      {!busy && !err && !res && <Empty title="No report generated yet" hint="Set any filters you need and press Generate report." />}
      {!busy && res && (res.rows.length === 0 ? <Empty title="No records match these filters" /> : (
        <>
          <p className="mb-2 text-sm text-slate-500">{res.rows.length} row{res.rows.length === 1 ? '' : 's'}{res.rows.length > SHOW ? ` (showing the first ${SHOW}; downloads contain all rows)` : ''}</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50"><tr>{res.cols.map((c) => <th key={c.key} className="th">{c.label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {res.rows.slice(0, SHOW).map((r, i) => (
                  <tr key={i} className={String(r[res.cols[0].key]) === 'TOTAL' ? 'bg-slate-50 font-semibold' : ''}>
                    {res.cols.map((c) => <td key={c.key} className="td">{r[c.key] ?? ''}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ))}
    </div>
  );
}

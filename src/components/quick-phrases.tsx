'use client';
import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { QUICK_PHRASES } from '@/lib/constants';

const key = (ctx: string) => `sls-phrases-${ctx}`;
function load(ctx: string): string[] {
  try {
    const raw = localStorage.getItem(key(ctx));
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function save(ctx: string, list: string[]) {
  try { localStorage.setItem(key(ctx), JSON.stringify(list)); } catch { /* storage may be unavailable */ }
}

/** Tap-to-insert phrases under a note box. People can add their own phrases (kept on this device). */
export function QuickPhrases({ context, value, onInsert }: { context: string; value: string; onInsert: (text: string) => void }) {
  const [custom, setCustom] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  useEffect(() => setCustom(load(context)), [context]);

  const base = QUICK_PHRASES[context] ?? QUICK_PHRASES.general;
  const list = [...custom, ...base];
  const shown = all ? list : list.slice(0, 4);
  const insert = (p: string) => onInsert(value && !/\s$/.test(value) ? `${value} ${p}` : `${value}${p}`);
  const add = () => {
    const t = draft.trim();
    if (t && !custom.includes(t)) {
      const next = [t, ...custom].slice(0, 20);
      setCustom(next);
      save(context, next);
    }
    setDraft('');
    setAdding(false);
  };
  const remove = (p: string) => {
    const next = custom.filter((c) => c !== p);
    setCustom(next);
    save(context, next);
  };

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Quick phrases">
      {shown.map((p) => (
        <span key={p} className="inline-flex items-center overflow-hidden rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-700">
          <button type="button" onClick={() => insert(p)} className="px-2.5 py-1 hover:bg-sls-50 hover:text-sls-800">{p}</button>
          {custom.includes(p) && (
            <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p}`} className="border-l border-slate-200 px-1.5 py-1 text-slate-400 hover:text-red-600">
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {list.length > 4 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="rounded-full px-2 py-1 text-xs font-medium text-sls-700 hover:underline">
          {all ? 'Fewer' : `More (${list.length - 4})`}
        </button>
      )}
      {adding ? (
        <span className="inline-flex items-center gap-1">
          <input
            autoFocus value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') setAdding(false); }}
            placeholder="Type a phrase" className="input !min-h-0 !w-44 !py-1 !text-xs"
          />
          <button type="button" onClick={add} className="rounded-full bg-sls-600 px-2.5 py-1 text-xs font-medium text-white">Save</button>
        </span>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-500 hover:border-sls-400 hover:text-sls-700">
          <Plus className="h-3 w-3" /> My phrase
        </button>
      )}
    </div>
  );
}

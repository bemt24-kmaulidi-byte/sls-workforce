// Downloads the database tables (JSON) AND every uploaded document to a local folder.
// Usage (PowerShell):  $env:NEXT_PUBLIC_SUPABASE_URL="https://xxx.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="..."; node scripts/backup-files.mjs
// Keep the output folder private: it contains personal information.
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.'); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const out = join('backups', `sls-full-${stamp}`);
mkdirSync(join(out, 'documents'), { recursive: true });

const { data: docs, error } = await sb.from('documents').select('storage_path');
if (error) { console.error(error.message); process.exit(1); }
let ok = 0, bad = 0;
for (const d of docs) {
  const { data, error: e } = await sb.storage.from('documents').download(d.storage_path);
  if (e || !data) { bad++; console.warn('Could not download', d.storage_path); continue; }
  const target = join(out, 'documents', d.storage_path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, Buffer.from(await data.arrayBuffer()));
  ok++;
}
console.log(`Documents saved: ${ok}${bad ? `, failed: ${bad}` : ''}`);
console.log(`Folder: ${out}`);
console.log('Also download the database copy from the app: Reports > Backup, and save it in the same folder.');

// Restores a JSON backup (from Reports > Backup) into a Supabase project whose tables are already installed (00_setup_all.sql).
// Usage:  node scripts/restore.mjs path/to/sls-backup-....json
// WARNING: run this on an EMPTY or spare project. Existing rows with the same id are overwritten.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!file || !url || !key) { console.error('Usage: node scripts/restore.mjs <backup.json>  (set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)'); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const { tables } = JSON.parse(readFileSync(file, 'utf8'));

// parents before children; profiles need matching auth users (create users first, with the same ids, or skip profiles)
const ORDER = ['profiles', 'candidates', 'candidate_sensitive', 'client_companies', 'departments', 'workplaces', 'applications', 'interviews',
  'qualifications', 'candidate_status_history', 'employees', 'deployments', 'transfers', 'availability_records', 'leave_records', 'suspensions',
  'call_logs', 'queries', 'query_updates', 'documents', 'notifications'];
const skip = new Set((process.env.SKIP_TABLES ?? '').split(',').filter(Boolean));
for (const t of ORDER) {
  const rows = tables[t] ?? [];
  if (skip.has(t) || !rows.length) continue;
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await sb.from(t).upsert(rows.slice(i, i + 200), { onConflict: 'id' });
    if (error) { console.error(`Table ${t}: ${error.message}`); process.exit(1); }
  }
  console.log(`${t}: ${rows.length} rows restored`);
}
console.log('Done. person_search fills itself from the triggers. Audit logs are not restored (kept in the file for reference).');

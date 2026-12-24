import { NextResponse } from 'next/server';
import { getAdminClient, getCaller } from '@/lib/supabase/server';

// Management-only: downloads every table as one JSON file. Uses the service role key on the server only.
export const dynamic = 'force-dynamic';

const TABLES = [
  'profiles', 'candidates', 'candidate_sensitive', 'applications', 'interviews', 'qualifications', 'candidate_status_history',
  'employees', 'client_companies', 'departments', 'workplaces', 'deployments', 'transfers', 'availability_records',
  'leave_records', 'suspensions', 'call_logs', 'queries', 'query_updates', 'documents', 'notifications', 'audit_logs',
];

export async function GET() {
  const caller = await getCaller();
  if (!caller || caller.role !== 'management') {
    return NextResponse.json({ error: 'Only management can download a backup.' }, { status: 403 });
  }
  const admin = getAdminClient();
  const out: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from(t).select('*').range(from, from + 999);
      if (error) {
        if (/does not exist|schema cache/i.test(error.message)) break; // table not installed on this database
        return NextResponse.json({ error: `Could not read ${t}: ${error.message}` }, { status: 500 });
      }
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    out[t] = rows;
    counts[t] = rows.length;
  }
  const body = JSON.stringify({ system: 'SLS Workforce', created_at: new Date().toISOString(), created_by: caller.email, counts, tables: out });
  const user = await (await import('@/lib/supabase/server')).getUserClient();
  await user.rpc('log_event', { p_action: 'BACKUP', p_table: 'all tables', p_note: `Backup downloaded: ${Object.values(counts).reduce((a, b) => a + b, 0)} rows` });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="sls-backup-${stamp}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

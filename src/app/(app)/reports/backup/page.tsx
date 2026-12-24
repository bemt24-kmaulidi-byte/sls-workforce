'use client';
import { useState } from 'react';
import { DatabaseBackup, Download, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/utils';
import { Button, Card, PageHeader, useToast } from '@/components/ui';

export default function BackupPage() {
  const { isManagement } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const last = useQuery(async () => {
    const { data } = await supabase.rpc('last_backup_at');
    return (data as string | null) ?? '';
  });
  if (!isManagement) return <p className="text-sm text-slate-600">Only management can download backups.</p>;

  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/backup');
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Backup failed');
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'sls-backup.json';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      toast.success('Backup downloaded. Store it somewhere safe and private.');
      last.reload?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Backup failed');
    }
    setBusy(false);
  };

  const days = last.data ? Math.floor((Date.now() - new Date(last.data).getTime()) / 86400000) : null;
  return (
    <div>
      <PageHeader title="Backup" subtitle="Download a full copy of the system's data. Do this every week." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Download a backup now">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-sls-50 p-3 text-sls-600"><DatabaseBackup className="h-7 w-7" /></div>
            <div className="text-sm text-slate-700">
              <p>Includes every table: people, applications, deployments, queries, audit log and the sensitive records. The file contains personal information, so keep it private.</p>
              <p className="mt-2 font-medium">
                {last.data ? `Last backup: ${fmtDateTime(last.data)} (${days === 0 ? 'today' : `${days} day(s) ago`})` : 'No backup has been recorded yet.'}
              </p>
            </div>
          </div>
          <Button className="mt-4" loading={busy} onClick={() => void download()}><Download className="h-4 w-4" /> Download backup (JSON)</Button>
        </Card>
        <Card title="What a backup does not include">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Uploaded files (CVs, certificates, ID photos) are not in this file. They are in the private Supabase Storage bucket &quot;documents&quot;. Run <code>node scripts/backup-files.mjs</code> on a computer to download them.</li>
            <li>The Supabase free plan has no downloadable automatic backups. This page and the scripts are your safety net.</li>
            <li>To restore, see <code>docs/RESTORE.md</code> in the project. Test a restore once on a spare Supabase project.</li>
          </ul>
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Each download is recorded in the audit log.</p>
        </Card>
      </div>
    </div>
  );
}

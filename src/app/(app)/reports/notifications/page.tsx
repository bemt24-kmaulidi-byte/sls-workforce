'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { errMsg, fmtDateTime } from '@/lib/utils';
import { Badge, Button, Empty, ErrorBox, Loading, PageHeader, useToast } from '@/components/ui';

type N = { id: string; kind: string; title: string; body: string | null; link: string | null; is_read: boolean; created_at: string };
const TONE: Record<string, 'amber' | 'red' | 'blue' | 'purple' | 'indigo'> = {
  assignment_ending: 'amber', deployment_review: 'red', return_due: 'blue', return_overdue: 'red', follow_up: 'purple', approval: 'indigo',
};

export default function Notifications() {
  const toast = useToast();
  const q = useQuery(async () => {
    await supabase.rpc('generate_notifications'); // refresh reminders first
    const { data, error } = await supabase.from('notifications').select('*').order('is_read').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return data as N[];
  });

  useEffect(() => {
    // nothing else: reminders are generated on open
  }, []);

  const mark = async (ids: string[]) => {
    const { error } = await supabase.from('notifications').update({ is_read: true }).in('id', ids);
    if (error) return toast.error(errMsg(error));
    q.reload();
  };
  const unread = (q.data ?? []).filter((n) => !n.is_read);

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Reminders about assignments, expected returns, follow-up calls and approvals."
        actions={<Button variant="secondary" disabled={!unread.length} onClick={() => mark(unread.map((n) => n.id))}>Mark all as read</Button>}
      />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty title="No notifications" hint="You will be reminded here when something needs attention." />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {q.data.map((n) => (
            <li key={n.id} className={`flex flex-wrap items-start justify-between gap-3 p-3.5 ${n.is_read ? 'opacity-60' : ''}`}>
              <div className="min-w-0">
                <div className="flex items-center gap-2"><Badge tone={TONE[n.kind] ?? 'slate'}>{n.title}</Badge>{!n.is_read && <span className="h-2 w-2 rounded-full bg-red-600" aria-label="Unread" />}</div>
                <p className="mt-1 text-sm text-slate-800">{n.body}</p>
                <p className="text-xs text-slate-400">{fmtDateTime(n.created_at)}</p>
              </div>
              <div className="flex gap-2">
                {n.link && <Link href={n.link} onClick={() => !n.is_read && mark([n.id])} className="btn-secondary btn-sm">Open</Link>}
                {!n.is_read && <Button small variant="ghost" onClick={() => mark([n.id])}>Mark as read</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

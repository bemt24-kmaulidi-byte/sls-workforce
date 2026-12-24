'use client';
import { useAuth } from '@/lib/auth';
import { SubNav } from '@/components/ui';

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  const { isManagement } = useAuth();
  const items = [
    { href: '/reports', label: 'Reports' },
    { href: '/reports/notifications', label: 'Notifications' },
    { href: '/reports/approvals', label: 'Approvals' },
    ...(isManagement
      ? [
          { href: '/reports/users', label: 'Users' },
          { href: '/reports/audit', label: 'Audit log' },
          { href: '/reports/backup', label: 'Backup' },
        ]
      : []),
    { href: '/reports/protection', label: 'Data protection & backups' },
  ];
  return (
    <div>
      <SubNav items={items} />
      {children}
    </div>
  );
}

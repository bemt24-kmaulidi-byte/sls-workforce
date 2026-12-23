'use client';
import { SubNav } from '@/components/ui';

export default function AvailabilityLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <SubNav
        items={[
          { href: '/availability', label: 'Workplace availability' },
          { href: '/availability/leave', label: 'Leave & excuses' },
          { href: '/availability/suspensions', label: 'Suspensions' },
        ]}
      />
      {children}
    </div>
  );
}

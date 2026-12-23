'use client';
import { SubNav } from '@/components/ui';

export default function CommunicationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <SubNav
        items={[
          { href: '/communication', label: 'Calls & follow-ups' },
          { href: '/communication/queries', label: 'Queries' },
        ]}
      />
      {children}
    </div>
  );
}

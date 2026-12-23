'use client';
import { Suspense } from 'react';
import { Loading, PageHeader } from '@/components/ui';
import { AssignmentForm } from '@/components/assignment-form';

export default function TransferPage() {
  return (
    <div>
      <PageHeader title="Transfer employee" subtitle="Move an employee to another company, department, workplace or position. The employee keeps the same profile and ID." />
      <Suspense fallback={<Loading />}><AssignmentForm mode="transfer" /></Suspense>
    </div>
  );
}

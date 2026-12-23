'use client';
import { Suspense } from 'react';
import { Loading, PageHeader } from '@/components/ui';
import { AssignmentForm } from '@/components/assignment-form';

export default function AssignPage() {
  return (
    <div>
      <PageHeader title="Assign employee" subtitle="Place a registered employee with a client company. They appear on that company's workforce register immediately." />
      <Suspense fallback={<Loading />}><AssignmentForm mode="assign" /></Suspense>
    </div>
  );
}

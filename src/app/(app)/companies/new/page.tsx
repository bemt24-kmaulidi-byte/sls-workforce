'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Empty, LinkButton, PageHeader, useToast } from '@/components/ui';
import { NewCompanyForm } from '@/components/company-form';

export default function NewCompany() {
  const router = useRouter();
  const toast = useToast();
  const { isManagement, profile } = useAuth();

  if (profile && !isManagement) {
    return <Empty title="Only management can register client companies" hint="Ask a member of management to add the company, then you can deploy employees to it." action={<LinkButton href="/companies" variant="secondary">Back to companies</LinkButton>} />;
  }
  return (
    <div>
      <PageHeader title="Register client company" subtitle="Add the company, its departments and its workplace locations." />
      <NewCompanyForm
        onCreated={(id) => {
          toast.success('Client company registered');
          router.replace(`/companies/${id}`);
        }}
      />
    </div>
  );
}

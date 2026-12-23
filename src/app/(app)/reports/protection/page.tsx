import { Card, PageHeader } from '@/components/ui';

export default function Protection() {
  return (
    <div>
      <PageHeader title="Data protection and backups" subtitle="How personal information is protected in this system, and what SLS must still do." />
      <div className="space-y-4">
        <Card title="Built into the system">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Only signed-in, active SLS staff can see any data. Client companies have no access.</li>
            <li>Access rules are enforced in the database itself, not only on screen. HR officers cannot approve suspensions or approvals, and cannot change client companies.</li>
            <li>Passwords are stored by the authentication service in hashed form; SLS never sees them.</li>
            <li>CVs and documents sit in a private storage area and open only through short-lived links.</li>
            <li>Medical-related absence records are visible only to management and the officer who recorded them.</li>
            <li>Every create, change and delete is written to a tamper-proof audit log (management can read it).</li>
            <li>Users are signed out automatically after 20 minutes without activity. All traffic is encrypted (HTTPS).</li>
            <li>Candidate and employee history is kept: assignments, transfers, status changes and availability records are never overwritten.</li>
          </ul>
        </Card>
        <Card title="Backups and recovery">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Supabase takes automatic daily database backups on paid plans, with point-in-time recovery as an add-on. On the free plan, backups are not included, so export your own regularly.</li>
            <li>Recommended: run the <code>scripts/backup.sh</code> script weekly (or use Supabase scheduled backups) and keep a copy in a secure location away from the system.</li>
            <li>Test a restore at least once before relying on backups.</li>
            <li>Uploaded files are not part of a database backup. Download the &quot;documents&quot; storage bucket separately.</li>
          </ul>
        </Card>
        <Card title="Retention and compliance (SLS responsibilities)">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Malawi&apos;s Data Protection Act, 2024 governs personal information. SLS should confirm its own registration, privacy notice and lawful basis with a legal adviser; software alone does not make an organisation compliant.</li>
            <li>Collect only what is needed. Gender and date of birth are optional fields: record them only where lawfully required.</li>
            <li>Agree a retention period for unsuccessful candidates (for example 12 months) and delete or anonymise older records. Management can delete candidates who were never employed.</li>
            <li>Give candidates and employees a way to ask what is held about them, and to have errors corrected.</li>
            <li>Limit who receives a management account, deactivate accounts of people who leave, and never share passwords.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

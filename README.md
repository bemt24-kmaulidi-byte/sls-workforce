# SLS Workforce Management System

Recruitment, deployment and workforce management for **Supreme Labour Suppliers Private Limited (SLS)**.
One central database: *one person, one permanent employee record, many applications and deployments.*

Stack: Next.js 15 + TypeScript + Tailwind CSS, with Supabase (PostgreSQL, authentication, private file storage and row level security).
It is mobile-first and works on Android, iPhone, tablets and desktop.

---

## What is included

| Area (main menu) | What it does |
|---|---|
| **Dashboard** | Statistics cards, simple charts, notifications, eight quick-action buttons |
| **People** | Candidate registration (no duplicate people: phone number is unique), multiple applications, interviews, qualifications, CV and documents, status changes with full history, automatic search with combinable filters (name, phone, application no., employee ID, district, town, position, qualification, experience, company, department, availability). Convert a *Selected* candidate into an employee without retyping anything |
| **Client Companies** | Company profiles, departments, workplaces, and a **workforce register per company** with statistics, department distribution, search/filter and **PDF and Excel export** |
| **Deployments & Transfers** | Assign (temporary, scheduled, permanent), transfer (company, department, workplace, position), end assignment, current / awaiting / transfers / past views. History is never deleted |
| **Workplace Availability** | *Not* attendance. Eight statuses, reported vs verified, expected return dates, overdue flags, restore-to-available, history. Separate **Leave & excuses** and **Suspensions** sections with approval workflow |
| **Communication** | Tap-to-call phone numbers (opens the dialler), call-outcome recording, follow-up dates and reminders, call history, WhatsApp links, optional SMS gateway hook. **Queries**: log what a candidate or employee raised, assign it, record every follow-up, and keep it on the list until a written resolution is saved |
| **Reports & Administration** | 15 reports with filters and PDF/Excel download, notification centre, approvals, user management, audit log, data-protection notes |

### Roles
* **Management**: everything, including client companies, approvals, suspensions, users and the audit log.
* **HR officer**: candidates, employees, deployments, transfers, availability, calls and reports. Leave/excuses and formal suspensions are **requested** by HR and **decided by management**.
* Client companies have **no** login.

### Rules the database enforces (not just the screens)
* An employee has exactly one current assignment; transferring closes the old one and keeps it in history.
* Availability changes never change employment status. Absence never suspends anyone automatically.
* Only management can approve leave/excuses/medical absence, approve suspensions, lift suspensions, register companies, manage users and read the audit log.
* A suspended employee cannot be deployed, transferred or have availability edited until management lifts the suspension.
* Medical-related absence records are visible only to management and the officer who recorded them.
* New accounts are created **inactive**: nobody can get in by signing up themselves.
* Every insert/update/delete is written to an audit log that cannot be edited.

---

## Setup (about 20 minutes)

### 1. Create the Supabase project
1. Go to <https://supabase.com>, create a project, and keep the database password safe.
2. **Authentication > Providers > Email**: turn **off** *Allow new users to sign up*. In the sign-in / password settings, set the minimum password length to 10 or more.
3. **Project Settings > API**: copy the **Project URL**, the **anon public key**, and the **service_role key**.

### 2. Create the database
Open **SQL Editor > New query**, paste the whole of `database/00_setup_all.sql`, and press **Run**.
(It is the three files `01_schema.sql`, `02_functions.sql`, `03_security.sql` joined together. You can run those separately instead.)

Optional demo data: run `database/04_sample_data.sql` (all names are fictional and marked as sample).
**Before real use** run `database/99_remove_sample_data.sql` to delete every sample record.

Existing database from an earlier version? Run `database/05_queries.sql` once (Queries module), then `database/06_improvements.sql` once (home village, next of kin, criminal record and health, fast search), then `database/07_national_id_backup.sql` once (national ID number, exports, backups). All are safe on live data and must be run in that order (05, 06, 07). Also run these three lines once if logged-in users cannot read data:
```sql
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
```

### 3. Configure the app
```bash
cp .env.local.example .env.local      # then fill in the three Supabase values
npm install
```

### 4. Create the first management user
```bash
npm run create-user -- you@example.com "A-Long-Strong-Password" "Your Name" management
```
The very first account is management and active. After that, management adds colleagues in the app under **Reports & Administration > Users**.

### 5. Run it
```bash
npm run dev          # http://localhost:3000
```
Production build: `npm run build && npm start`.

### 6. Deploy (Vercel or Netlify)
* Push the project to a **private** Git repository and import it in Vercel or Netlify (framework: Next.js).
* Add the environment variables from `.env.local` in the hosting dashboard. `SUPABASE_SERVICE_ROLE_KEY` is a **secret**: server only, never shared or committed.
* In Supabase **Authentication > URL Configuration**, set the Site URL to your live address.
* Use HTTPS only (the hosts do this automatically).

---

## Using it day to day
* **National ID**: on *Add candidate*, use *Take photo* (phone camera) or *Choose file* for the front and back of the ID. Photos are shrunk before upload and kept in the private document store. A badge on each profile shows whether an ID is on file.
* **Home village, next of kin, criminal record and health** are recorded when adding a candidate and can be edited on the profile. Criminal record and health answers are kept in their own table, shown only to staff, never included in reports or exports, and every change is logged.
* **Quick phrases**: tap-to-insert phrases appear under note boxes. *My phrase* saves your own wording on that device.
* **Install the app**: on a phone or computer, use the *Install app* button (Chrome, Edge, Android). On iPhone use Share > Add to Home Screen. Needs the https address.
* **Queries**: *Communication > Queries > Log a query* (or *Raise query* on a profile). Every query needs a next follow-up date until it is resolved; resolving needs a written outcome; the full history is kept.
* **Interview day**: *Add candidate*. A phone number can only be registered once; if it already exists, the system offers to add a new application to the existing person.
* **Recruited**: open the candidate, change status to **Selected**, then **Register as employee**. A permanent ID (`SLS-00001`) is generated.
* **Deploy**: *Assign employee*, choose company, department, workplace, type and dates. The employee appears on that company's workforce register at once.
* **Move**: *Transfer employee*. The old assignment is closed and kept; the register of both companies updates; the employee keeps the same ID and profile.
* **Availability**: *Workplace Availability > Record availability*. Choose *Reported* or *Verified*. Use *Restore available* when the employee is back.
* **Leave / excuse**: *Leave & excuses*. HR records it, management approves.
* **Suspension**: *Suspensions*. HR requests, management approves. Only management lifts it.
* **Calling**: tap a phone number (opens the dialler), then **Record call** and pick the outcome. The system cannot tell by itself whether a call was answered, so it never marks one as answered automatically.

Automatic sign-out happens after 15 minutes without activity (with a 60-second warning) (`IDLE_TIMEOUT_MINUTES` in `src/lib/constants.ts`).

---

## Integrations that need your configuration
| Integration | Status | What you need |
|---|---|---|
| Phone dialler (`tel:`) | Works now | Nothing |
| WhatsApp (`wa.me`) | Works now | Nothing |
| **SMS** | Interface built, **not connected** | A provider that accepts an HTTPS POST. Set `SMS_WEBHOOK_URL` and `SMS_API_KEY` on the server. The app sends `{"to": "+265...", "message": "..."}` with `Authorization: Bearer <key>`. If your provider needs a different format, edit `src/app/api/integrations/sms/route.ts` |
| Telephony that confirms answered calls | Not included | Needs a provider such as a cloud PBX; until then HR records outcomes by hand |
| Email notifications | Not included | In-app notifications only |

## Backups
Supabase paid plans include daily backups. Regardless of plan, run `scripts/backup.sh` regularly (instructions inside the file) and also download the `documents` storage bucket, because uploaded files are not part of a database dump. Test a restore before relying on it.

## Data protection
See **Reports & Administration > Data protection & backups** inside the app. The system supports controlled access, audit trails and retention work, but compliance with Malawi's Data Protection Act, 2024 also needs SLS's own policies (privacy notice, retention periods, a way for people to ask what is held about them). Please confirm those with a legal adviser.

## Honest notes about this build
* The database layer (tables, rules, permissions, sample data, reports' source views) was run and checked against a real PostgreSQL 16 server with the Supabase roles simulated. The app compiles and builds with no type errors and its login page and access gates were run. It has **not** been exercised against a live Supabase project, so do a trial with the sample data first, click through each screen, and report anything unexpected.
* Reports read up to 20,000 rows per report; larger workforces would need server-side reporting.
* Passwords for new users are set by management; there is no self-service reset (an HR officer asks management to reset it).

## Project layout
```
database/   SQL: schema, functions (business rules), security, sample data, sample removal
src/app/    Screens (Next.js app router) and two small server routes (users, SMS)
src/lib/    Supabase clients, search, exports (PDF/Excel), report definitions, helpers
src/components/  Shared interface parts
scripts/    create-user.mjs, backup.sh
docs/DATABASE.md  Table overview
```

## Company details

Name, address, phones, email and tagline live in `src/lib/company.ts` (taken from the SLS letterhead). They appear on the sign-in page and in the header of every PDF and Excel export. The logo is `public/logo.png` (also used as the browser icon); replace that file to change it.

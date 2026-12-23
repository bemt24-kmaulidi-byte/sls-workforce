# Database overview

All tables are in the `public` schema with row level security on. Identifiers are UUIDs.

## People and recruitment
| Table | Purpose |
|---|---|
| `profiles` | System users (management / HR), linked to Supabase `auth.users`. New accounts start inactive |
| `candidates` | One permanent record per person. `phone_key` (normalised phone) is unique, which prevents duplicates |
| `applications` | Many per candidate. `application_no` like `APP-2026-00001` |
| `interviews` | Many per application, with outcome |
| `qualifications` | Academic, professional and experience rows per candidate |
| `candidate_status_history` | Every status change is kept |
| `call_logs` | Calls and WhatsApp contacts with outcome, officer and next follow-up |
| `documents` | Metadata for files in the private `documents` storage bucket |

## Employees and deployment
| Table | Purpose |
|---|---|
| `employees` | One per person (`candidate_id` unique). `employee_no` like `SLS-00001`; `employment_status` active / suspended / ended |
| `client_companies`, `departments`, `workplaces` | Client structure |
| `deployments` | Assignments. A partial unique index allows only **one active** assignment per employee. Ended ones stay forever |
| `transfers` | Links the previous and new deployment with reason, effective date and authoriser |

## Availability and HR actions
| Table | Purpose |
|---|---|
| `availability_records` | Status history. Exactly one row per employee has `is_current = true` |
| `leave_records` | Leave, excused absence, temporary unavailability, medical, absence without notice, with approval status |
| `suspensions` | Formal suspensions: pending, active, rejected, lifted |

## System
| Table | Purpose |
|---|---|
| `notifications` | Per-user reminders (generated idempotently by `generate_notifications()`) |
| `audit_logs` | Trigger-written change history, readable by management only |

## Views and functions
* `candidate_overview`, `employee_overview`: joined, searchable views used by the screens (they respect the caller's access rights).
* Business rules live in functions such as `register_candidate`, `convert_candidate_to_employee`, `assign_employee`, `transfer_employee`, `end_deployment`, `record_availability`, `create_leave_record`, `approve_leave`, `request_suspension`, `decide_suspension`, `lift_suspension`, `generate_notifications`, `dashboard_stats`, `company_stats`.
* Employee, deployment, transfer, availability, leave and suspension tables have **no direct write access** for users; they change only through these functions.

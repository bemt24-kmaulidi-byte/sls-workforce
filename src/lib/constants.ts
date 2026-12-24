export type Tone = 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'indigo' | 'purple' | 'teal' | 'rose';

export const CANDIDATE_STATUS: Record<string, { label: string; tone: Tone }> = {
  new_applicant: { label: 'New applicant', tone: 'slate' },
  interviewed: { label: 'Interviewed', tone: 'blue' },
  shortlisted: { label: 'Shortlisted', tone: 'indigo' },
  selected: { label: 'Selected', tone: 'green' },
  not_selected: { label: 'Not selected', tone: 'red' },
  reserve: { label: 'Reserve candidate', tone: 'amber' },
  pending_decision: { label: 'Pending decision', tone: 'purple' },
  converted: { label: 'Converted to employee', tone: 'teal' },
};
/** Statuses HR can pick by hand (conversion to employee has its own action). */
export const MANUAL_CANDIDATE_STATUSES = Object.keys(CANDIDATE_STATUS).filter((s) => s !== 'converted');

export const AVAILABILITY: Record<string, { label: string; tone: Tone }> = {
  available: { label: 'Available', tone: 'green' },
  temporarily_away: { label: 'Temporarily away', tone: 'amber' },
  excused: { label: 'Excused', tone: 'blue' },
  on_leave: { label: 'On leave', tone: 'indigo' },
  unavailable: { label: 'Unavailable', tone: 'red' },
  suspended: { label: 'Suspended', tone: 'rose' },
  transferred: { label: 'Transferred', tone: 'slate' },
  assignment_ended: { label: 'Assignment ended', tone: 'slate' },
  awaiting_deployment: { label: 'Awaiting deployment', tone: 'purple' },
};
/** Statuses HR can record directly on the availability screen. */
export const MANUAL_AVAILABILITY = ['available', 'temporarily_away', 'unavailable'];

export const EMPLOYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'green' },
  suspended: { label: 'Suspended', tone: 'rose' },
  ended: { label: 'Ended', tone: 'slate' },
};

export const CALL_OUTCOMES: Record<string, { label: string; tone: Tone }> = {
  answered: { label: 'Answered', tone: 'green' },
  not_answered: { label: 'Not answered', tone: 'amber' },
  call_failed: { label: 'Call failed / did not go through', tone: 'red' },
  number_unavailable: { label: 'Number unavailable', tone: 'red' },
  callback_requested: { label: 'Callback requested', tone: 'blue' },
  wrong_number: { label: 'Wrong number', tone: 'rose' },
};

export const INTERVIEW_OUTCOMES: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'amber' },
  successful: { label: 'Successful', tone: 'green' },
  unsuccessful: { label: 'Unsuccessful', tone: 'red' },
  absent: { label: 'Did not attend', tone: 'slate' },
};

export const LEAVE_KINDS: Record<string, string> = {
  approved_leave: 'Approved leave',
  excused_absence: 'Excused absence',
  temporary_unavailability: 'Temporary unavailability',
  medical: 'Medical-related absence',
  absence_without_notice: 'Absence without notice',
};
export const LEAVE_NEEDS_APPROVAL = ['approved_leave', 'excused_absence', 'medical'];

export const APPROVAL: Record<string, { label: string; tone: Tone }> = {
  not_required: { label: 'No approval needed', tone: 'slate' },
  pending: { label: 'Awaiting approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
};

export const SUSPENSION_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Awaiting decision', tone: 'amber' },
  active: { label: 'Suspended', tone: 'rose' },
  rejected: { label: 'Rejected', tone: 'slate' },
  lifted: { label: 'Lifted', tone: 'green' },
};

export const ASSIGNMENT_TYPES: Record<string, { label: string; hint: string }> = {
  temporary: { label: 'Temporary', hint: 'For a day or a defined short period' },
  scheduled: { label: 'Scheduled', hint: 'For a specified date and time' },
  permanent: { label: 'Permanent / ongoing', hint: 'Until changed or ended' },
};

export const TRANSFER_REASONS = [
  'Client request',
  'Operational need',
  'Employee request',
  'Contract completed',
  'Better skills match',
  'Disciplinary',
  'Other',
];

export const DOC_TYPES = ['CV', 'National ID (front)', 'National ID (back)', 'ID / identification', 'Certificate', 'Application letter', 'Contact form', 'Contract', 'Medical note', 'Letter', 'Other'];

export const JOB_CATEGORIES = [
  'Factory & Production',
  'Warehouse & Loading',
  'Security',
  'Cleaning',
  'Driving & Transport',
  'Construction',
  'Retail & Sales',
  'Hospitality',
  'Agriculture',
  'Administration',
  'Other',
];

export const DISTRICTS = [
  'Balaka', 'Blantyre', 'Chikwawa', 'Chiradzulu', 'Chitipa', 'Dedza', 'Dowa', 'Karonga', 'Kasungu', 'Likoma',
  'Lilongwe', 'Machinga', 'Mangochi', 'Mchinji', 'Mulanje', 'Mwanza', 'Mzimba', 'Neno', 'Nkhata Bay',
  'Nkhotakota', 'Nsanje', 'Ntcheu', 'Ntchisi', 'Phalombe', 'Rumphi', 'Salima', 'Thyolo', 'Zomba',
];

export const IDLE_TIMEOUT_MINUTES = 15;

export const QUERY_STATUS: Record<string, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'red' },
  in_progress: { label: 'In progress', tone: 'blue' },
  waiting: { label: 'Waiting for reply', tone: 'amber' },
  resolved: { label: 'Resolved', tone: 'green' },
  closed: { label: 'Closed', tone: 'slate' },
};
export const QUERY_PRIORITY: Record<string, { label: string; tone: Tone }> = {
  low: { label: 'Low', tone: 'slate' },
  normal: { label: 'Normal', tone: 'blue' },
  high: { label: 'High', tone: 'amber' },
  urgent: { label: 'Urgent', tone: 'red' },
};
export const QUERY_CATEGORIES = [
  'Payment / salary', 'Deployment / placement', 'Transfer request', 'Leave or absence', 'Contract / documents',
  'Workplace complaint', 'Application status', 'Personal details', 'General',
];
export const OPEN_QUERY_STATUSES = ['open', 'in_progress', 'waiting'];

/** Ready-made phrases shown under note boxes so common wording is one tap away. */
export const QUICK_PHRASES: Record<string, string[]> = {
  general: [
    'Called, no answer.', 'Phone switched off.', 'Will call back later.', 'Asked to come to the office.',
    'Documents received.', 'Documents incomplete.', 'Spoke to the person, all fine.', 'No action needed.',
  ],
  hr: [
    'Presentable and well spoken.', 'Has the required experience.', 'Needs more experience.', 'Documents verified.',
    'Documents still outstanding.', 'Recommended for deployment.', 'Not suitable for this position.', 'Available to start immediately.',
  ],
  interview: [
    'Interview went well.', 'Good communication skills.', 'Has relevant experience.', 'Needs training.',
    'Recommended for hire.', 'Not suitable.', 'Reference check pending.', 'Did not attend, to be rescheduled.',
  ],
  call: [
    'Spoke to the person.', 'No answer, will try again.', 'Phone off.', 'Number not working.',
    'Asked to call back.', 'Confirmed availability.', 'Will come to the office.', 'Message left with a relative.',
  ],
  query: [
    'Called and explained the situation.', 'Waiting for payroll to confirm.', 'Escalated to management.',
    'Person informed of the outcome.', 'Waiting for the client company to reply.', 'Documents requested from the person.',
    'Issue resolved and person satisfied.', 'Person could not be reached.',
  ],
  leave: [
    'Supporting letter received.', 'Medical note received.', 'Approved as requested.', 'Not approved, insufficient notice.',
    'Return date confirmed with the person.', 'Supervisor informed.',
  ],
  detail: ['None.', 'Details given verbally, document to follow.', 'Person declined to say.', 'Confirmed by documents.'],
};
export const POSITIONS = [
  'General worker', 'Loader / offloader', 'Packer', 'Machine operator', 'Cleaner', 'Security guard', 'Driver', 'Cook / kitchen assistant',
  'Gardener', 'Housekeeper', 'Waiter / waitress', 'Casual labourer', 'Warehouse assistant', 'Cashier', 'Receptionist', 'Mason', 'Carpenter',
  'Electrician', 'Plumber', 'Welder', 'Mechanic', 'Supervisor', 'Clerk',
];

import {
  APPROVAL, AVAILABILITY, QUERY_PRIORITY, QUERY_STATUS, CALL_OUTCOMES, CANDIDATE_STATUS, EMPLOYMENT_STATUS, INTERVIEW_OUTCOMES, SUSPENSION_STATUS,
} from '@/lib/constants';
import { Badge } from './ui';
import { titleCase } from '@/lib/utils';

type Map = Record<string, { label: string; tone: import('@/lib/constants').Tone }>;
function make(map: Map) {
  return function StatusBadge({ value }: { value?: string | null }) {
    if (!value) return <span className="text-slate-400">-</span>;
    const m = map[value];
    return <Badge tone={m?.tone ?? 'slate'}>{m?.label ?? titleCase(value)}</Badge>;
  };
}

export const CandidateStatusBadge = make(CANDIDATE_STATUS);
export const AvailabilityBadge = make(AVAILABILITY);
export const EmploymentBadge = make(EMPLOYMENT_STATUS);
export const CallOutcomeBadge = make(CALL_OUTCOMES);
export const InterviewBadge = make(INTERVIEW_OUTCOMES);
export const ApprovalBadge = make(APPROVAL);
export const QueryStatusBadge = make(QUERY_STATUS);
export const QueryPriorityBadge = make(QUERY_PRIORITY);
export const SuspensionBadge = make(SUSPENSION_STATUS);

export function VerifiedTag({ value }: { value?: string | null }) {
  if (!value) return null;
  return (
    <span className={value === 'verified' ? 'text-xs font-medium text-emerald-700' : 'text-xs text-slate-500'}>
      {value === 'verified' ? 'Verified' : 'Reported'}
    </span>
  );
}

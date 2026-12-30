// Small rules of the two flows, kept pure so they are tested.
import type { JobStatus, LeadActivity, LeadStage, ReportCost, ServiceJob, ServiceReport } from '../data/types';

/** The four columns of My sales. */
export const STEPS = [
  { key: 'follow_up', label: 'Follow up', stage: 'follow_up', dateLabel: 'Call back on', tone: 'warn', empty: 'No follow-ups pending' },
  { key: 'meeting', label: 'Meeting', stage: 'meeting', dateLabel: 'Meeting on', tone: 'completed', empty: 'No meetings pending' },
  { key: 'visit', label: 'Visit/Inspection', stage: 'inspection_aligned', dateLabel: 'Visit on', tone: 'needs_inspection', empty: 'No visits pending' },
  { key: 'quotation', label: 'Quotation', stage: 'proposal_sent', dateLabel: 'Due on', tone: 'in_progress', empty: 'No quotations pending' },
] as const;

export type StepKey = (typeof STEPS)[number]['key'];

export const stepOf = (stage: LeadStage): StepKey =>
  stage === 'meeting' ? 'meeting' : stage === 'inspection_aligned' || stage === 'inspected' ? 'visit' : stage === 'proposal_sent' ? 'quotation' : 'follow_up';

/** Where a lead in My sales came from: the column it was in before this one, with what was noted there. */
export function cameFrom(lead: { id: string; stage: LeadStage }, activities: LeadActivity[]) {
  const history = activities.filter((a) => a.lead_id === lead.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  // A save is recorded as "Meeting", "Moved to Meeting" or "Added to My sales (Meeting)"
  const column = (a: LeadActivity) => STEPS.find((s) => [s.label, `Moved to ${s.label}`, `Added to My sales (${s.label})`].includes(a.outcome ?? ''));
  const before = history.filter((a) => column(a) && column(a)!.key !== stepOf(lead.stage)).pop();
  if (before) return { from: column(before)!.label, tone: column(before)!.tone as string, at: before.created_at, note: before.note };
  // Never moved between columns: either typed straight into My sales, or taken from Leads
  const first = history[0];
  const added = !first || (first.outcome ?? '').startsWith('Added to My sales');
  return { from: added ? 'New' : 'Leads', tone: 'muted', at: first?.created_at ?? null, note: null };
}

/** The last ten digits, so +92 300… and 0300… count as one number. */
export const phoneKey = (phone: string) => phone.replace(/\D/g, '').slice(-10);

export const JOB_LABELS: Record<JobStatus, string> = { aligned: 'Aligned', completed: 'Completed' };

/** A client is told only "Aligned" or "Completed". */
export const clientStatus = (status: JobStatus): JobStatus => (status === 'completed' ? 'completed' : 'aligned');

/** PCO costs for one month ("YYYY-MM"), from submitted reports. */
export function pcoCostRows(pcoId: string, month: string, costs: ReportCost[], reports: ServiceReport[], jobs: ServiceJob[]) {
  const rows = costs
    .filter((c) => c.pco_id === pcoId)
    .flatMap((cost) => {
      const report = reports.find((r) => r.id === cost.report_id);
      if (!report || report.status === 'sent_back' || report.service_date.slice(0, 7) !== month) return [];
      const petrol = Number(cost.petrol_cost);
      const other = Number(cost.other_cost);
      return [{ report, job: jobs.find((j) => j.id === report.job_id), petrol, other, total: petrol + other, description: cost.other_description }];
    })
    .sort((a, b) => a.report.service_date.localeCompare(b.report.service_date));
  return { rows, total: rows.reduce((sum, r) => sum + r.total, 0) };
}

/** The usual treatments, offered for every branch. */
export const TREATMENTS = ['General fumigation', 'Termite treatment', 'Rodent control', 'Cockroach gel', 'Bedbug treatment', 'Mosquito / fly fogging'];

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The usual treatments, then any others this branch has, each listed once. */
export const treatmentNames = (others: string[]) => [...TREATMENTS, ...others].filter((name, i, all) => all.findIndex((n) => sameName(n, name)) === i);

/** What is done on a visit. Visits aligned before treatments were listed carry only their service's name. */
export const visitTreatments = (job: { treatments?: string[] } | undefined, service?: { name: string }) =>
  job?.treatments?.length ? job.treatments : service ? [service.name] : [];
export const visitLabel = (job: { treatments?: string[] } | undefined, service?: { name: string }) => visitTreatments(job, service).join(', ') || 'Service';

/** The one service each branch has; its visits list the treatments. */
export const BRANCH_SERVICE = 'Pest control service';

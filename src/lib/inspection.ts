import type { Inspection, InspectionStatus } from '../data/types';
import { today } from './dates';

export const INSPECTION_LABELS: Record<InspectionStatus, string> = {
  needs_inspection: 'Needs inspection',
  in_progress: 'Inspection in progress',
  done: 'Inspection done',
};

export const SEVERITIES = ['Low', 'Moderate', 'High', 'Severe'] as const;

export interface Finding {
  id: string;
  department: string;
  location: string;
  observation: string;
  photos: string[];
  risk: string;
  recommendation: string;
  foundDate: string;
  fixedDate: string;
  severity: (typeof SEVERITIES)[number];
  responsibility: 'Client' | 'IKPM';
}

/** Meetings are stored with the inspections but are not reports. */
export const isMeeting = (i: Pick<Inspection, 'findings'>) => i.findings.kind === 'meeting';

export const findingsOf = (i: Pick<Inspection, 'findings'>) => (Array.isArray(i.findings.items) ? (i.findings.items as Finding[]) : []);

/** The report already kept for this site of a lead or client. With several, the one with most work in it. */
export function existingReport(all: Inspection[], subjectIds: string[], site: string): Inspection | undefined {
  const key = (name: string | null) => {
    const n = (name ?? '').trim().toLowerCase();
    // Older records with no site belong to the head office
    return n === 'head office' || n === 'main office' ? '' : n;
  };
  return all
    .filter((i) => subjectIds.includes(i.client_id ?? i.lead_id ?? '') && key(i.site) === key(site))
    .sort((a, b) => findingsOf(b).length - findingsOf(a).length || b.created_at.localeCompare(a.created_at))[0];
}

export const openGaps = (items: Finding[]) => items.filter((f) => !f.fixedDate).length;

export const blankFinding = (department: string): Finding => ({
  id: crypto.randomUUID(), department, location: '', observation: '', photos: [], risk: '', recommendation: '',
  foundDate: today(), fixedDate: '', severity: 'Moderate', responsibility: 'Client',
});

/** Puts one finding where another is. The order is the serial number. */
export function moveFinding(items: Finding[], id: string, targetId: string): Finding[] {
  const moved = items.find((f) => f.id === id);
  const target = items.findIndex((f) => f.id === targetId);
  if (!moved || target < 0 || id === targetId) return items;
  const rest = items.filter((f) => f.id !== id);
  rest.splice(target, 0, moved);
  return rest;
}

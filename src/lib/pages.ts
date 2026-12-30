// Which pages each role has, in bottom-bar order. Routes, the bar and "Preview as role" all read this.
import type { AppRole } from './roles';

export const PAGES = {
  'my-sales': 'My sales',
  leads: 'Leads',
  calendar: 'Calendar',
  'align-service': 'Align Service',
  'monthly-status': 'Monthly Status',
  inspections: 'Inspections',
  manage: 'Manage',
  clients: 'Clients',
  employees: 'Employees',
  'pco-costs': 'PCO Costs',
  settings: 'Settings',
  documents: 'Documents',
  'service-status': 'Service Status',
} as const;

export type PageKey = keyof typeof PAGES;

export const ROLE_PAGES: Record<AppRole, PageKey[]> = {
  sales: ['my-sales', 'leads'],
  operation: ['calendar', 'align-service', 'monthly-status'],
  entomologist: ['calendar', 'inspections'],
  // Admin reaches every other page from the boxes on Manage
  admin: ['calendar', 'manage'],
  client: ['calendar', 'documents', 'service-status'],
};

/** Where a role finds the inspection reports. */
export const inspectionsPath = (role: AppRole | null) => (role === 'admin' ? '/manage/inspections' : '/inspections');

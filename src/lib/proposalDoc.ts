// What a proposal holds: saved in proposals.details and drawn by proposalPdf.
import type { FormulaLine, ScopeSection, ServicePlanItem, ServicePlanPreset } from './proposalPlan';

export interface ProposalDoc {
  id: string;
  revisionNumber: number;
  status: string;
  customerType: 'company' | 'individual';
  customerId: string;
  customerName: string;
  createdAt: string;
  preparedByName: string;
  clientAddress?: string;
  attentionTo?: { name: string; designation?: string };
  branchId?: string;
  branchName?: string;
  siteAddress?: string;
  scopeOfWork: string;
  coverLetter?: string;
  scopeSections?: ScopeSection[];
  terms?: string[];
  servicePlanPreset?: ServicePlanPreset;
  servicePlan?: (ServicePlanItem & { formulas?: FormulaLine[] })[];
  serviceVisitsPerMonth?: number;
  followUpVisitsPerMonth?: number;
  documentationIncluded?: string[];
  monthlyRate?: number;
  taxMode?: 'exclusive' | 'inclusive';
  tenureMonths?: number;
  tenureStart?: string;
  tenureEnd?: string;
  taxPercent: number;
  taxAmount: number;
  discountPercent: number;
  discountAmount: number;
  subtotal: number;
  totalAmount: number;
  validityDays: number;
  paymentTerms: string;
  paymentTermsDays?: number;
  warrantyPeriodMonths?: number;
  exclusions?: string;
  deviceOwnership?: string;
  lineItems: { serviceName: string; treatmentMethod?: string; chemicalsSuggested?: string; frequency?: string; quantity: number; unitPrice: number; totalPrice: number }[];
  branchBreakdowns?: {
    branchName: string;
    address?: string;
    services?: { service: string; formula?: string; frequency?: string }[];
    treatment?: string;
    visitsPerMonth?: number;
    monthlyAmount: number;
  }[];
  templateSnapshot?: unknown;
}

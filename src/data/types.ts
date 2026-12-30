// Rows of the Supabase tables, as defined in supabase/migrations.
import type { AppRole, ProfileRow } from '../lib/roles';

export type LeadStage = 'new' | 'contacted' | 'follow_up' | 'meeting' | 'inspection_aligned' | 'proposal_sent' | 'inspected' | 'converted' | 'lost';
export type InspectionStatus = 'needs_inspection' | 'in_progress' | 'done';
export type JobStatus = 'aligned' | 'completed';
export type ReportStatus = 'submitted' | 'verified' | 'sent_back';
export type CustomerKind = 'company' | 'individual';
export type { AppRole };

export interface LeadContact {
  name: string;
  phone: string;
  role: string;
}

export interface Lead {
  id: string;
  code: string;
  customer_type: CustomerKind;
  title: string;
  contact_name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  area: string | null;
  source: string | null;
  pest_issues: string[];
  /** People to contact besides the main one. */
  contacts: LeadContact[];
  branches: { name?: string; address?: string; city?: string; contactName?: string; contactPhone?: string }[];
  notes: string | null;
  estimated_value: number | null;
  stage: LeadStage;
  lost_reason: string | null;
  next_follow_up: string | null;
  owner_id: string | null;
  next_at: string | null;
  client_id: string | null;
  converted_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadActivity {
  id: string;
  lead_id: string;
  kind: 'follow_up' | 'meeting' | 'note';
  channel: string | null;
  due_at: string | null;
  done_at: string | null;
  note: string | null;
  outcome: string | null;
  created_by: string | null;
  created_at: string;
}

export interface LeadConversion {
  lead_id: string;
  lead_code: string;
  title: string;
  converted_at: string;
}

export interface Proposal {
  id: string;
  code: string;
  lead_id: string;
  status: 'draft' | 'sent' | 'accepted' | 'declined';
  total_amount: number;
  sent_at: string | null;
  details: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Inspection {
  id: string;
  /** Typed on the inspection itself. Older ones, and those Sales asks for, point at a lead or client instead. */
  client_name: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  lead_id: string | null;
  client_id: string | null;
  site: string | null;
  scheduled_date: string;
  scheduled_time: string | null;
  address: string | null;
  instructions: string | null;
  status: InspectionStatus;
  inspector_id: string | null;
  findings: Record<string, unknown>;
  notes: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  code: string;
  customer_type: CustomerKind;
  name: string;
  contact_name: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  area: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Site {
  id: string;
  client_id: string;
  name: string;
  address: string | null;
  city: string | null;
  area: string | null;
  contact_name: string | null;
  contact_phone: string | null;
}

export interface ClientService {
  id: string;
  client_id: string;
  site_id: string | null;
  name: string;
  frequency: string | null;
  is_active: boolean;
}

export interface ServiceJob {
  id: string;
  client_service_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  treatments: string[];
  status: JobStatus;
  created_by: string | null;
  created_at: string;
}

export interface ServiceReport {
  id: string;
  job_id: string;
  service_date: string;
  status: ReportStatus;
  submitted_by: string | null;
  submitted_at: string;
  decided_by: string | null;
  decided_at: string | null;
  send_back_reason: string | null;
}

export interface ReportCost {
  report_id: string;
  pco_id: string;
  petrol_cost: number;
  other_cost: number;
  other_description: string | null;
}

export interface Employee {
  id: string;
  name: string;
  phone: string | null;
  joining_date: string | null;
  is_active: boolean;
}

export interface EmployeePrivate {
  employee_id: string;
  cnic: string | null;
}

export interface DocumentRow {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  service_report_id: string | null;
  title: string;
  category: string;
  public_id: string | null;
  resource_type: string | null;
  url: string;
  file_name: string;
  file_size: number | null;
  file_type: string | null;
  uploaded_by: string | null;
  uploaded_at: string;
}

export interface AuditLog {
  id: number;
  at: string;
  actor_id: string | null;
  action: string;
  table_name: string;
  record_id: string;
}

export interface Tables {
  leads: Lead;
  lead_activities: LeadActivity;
  lead_conversions: LeadConversion;
  proposals: Proposal;
  inspections: Inspection;
  clients: Client;
  sites: Site;
  client_services: ClientService;
  service_jobs: ServiceJob;
  service_reports: ServiceReport;
  service_report_costs: ReportCost;
  employees: Employee;
  employee_private: EmployeePrivate;
  documents: DocumentRow;
  profiles: ProfileRow;
  audit_logs: AuditLog;
}
export type TableName = keyof Tables;

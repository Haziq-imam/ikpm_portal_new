// Writes for the lead flow and the service flow. The database enforces who may do what;
// these throw with its message so the screen can show it.
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { BRANCH_SERVICE } from '../lib/flow';
import type { StoredFile } from '../types/document';
import { refreshTables } from './liveTable';
import type { Client, ClientService, Employee, Inspection, Lead, LeadActivity, Proposal, Site, TableName } from './types';

const friendly = (error: PostgrestError) => {
  if (error.code === '42501') return 'You are not allowed to do this.';
  if (error.code === '23505') return error.message.includes('phone') ? 'A client with this phone number already exists.' : 'This already exists.';
  return error.message;
};

/** Returns the affected row. An update the access rules hide changes nothing, so that is an error too. */
async function write<T>(
  query: PromiseLike<{ data: unknown; error: PostgrestError | null }>,
  ...tables: TableName[]
): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(friendly(error));
  const row = Array.isArray(data) ? data[0] : data;
  if (row === undefined || row === null) throw new Error('You are not allowed to change this record.');
  await refreshTables(...tables);
  return row as T;
}

type Fields<T, K extends keyof T> = Partial<Pick<T, K>>;
type LeadFields = Fields<Lead, 'customer_type' | 'title' | 'contact_name' | 'phone' | 'email' | 'address' | 'city' | 'area' | 'source' | 'pest_issues' | 'contacts' | 'branches' | 'notes' | 'estimated_value' | 'stage' | 'lost_reason' | 'next_follow_up' | 'owner_id' | 'next_at'>;
type ClientFields = Fields<Client, 'customer_type' | 'name' | 'contact_name' | 'phone' | 'email' | 'address' | 'city' | 'area' | 'is_active'>;

// ---------- Lead flow ----------
export const addLead = (lead: LeadFields) => write<Lead>(supabase.from('leads').insert(lead).select(), 'leads');
export const updateLead = (id: string, patch: LeadFields) =>
  write<Lead>(supabase.from('leads').update(patch).eq('id', id).select(), 'leads');

export const addActivity = (activity: Fields<LeadActivity, 'lead_id' | 'kind' | 'channel' | 'due_at' | 'note' | 'outcome' | 'done_at'>) =>
  write<LeadActivity>(supabase.from('lead_activities').insert(activity).select(), 'lead_activities');
export const saveProposal = (proposal: Fields<Proposal, 'id' | 'lead_id' | 'status' | 'total_amount' | 'sent_at' | 'details'>) => {
  const { id, ...fields } = proposal;
  const table = supabase.from('proposals');
  return write<Proposal>((id ? table.update(fields).eq('id', id) : table.insert(fields)).select(), 'proposals');
};

/** Sales aligns an inspection date; an entomologist or admin may also create one. */
export const alignInspection = (inspection: Fields<Inspection, 'lead_id' | 'client_id' | 'client_name' | 'contact_name' | 'contact_phone' | 'site' | 'scheduled_date' | 'scheduled_time' | 'address' | 'instructions' | 'findings'>) =>
  write<Inspection>(supabase.from('inspections').insert(inspection).select(), 'inspections');
export const updateInspection = (
  id: string,
  patch: Fields<Inspection, 'client_name' | 'contact_name' | 'contact_phone' | 'site' | 'scheduled_date' | 'scheduled_time' | 'address' | 'instructions' | 'status' | 'inspector_id' | 'findings' | 'notes' | 'completed_at'>
) => write<Inspection>(supabase.from('inspections').update(patch).eq('id', id).select(), 'inspections');

export async function addLeadAsClient(leadId: string) {
  const id = await write<string>(supabase.rpc('add_lead_as_client', { p_lead: leadId }), 'leads', 'clients', 'sites', 'documents', 'lead_conversions');
  // A lead with no branches still gets its first site
  const sites = await supabase.from('sites').select('id').eq('client_id', id).limit(1);
  if (sites.error) throw new Error(friendly(sites.error));
  if (!sites.data.length) {
    const { data: c, error } = await supabase.from('clients').select('address, city, contact_name, phone').eq('id', id).single();
    if (error) throw new Error(friendly(error));
    await addSite({ client_id: id, name: 'Head Office', address: c.address, city: c.city, contact_name: c.contact_name, contact_phone: c.phone });
  }
  return id;
}

/** Takes a pool lead. Fails if someone else took it first. */
export async function claimLead(id: string, ownerId: string, patch: LeadFields = {}) {
  const { data, error } = await supabase.from('leads').update({ ...patch, owner_id: ownerId }).eq('id', id).is('owner_id', null).select();
  await refreshTables('leads');
  if (error) throw new Error(friendly(error));
  if (!data.length) throw new Error('Someone else has already moved this lead.');
}

export async function importLeads(leads: LeadFields[]) {
  for (let from = 0; from < leads.length; from += 500) {
    const { error } = await supabase.from('leads').insert(leads.slice(from, from + 500));
    if (error) throw new Error(`${friendly(error)} (${from} leads were imported before this)`);
  }
  await refreshTables('leads');
}

// ---------- Clients and employees ----------
export const addClient = (client: ClientFields) => write<Client>(supabase.from('clients').insert(client).select(), 'clients');
export const updateClient = (id: string, patch: ClientFields) =>
  write<Client>(supabase.from('clients').update(patch).eq('id', id).select(), 'clients');

export const addSite = (site: Partial<Omit<Site, 'id'>>) => write<Site>(supabase.from('sites').insert(site).select(), 'sites');
export const updateSite = (id: string, patch: Partial<Omit<Site, 'id'>>) =>
  write<Site>(supabase.from('sites').update(patch).eq('id', id).select(), 'sites');
export async function saveEmployee({ id, cnic, ...fields }: Partial<Employee> & { cnic?: string }) {
  const table = supabase.from('employees');
  const employee = await write<Employee>((id ? table.update(fields).eq('id', id) : table.insert(fields)).select(), 'employees');
  if (cnic !== undefined) {
    await write(
      supabase.from('employee_private').upsert({ employee_id: employee.id, cnic: cnic.trim() || null }).select(),
      'employee_private'
    );
  }
  return employee;
}

// ---------- Service flow ----------
/** One visit to a branch with every treatment on it. The branch's service row is made on its first visit. */
export async function alignVisit(v: { clientId: string; siteId: string; date: string; time?: string; treatments: string[] }) {
  const found = await supabase.from('client_services').select('id').eq('site_id', v.siteId).eq('name', BRANCH_SERVICE).limit(1);
  if (found.error) throw new Error(friendly(found.error));
  const service =
    found.data[0] ?? (await write<ClientService>(supabase.from('client_services').insert({ client_id: v.clientId, site_id: v.siteId, name: BRANCH_SERVICE }).select(), 'client_services'));
  return write(
    supabase.from('service_jobs').insert({ client_service_id: service.id, scheduled_date: v.date, treatments: v.treatments, ...(v.time ? { scheduled_time: v.time } : {}) }).select(),
    'service_jobs'
  );
}
export const changeVisit = (jobId: string, patch: { scheduled_date?: string; treatments?: string[] }) =>
  write(supabase.from('service_jobs').update(patch).eq('id', jobId).select(), 'service_jobs');

export const submitReport = (report: {
  jobId: string;
  serviceDate: string;
  pcoId: string;
  petrolCost?: number;
  otherCost?: number;
  otherDescription?: string;
}) =>
  write<string>(
    supabase.rpc('submit_report', {
      p_job: report.jobId,
      p_service_date: report.serviceDate,
      p_pco: report.pcoId,
      p_petrol: report.petrolCost ?? 0,
      p_other: report.otherCost ?? 0,
      p_other_description: report.otherDescription?.trim() || null,
    }),
    'service_reports', 'service_report_costs', 'service_jobs'
  );

// ---------- Documents (the file itself is already in Cloudinary) ----------
export const removeDocument = (id: string) => write(supabase.from('documents').delete().eq('id', id).select(), 'documents');
export const addDocument = (
  owner: { leadId: string } | { clientId: string } | { serviceReportId: string },
  title: string,
  file: StoredFile,
  category = 'other'
) =>
  write(
    supabase
      .from('documents')
      .insert({
        lead_id: 'leadId' in owner ? owner.leadId : null,
        client_id: 'clientId' in owner ? owner.clientId : null,
        service_report_id: 'serviceReportId' in owner ? owner.serviceReportId : null,
        title,
        category,
        url: file.url,
        public_id: file.publicId ?? null,
        resource_type: file.resourceType ?? null,
        file_name: file.fileName,
        file_size: file.fileSize,
        file_type: file.fileType,
      })
      .select(),
    'documents'
  );

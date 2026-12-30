-- IKPM Portal: tables, keys and indexes for the lead flow and the service flow.
create schema if not exists private;

create type public.app_role as enum ('admin', 'sales', 'operation', 'entomologist', 'client');
create type public.lead_stage as enum ('new', 'contacted', 'follow_up', 'meeting', 'inspection_aligned', 'proposal_sent', 'inspected', 'converted', 'lost');
create type public.inspection_status as enum ('needs_inspection', 'in_progress', 'done');
create type public.job_status as enum ('aligned', 'to_verify', 'completed');
create type public.report_status as enum ('submitted', 'verified', 'sent_back');

create sequence public.lead_code_seq;
create sequence public.client_code_seq;
create sequence public.proposal_code_seq;

-- Digits only, last 10: 0300-1234567 and +92 300 1234567 are the same number.
create function public.phone_key(phone text) returns text
language sql immutable set search_path = ''
as $$ select right(regexp_replace(phone, '\D', '', 'g'), 10) $$;

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'CL-' || to_char(now(), 'YYYY') || '-' || to_char(nextval('public.client_code_seq'), 'FM000000'),
  customer_type text not null default 'company' check (customer_type in ('company', 'individual')),
  name text not null check (btrim(name) <> ''),
  contact_name text,
  phone text not null check (length(public.phone_key(phone)) >= 7),
  phone_key text generated always as (public.phone_key(phone)) stored unique,
  email text,
  address text,
  city text,
  area text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null,
  phone text,
  role public.app_role not null,
  client_id uuid references public.clients (id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A client login belongs to exactly one client; staff belong to none.
  check ((role = 'client') = (client_id is not null))
);
create index profiles_client_idx on public.profiles (client_id);

-- One row, written by the server function that creates the first admin.
create table public.app_setup (
  id boolean primary key default true check (id),
  admin_id uuid references auth.users (id),
  completed_at timestamptz not null default now()
);

create table public.company_profile (
  id boolean primary key default true check (id),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.document_templates (
  kind text not null,
  version integer not null check (version > 0),
  data jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null default auth.uid(),
  saved_at timestamptz not null default now(),
  primary key (kind, version)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'LD-' || to_char(now(), 'YYYY') || '-' || to_char(nextval('public.lead_code_seq'), 'FM000000'),
  customer_type text not null default 'company' check (customer_type in ('company', 'individual')),
  title text not null check (btrim(title) <> ''),
  contact_name text not null,
  phone text not null,
  email text,
  address text,
  city text,
  area text,
  source text,
  pest_issues text[] not null default '{}',
  contacts jsonb not null default '[]',
  branches jsonb not null default '[]',
  notes text,
  estimated_value numeric(14, 2),
  stage public.lead_stage not null default 'new',
  lost_reason text,
  next_follow_up date,
  client_id uuid unique references public.clients (id) on delete restrict,
  converted_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((stage = 'converted') = (client_id is not null))
);
create index leads_stage_idx on public.leads (stage);
create index leads_follow_up_idx on public.leads (next_follow_up) where next_follow_up is not null;
create index leads_created_by_idx on public.leads (created_by);

-- Follow-ups, meetings and history entries.
create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  kind text not null check (kind in ('follow_up', 'meeting', 'note')),
  channel text,
  due_at timestamptz,
  done_at timestamptz,
  note text,
  outcome text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index lead_activities_lead_idx on public.lead_activities (lead_id);
create index lead_activities_due_idx on public.lead_activities (kind, due_at) where done_at is null;

-- What Sales is allowed to know about a lead once it has become a client.
create table public.lead_conversions (
  lead_id uuid primary key references public.leads (id) on delete cascade,
  lead_code text not null,
  title text not null,
  converted_at timestamptz not null default now()
);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'PR-' || to_char(now(), 'YYYY') || '-' || to_char(nextval('public.proposal_code_seq'), 'FM000000'),
  lead_id uuid not null references public.leads (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  total_amount numeric(14, 2) not null default 0,
  sent_at timestamptz,
  -- Line items, scope, terms and the rest of the existing Proposal shape.
  details jsonb not null default '{}',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index proposals_lead_idx on public.proposals (lead_id);

create table public.inspections (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time,
  address text,
  instructions text,
  status public.inspection_status not null default 'needs_inspection',
  inspector_id uuid references public.profiles (id) on delete set null,
  -- Pests, severity, area, risk findings and photos.
  findings jsonb not null default '{}',
  notes text,
  completed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index inspections_lead_idx on public.inspections (lead_id);
create index inspections_date_idx on public.inspections (scheduled_date);
create index inspections_inspector_idx on public.inspections (inspector_id);

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  address text,
  city text,
  area text,
  contact_name text,
  contact_phone text,
  created_at timestamptz not null default now()
);
create index sites_client_idx on public.sites (client_id);

create table public.client_services (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  site_id uuid references public.sites (id) on delete set null,
  name text not null check (btrim(name) <> ''),
  frequency text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index client_services_client_idx on public.client_services (client_id);
create index client_services_site_idx on public.client_services (site_id);

create table public.service_jobs (
  id uuid primary key default gen_random_uuid(),
  client_service_id uuid not null references public.client_services (id) on delete restrict,
  scheduled_date date not null,
  status public.job_status not null default 'aligned',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_service_id, scheduled_date)
);
create index service_jobs_date_idx on public.service_jobs (scheduled_date);

create table public.service_reports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.service_jobs (id) on delete restrict,
  service_date date not null,
  status public.report_status not null default 'submitted',
  submitted_by uuid references public.profiles (id) on delete set null,
  submitted_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  send_back_reason text
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  phone text,
  joining_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- CNIC is kept apart so only an admin can read it.
create table public.employee_private (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  cnic text unique
);

-- PCO and money, kept apart so a client can never read it.
create table public.service_report_costs (
  report_id uuid primary key references public.service_reports (id) on delete cascade,
  pco_id uuid not null references public.employees (id) on delete restrict,
  petrol_cost numeric(12, 2) not null default 0 check (petrol_cost >= 0),
  other_cost numeric(12, 2) not null default 0 check (other_cost >= 0),
  other_description text,
  check (other_cost = 0 or btrim(coalesce(other_description, '')) <> '')
);
create index service_report_costs_pco_idx on public.service_report_costs (pco_id);

-- Files stay in Cloudinary; this records who they belong to.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete cascade,
  client_id uuid references public.clients (id) on delete restrict,
  service_report_id uuid references public.service_reports (id) on delete cascade,
  title text not null,
  category text not null default 'other',
  public_id text,
  resource_type text,
  url text not null,
  file_name text not null,
  file_size bigint,
  file_type text,
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  check (lead_id is not null or client_id is not null or service_report_id is not null)
);
create index documents_lead_idx on public.documents (lead_id);
create index documents_client_idx on public.documents (client_id);
create index documents_report_idx on public.documents (service_report_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  table_name text not null,
  record_id text not null,
  before_data jsonb,
  after_data jsonb
);
create index audit_logs_at_idx on public.audit_logs (at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);

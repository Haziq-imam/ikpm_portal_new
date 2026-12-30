-- Row Level Security and grants. Roles: admin, sales, operation, entomologist, client.

-- ---------- Who is calling (read from profiles, so a change applies at once) ----------
create function private.app_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = (select auth.uid()) and is_active $$;

create function private.my_client_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select client_id from public.profiles where id = (select auth.uid()) and is_active and role = 'client' $$;

create function private.lead_is_open(p_lead uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.leads where id = p_lead and stage <> 'converted') $$;

create function private.report_is_verified(p_report uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.service_reports where id = p_report and status = 'verified') $$;

revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------- Grants: nothing for anon; signed-in users get only what is listed ----------
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

grant select on public.profiles to authenticated;
-- Accounts are created by a server function only, so there is no insert grant.
grant update (full_name, phone, role, is_active, client_id) on public.profiles to authenticated;

grant select, insert, update on public.company_profile to authenticated;
grant select, insert on public.document_templates to authenticated;

grant select, delete on public.leads to authenticated;
-- client_id and converted_at are set only by add_lead_as_client().
grant insert (customer_type, title, contact_name, phone, email, address, city, area, source, pest_issues, contacts, branches, notes, estimated_value, stage, lost_reason, next_follow_up),
      update (customer_type, title, contact_name, phone, email, address, city, area, source, pest_issues, contacts, branches, notes, estimated_value, stage, lost_reason, next_follow_up)
  on public.leads to authenticated;

grant select, insert, update, delete on public.lead_activities, public.proposals, public.clients, public.sites, public.client_services, public.employees, public.employee_private, public.documents to authenticated;
grant select on public.lead_conversions, public.audit_logs to authenticated;
grant select, insert, update, delete on public.inspections to authenticated;

-- A job's status changes only through its report.
grant select, delete on public.service_jobs to authenticated;
grant insert (client_service_id, scheduled_date), update (scheduled_date) on public.service_jobs to authenticated;

grant select on public.service_reports to authenticated;
grant insert (job_id, service_date), update (service_date, status, send_back_reason) on public.service_reports to authenticated;
grant select, insert, update on public.service_report_costs to authenticated;

-- ---------- Row Level Security on every table ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- app_setup has no policy on purpose: only the server (service_role) may touch it.

create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select private.app_role()) = 'admin'
  or ((select private.app_role()) in ('sales', 'operation', 'entomologist') and role <> 'client')
);
create policy profiles_update on public.profiles for update to authenticated
  using ((select private.app_role()) = 'admin' or (id = (select auth.uid()) and is_active))
  with check ((select private.app_role()) = 'admin' or id = (select auth.uid()));

create policy company_profile_read on public.company_profile for select to authenticated
  using ((select private.app_role()) is not null);
create policy company_profile_add on public.company_profile for insert to authenticated
  with check ((select private.app_role()) = 'admin');
create policy company_profile_edit on public.company_profile for update to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');

create policy templates_read on public.document_templates for select to authenticated
  using ((select private.app_role()) in ('admin', 'sales', 'operation', 'entomologist'));
create policy templates_add on public.document_templates for insert to authenticated
  with check ((select private.app_role()) = 'admin');

-- Leads: Sales stops seeing a lead once it is a client.
create policy leads_read on public.leads for select to authenticated using (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and stage <> 'converted')
);
create policy leads_add on public.leads for insert to authenticated
  with check ((select private.app_role()) in ('admin', 'sales'));
create policy leads_edit on public.leads for update to authenticated
  using ((select private.app_role()) = 'admin' or ((select private.app_role()) = 'sales' and stage <> 'converted'))
  with check ((select private.app_role()) in ('admin', 'sales'));
create policy leads_remove on public.leads for delete to authenticated
  using ((select private.app_role()) = 'admin');

create policy activities_read on public.lead_activities for select to authenticated using (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id))
);
create policy activities_write on public.lead_activities for all to authenticated
  using ((select private.app_role()) = 'admin' or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)))
  with check ((select private.app_role()) = 'admin' or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)));

create policy conversions_read on public.lead_conversions for select to authenticated
  using ((select private.app_role()) in ('admin', 'sales', 'entomologist'));

create policy proposals_all on public.proposals for all to authenticated
  using ((select private.app_role()) = 'admin' or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)))
  with check ((select private.app_role()) = 'admin' or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)));

create policy inspections_read on public.inspections for select to authenticated using (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id))
);
create policy inspections_add on public.inspections for insert to authenticated with check (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id))
);
create policy inspections_edit on public.inspections for update to authenticated
  using ((select private.app_role()) in ('admin', 'entomologist') or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)))
  with check ((select private.app_role()) in ('admin', 'entomologist') or ((select private.app_role()) = 'sales' and private.lead_is_open(lead_id)));
create policy inspections_remove on public.inspections for delete to authenticated
  using ((select private.app_role()) = 'admin');

-- Clients and their data: Sales has no policy at all.
create policy clients_read on public.clients for select to authenticated using (
  (select private.app_role()) in ('admin', 'operation', 'entomologist') or id = (select private.my_client_id())
);
create policy clients_write on public.clients for all to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');

create policy sites_read on public.sites for select to authenticated using (
  (select private.app_role()) in ('admin', 'operation', 'entomologist') or client_id = (select private.my_client_id())
);
create policy sites_write on public.sites for all to authenticated
  using ((select private.app_role()) in ('admin', 'operation')) with check ((select private.app_role()) in ('admin', 'operation'));

create policy services_read on public.client_services for select to authenticated using (
  (select private.app_role()) in ('admin', 'operation', 'entomologist') or client_id = (select private.my_client_id())
);
create policy services_write on public.client_services for all to authenticated
  using ((select private.app_role()) in ('admin', 'operation')) with check ((select private.app_role()) in ('admin', 'operation'));

create policy jobs_read on public.service_jobs for select to authenticated using (
  (select private.app_role()) in ('admin', 'operation', 'entomologist')
  or exists (select 1 from public.client_services s
             where s.id = client_service_id and s.client_id = (select private.my_client_id()))
);
create policy jobs_write on public.service_jobs for all to authenticated
  using ((select private.app_role()) in ('admin', 'operation')) with check ((select private.app_role()) in ('admin', 'operation'));

create policy reports_read on public.service_reports for select to authenticated
  using ((select private.app_role()) in ('admin', 'operation', 'entomologist'));
create policy reports_add on public.service_reports for insert to authenticated
  with check ((select private.app_role()) = 'operation');
create policy reports_edit on public.service_reports for update to authenticated
  using ((select private.app_role()) in ('operation', 'entomologist'))
  with check ((select private.app_role()) in ('operation', 'entomologist'));

create policy costs_read on public.service_report_costs for select to authenticated
  using ((select private.app_role()) in ('admin', 'operation', 'entomologist'));
create policy costs_add on public.service_report_costs for insert to authenticated
  with check ((select private.app_role()) = 'operation' and not private.report_is_verified(report_id));
create policy costs_edit on public.service_report_costs for update to authenticated
  using ((select private.app_role()) = 'operation' and not private.report_is_verified(report_id))
  with check ((select private.app_role()) = 'operation' and not private.report_is_verified(report_id));

create policy employees_read on public.employees for select to authenticated
  using ((select private.app_role()) in ('admin', 'operation', 'entomologist'));
create policy employees_write on public.employees for all to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');
create policy employee_private_all on public.employee_private for all to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');

create policy documents_admin on public.documents for all to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');
create policy documents_sales on public.documents for all to authenticated
  using ((select private.app_role()) = 'sales' and client_id is null and service_report_id is null and private.lead_is_open(lead_id))
  with check ((select private.app_role()) = 'sales' and client_id is null and service_report_id is null and private.lead_is_open(lead_id));
create policy documents_staff_read on public.documents for select to authenticated
  using ((select private.app_role()) in ('operation', 'entomologist'));
create policy documents_report_add on public.documents for insert to authenticated
  with check ((select private.app_role()) = 'operation' and service_report_id is not null and not private.report_is_verified(service_report_id));
create policy documents_report_remove on public.documents for delete to authenticated
  using ((select private.app_role()) = 'operation' and service_report_id is not null and not private.report_is_verified(service_report_id));
create policy documents_inspection_add on public.documents for insert to authenticated
  with check ((select private.app_role()) = 'entomologist' and lead_id is not null and service_report_id is null);
-- Clients see only the documents of their own verified reports.
create policy documents_client_read on public.documents for select to authenticated using (
  client_id = (select private.my_client_id())
  and service_report_id is not null
  and private.report_is_verified(service_report_id)
);

create policy audit_read on public.audit_logs for select to authenticated
  using ((select private.app_role()) = 'admin');

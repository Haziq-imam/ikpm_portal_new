-- Rules that row policies cannot express. A null auth.uid() means a trusted server or SQL session.

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'clients', 'leads', 'proposals', 'inspections', 'service_jobs', 'employees', 'company_profile'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Nobody changes their own role; only an admin changes anyone's.
create function private.guard_profile() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  if (new.role, new.is_active, new.client_id) is distinct from (old.role, old.is_active, old.client_id) then
    if old.id = (select auth.uid()) then raise exception 'You cannot change your own role or access'; end if;
    if coalesce((select private.app_role()) <> 'admin', true) then raise exception 'Only an admin can change roles'; end if;
  end if;
  return new;
end $$;
create trigger guard before update on public.profiles for each row execute function private.guard_profile();

-- Sales aligns the date; only an entomologist or admin performs the inspection.
create function private.guard_inspection() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if coalesce((select private.app_role()) <> 'sales', true) then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'needs_inspection' or new.inspector_id is not null or new.findings <> '{}'::jsonb
       or new.notes is not null or new.completed_at is not null then
      raise exception 'Sales can only align an inspection date';
    end if;
  elsif old.status <> 'needs_inspection'
     or (new.status, new.inspector_id, new.findings, new.notes, new.completed_at, new.lead_id)
        is distinct from (old.status, old.inspector_id, old.findings, old.notes, old.completed_at, old.lead_id) then
    raise exception 'Sales can only align an inspection date';
  end if;
  return new;
end $$;
create trigger guard before insert or update on public.inspections for each row execute function private.guard_inspection();

create function private.guard_job_date() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.scheduled_date <> old.scheduled_date and exists (select 1 from public.service_reports where job_id = old.id) then
    raise exception 'The date cannot change after the report is submitted';
  end if;
  return new;
end $$;
create trigger guard before update on public.service_jobs for each row execute function private.guard_job_date();

-- submitted -> verified | sent_back (entomologist); sent_back -> submitted (operation).
create function private.guard_report() returns trigger
language plpgsql set search_path = ''
as $$
declare r public.app_role := (select private.app_role());
begin
  if (select auth.uid()) is null then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'submitted';
    new.submitted_by := (select auth.uid());
    new.submitted_at := now();
    return new;
  end if;
  if r = 'operation' and old.status = 'sent_back' and new.status = 'submitted' then
    new.submitted_by := (select auth.uid());
    new.submitted_at := now();
    new.decided_by := null;
    new.decided_at := null;
    new.send_back_reason := null;
  elsif r = 'entomologist' and old.status = 'submitted' and new.status in ('verified', 'sent_back')
        and new.service_date = old.service_date then
    if new.status = 'sent_back' and btrim(coalesce(new.send_back_reason, '')) = '' then
      raise exception 'Give a reason for sending the report back';
    end if;
    if new.status = 'verified' then new.send_back_reason := null; end if;
    new.decided_by := (select auth.uid());
    new.decided_at := now();
  else
    raise exception 'This report change is not allowed';
  end if;
  return new;
end $$;
create trigger guard before insert or update on public.service_reports for each row execute function private.guard_report();

create function private.sync_job_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.service_jobs set status = case new.status
      when 'submitted' then 'to_verify'::public.job_status
      when 'verified' then 'completed'::public.job_status
      else 'aligned'::public.job_status end
  where id = new.job_id;
  return null;
end $$;
create trigger sync_job after insert or update of status on public.service_reports for each row execute function private.sync_job_status();

-- A file's owner and uploader come from the database, not from the browser.
create function private.stamp_document() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.service_report_id is not null then
    select s.client_id into new.client_id
      from public.service_reports r
      join public.service_jobs j on j.id = r.job_id
      join public.client_services s on s.id = j.client_service_id
     where r.id = new.service_report_id;
    new.lead_id := null;
  end if;
  if (select auth.uid()) is not null then new.uploaded_by := (select auth.uid()); end if;
  return new;
end $$;
create trigger stamp before insert on public.documents for each row execute function private.stamp_document();

create function private.audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare rec jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into public.audit_logs (actor_id, action, table_name, record_id, before_data, after_data)
  values ((select auth.uid()), lower(tg_op), tg_table_name, rec ->> 'id',
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'clients', 'leads', 'proposals', 'inspections', 'service_jobs', 'service_reports', 'employees', 'documents'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------- Add as Client ----------
create function private.add_lead_as_client(p_lead uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  l public.leads;
  new_client uuid;
begin
  if coalesce((select private.app_role()) not in ('admin', 'entomologist'), true) then
    raise exception 'Only an admin or entomologist can add a client' using errcode = '42501';
  end if;
  select * into l from public.leads where id = p_lead for update;
  if not found then raise exception 'Lead not found'; end if;
  if l.client_id is not null then raise exception 'This lead is already a client'; end if;
  if exists (select 1 from public.clients where phone_key = public.phone_key(l.phone)) then
    raise exception 'A client with this phone number already exists' using errcode = '23505';
  end if;

  insert into public.clients (customer_type, name, contact_name, phone, email, address, city, area)
  values (l.customer_type, l.title, l.contact_name, l.phone, l.email, l.address, l.city, l.area)
  returning id into new_client;

  insert into public.sites (client_id, name, address, city, contact_name, contact_phone)
  select new_client, coalesce(b ->> 'name', l.title), b ->> 'address', b ->> 'city', b ->> 'contactName', b ->> 'contactPhone'
    from jsonb_array_elements(l.branches) b;

  update public.leads set client_id = new_client, stage = 'converted', converted_at = now() where id = p_lead;
  update public.documents set client_id = new_client where lead_id = p_lead;
  insert into public.lead_conversions (lead_id, lead_code, title) values (l.id, l.code, l.title);
  return new_client;
end $$;

create function public.add_lead_as_client(p_lead uuid) returns uuid
language sql security invoker set search_path = ''
as $$ select private.add_lead_as_client(p_lead) $$;

-- ---------- Submit Report (and resubmit after "Send back") ----------
create function public.submit_report(
  p_job uuid, p_service_date date, p_pco uuid, p_petrol numeric default 0, p_other numeric default 0, p_other_description text default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare report uuid;
begin
  insert into public.service_reports (job_id, service_date) values (p_job, p_service_date)
  on conflict (job_id) do update set service_date = excluded.service_date, status = 'submitted'
  returning id into report;

  insert into public.service_report_costs (report_id, pco_id, petrol_cost, other_cost, other_description)
  values (report, p_pco, p_petrol, p_other, p_other_description)
  on conflict (report_id) do update set pco_id = excluded.pco_id, petrol_cost = excluded.petrol_cost,
    other_cost = excluded.other_cost, other_description = excluded.other_description;
  return report;
end $$;

revoke execute on function private.add_lead_as_client(uuid) from public;
grant execute on function private.add_lead_as_client(uuid) to authenticated, service_role;
revoke execute on function public.add_lead_as_client(uuid) from public, anon;
revoke execute on function public.submit_report(uuid, date, uuid, numeric, numeric, text) from public, anon;
grant execute on function public.add_lead_as_client(uuid) to authenticated, service_role;
grant execute on function public.submit_report(uuid, date, uuid, numeric, numeric, text) to authenticated, service_role;

-- ---------- Live updates (Realtime applies the same row policies) ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['profiles', 'leads', 'lead_activities', 'proposals', 'inspections', 'clients', 'client_services', 'service_jobs', 'service_reports', 'documents', 'employees'] loop
      execute format('alter publication supabase_realtime add table public.%I', t);
    end loop;
  end if;
end $$;

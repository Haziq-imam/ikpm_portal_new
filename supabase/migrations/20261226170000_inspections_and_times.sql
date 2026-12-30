-- Inspections for a lead or a client, named sites, and an optional time on service visits.

alter table public.inspections
  alter column lead_id drop not null,
  add column client_id uuid references public.clients (id) on delete cascade,
  add column site text,
  add constraint inspections_subject check (lead_id is not null or client_id is not null);
create index inspections_client_idx on public.inspections (client_id);

-- Sales aligns a date for a lead. It never attaches anything to a client.
create or replace function private.guard_inspection() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if coalesce((select private.app_role()) <> 'sales', true) then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'needs_inspection' or new.inspector_id is not null or new.findings <> '{}'::jsonb
       or new.notes is not null or new.completed_at is not null or new.client_id is not null then
      raise exception 'Sales can only align an inspection date';
    end if;
  elsif old.status <> 'needs_inspection'
     or (new.status, new.inspector_id, new.findings, new.notes, new.completed_at, new.lead_id, new.client_id)
        is distinct from (old.status, old.inspector_id, old.findings, old.notes, old.completed_at, old.lead_id, old.client_id) then
    raise exception 'Sales can only align an inspection date';
  end if;
  return new;
end $$;

-- An entomologist starting an inspection for someone new adds them as a lead first.
drop policy leads_add on public.leads;
create policy leads_add on public.leads for insert to authenticated with check (
  (select private.app_role()) = 'admin'
  or ((select private.app_role()) = 'entomologist' and owner_id is null)
  or ((select private.app_role()) = 'sales' and (owner_id is null or owner_id = (select auth.uid())))
);

alter table public.service_jobs add column scheduled_time time;
grant insert (scheduled_time), update (scheduled_time) on public.service_jobs to authenticated;

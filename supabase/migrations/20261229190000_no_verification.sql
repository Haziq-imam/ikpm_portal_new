-- No verification step: submitting the report completes the visit, and the client sees its files at once.
create or replace function private.sync_job_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.service_jobs set status = 'completed' where id = new.job_id;
  return null;
end $$;

-- Operation and Admin may correct a report after sending it. Nobody verifies or sends back.
create or replace function private.guard_report() returns trigger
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
  if r in ('operation', 'admin') and old.status <> 'verified' and new.status = 'submitted' then
    new.submitted_by := (select auth.uid());
    new.submitted_at := now();
    new.decided_by := null;
    new.decided_at := null;
    new.send_back_reason := null;
  else
    raise exception 'This report change is not allowed';
  end if;
  return new;
end $$;

drop policy documents_client_read on public.documents;
create policy documents_client_read on public.documents for select to authenticated using (
  client_id = (select private.my_client_id()) and service_report_id is not null
);

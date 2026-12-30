-- One visit to a branch carries every treatment done on it.
alter table public.service_jobs add column if not exists treatments text[] not null default '{}';
grant insert (treatments), update (treatments) on public.service_jobs to authenticated;

-- As the date already was: fixed once a report is in, unless that report was sent back.
create or replace function private.guard_job_date() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.scheduled_date <> old.scheduled_date and exists (select 1 from public.service_reports where job_id = old.id) then
    raise exception 'The date cannot change after the report is submitted';
  end if;
  if new.treatments is distinct from old.treatments
     and exists (select 1 from public.service_reports where job_id = old.id and status <> 'sent_back') then
    raise exception 'The treatments cannot change after the report is submitted';
  end if;
  return new;
end $$;

-- Admin may submit and resubmit visit reports, as Operation does. Verifying stays with the entomologist.
drop policy reports_add on public.service_reports;
create policy reports_add on public.service_reports for insert to authenticated
  with check ((select private.app_role()) in ('operation', 'admin'));

drop policy reports_edit on public.service_reports;
create policy reports_edit on public.service_reports for update to authenticated
  using ((select private.app_role()) in ('operation', 'admin', 'entomologist'))
  with check ((select private.app_role()) in ('operation', 'admin', 'entomologist'));

drop policy costs_add on public.service_report_costs;
create policy costs_add on public.service_report_costs for insert to authenticated
  with check ((select private.app_role()) in ('operation', 'admin') and not private.report_is_verified(report_id));

drop policy costs_edit on public.service_report_costs;
create policy costs_edit on public.service_report_costs for update to authenticated
  using ((select private.app_role()) in ('operation', 'admin') and not private.report_is_verified(report_id))
  with check ((select private.app_role()) in ('operation', 'admin') and not private.report_is_verified(report_id));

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
  if r in ('operation', 'admin') and old.status = 'sent_back' and new.status = 'submitted' then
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

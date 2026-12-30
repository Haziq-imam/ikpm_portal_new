-- Admin may also verify a report or send it back.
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
  elsif r in ('entomologist', 'admin') and old.status = 'submitted' and new.status in ('verified', 'sent_back')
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

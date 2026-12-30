-- Shared lead pool and private "My sales".
-- A lead with no owner is in the shared pool. "Move to my sales" sets the owner; from then on
-- other salespeople cannot see it or anything attached to it. Admin and entomologist see all.

alter table public.leads
  add column owner_id uuid references public.profiles (id) on delete set null,
  add column next_at timestamptz; -- when the next follow-up, meeting or visit is due

create index leads_owner_idx on public.leads (owner_id);

grant insert (owner_id, next_at), update (owner_id, next_at) on public.leads to authenticated;

drop policy leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and stage <> 'converted' and (owner_id is null or owner_id = (select auth.uid())))
);

-- Sales may take a pool lead for themselves, never hand one to somebody else.
drop policy leads_add on public.leads;
create policy leads_add on public.leads for insert to authenticated with check (
  (select private.app_role()) = 'admin'
  or ((select private.app_role()) = 'sales' and (owner_id is null or owner_id = (select auth.uid())))
);

drop policy leads_edit on public.leads;
create policy leads_edit on public.leads for update to authenticated
  using (
    (select private.app_role()) = 'admin'
    or ((select private.app_role()) = 'sales' and stage <> 'converted' and (owner_id is null or owner_id = (select auth.uid())))
  )
  with check (
    (select private.app_role()) = 'admin'
    or ((select private.app_role()) = 'sales' and (owner_id is null or owner_id = (select auth.uid())))
  );

-- Follow-ups, proposals, inspections and lead documents follow the lead (only Sales rules use this).
create or replace function private.lead_is_open(p_lead uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.leads
        where id = p_lead and stage <> 'converted' and (owner_id is null or owner_id = (select auth.uid()))) $$;

create function private.lead_is_mine(p_lead uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.leads where id = p_lead and (owner_id is null or owner_id = (select auth.uid()))) $$;
revoke execute on function private.lead_is_mine(uuid) from public;
grant execute on function private.lead_is_mine(uuid) to authenticated, service_role;

-- A salesperson's "Converted" list is their own.
drop policy conversions_read on public.lead_conversions;
create policy conversions_read on public.lead_conversions for select to authenticated using (
  (select private.app_role()) in ('admin', 'entomologist')
  or ((select private.app_role()) = 'sales' and private.lead_is_mine(lead_id))
);

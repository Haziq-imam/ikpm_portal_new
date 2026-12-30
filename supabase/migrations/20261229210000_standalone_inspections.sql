-- An inspection can stand on its own: a typed client name, with no lead or client behind it.
alter table public.inspections
  add column if not exists client_name text,
  add column if not exists contact_name text,
  add column if not exists contact_phone text;
alter table public.inspections drop constraint if exists inspections_subject;
alter table public.inspections add constraint inspections_subject
  check (lead_id is not null or client_id is not null or btrim(coalesce(client_name, '')) <> '');

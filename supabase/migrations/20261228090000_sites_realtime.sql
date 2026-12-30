-- Live updates for sites, so a branch added by someone else shows without reopening the page.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sites') then
    alter publication supabase_realtime add table public.sites;
  end if;
end $$;

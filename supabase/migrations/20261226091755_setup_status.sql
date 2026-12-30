-- Lets the sign-in page ask, before anyone is signed in, whether the first admin exists.
create function private.is_initialized() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_setup) $$;

create function public.is_initialized() returns boolean
language sql stable security invoker set search_path = ''
as $$ select private.is_initialized() $$;

revoke execute on function private.is_initialized() from public;
revoke execute on function public.is_initialized() from public;
grant usage on schema private to anon;
grant execute on function private.is_initialized() to anon, authenticated;
grant execute on function public.is_initialized() to anon, authenticated;

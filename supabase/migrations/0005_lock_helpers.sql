-- Helper functions should not be callable without signing in
revoke execute on function public.has_role(public.app_role[]), public.my_role() from public, anon;
grant execute on function public.has_role(public.app_role[]), public.my_role() to authenticated;
-- trigger-only function: nobody needs to call it over the API
revoke execute on function public.sync_alt_codes() from public, anon, authenticated;

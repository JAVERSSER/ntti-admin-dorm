-- =============================================================================
-- Keep-alive ping for the GitHub Actions workflow
-- (.github/workflows/supabase-keepalive.yml).
--
-- The free Supabase project pauses after 7 days without database activity.
-- The workflow calls  POST /rest/v1/rpc/keepalive  once a day with the
-- PUBLISHABLE key (role anon). It must not use the service_role key.
--
-- anon has no rights on any table (see 20261125100000_schema.sql: "revoke all
-- on all tables ... from anon"), so the workflow cannot read
-- payment_submissions directly, and that is intended. This function runs a
-- real query on payment_submissions as its owner and returns only `true`: no
-- rows, no counts, nothing about residents or payments. RLS and the table
-- grants stay as they are.
--
-- Safe to run more than once.
-- =============================================================================

create or replace function public.keepalive()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform 1 from public.payment_submissions limit 1;
  return true;
end;
$$;

revoke all on function public.keepalive() from public, anon, authenticated;
grant execute on function public.keepalive() to anon;

-- Tell the API about the new function right away.
notify pgrst, 'reload schema';

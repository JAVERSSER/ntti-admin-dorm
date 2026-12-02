-- =============================================================================
-- Let old audit_logs rows be deleted, on purpose and only through one function.
--
-- audit_logs stays append-only for everyone: the app cannot delete or change a
-- row (no grant, no RLS policy, and the audit_logs_no_update trigger). The new
-- function purge_audit_logs() turns the trigger off for its own delete only, by
-- setting a flag that lasts until the end of its transaction.
--
-- It does not delete anything by itself. To clean up, in the SQL Editor:
--
--   select public.purge_audit_logs();                    -- older than 1 year
--   select public.purge_audit_logs(interval '6 months'); -- older than 6 months
--
-- Then, as a SEPARATE run with nothing else in the editor (VACUUM cannot run in
-- the same run as other statements):
--
--   vacuum public.audit_logs;                            -- reuse the freed space
--
-- It returns how many rows it deleted. It refuses to keep less than 90 days.
-- Rows that record a DELETED payment are kept, because they are the only copy
-- left of that money record; pass true as the second argument to delete those too.
--
-- Only the SQL Editor (postgres / service_role) can run it, not the apps.
-- Run this after 20261202500000_expense_custom_categories.sql. Safe to run more than once.
-- =============================================================================

create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  -- purge_audit_logs() sets this flag for its own transaction only.
  if tg_op = 'DELETE' and current_setting('dormpay.audit_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'audit_logs is append-only';
end;
$$;

create or replace function public.purge_audit_logs(
  p_older_than               interval default interval '1 year',
  p_include_deleted_payments boolean  default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  if p_older_than is null or p_older_than < interval '90 days' then
    raise exception 'Keep at least 90 days of audit logs (asked to keep %)', p_older_than;
  end if;

  perform set_config('dormpay.audit_purge', 'on', true);

  delete from public.audit_logs
  where created_at < now() - p_older_than
    and (p_include_deleted_payments
         or not (entity_type = 'payment_submissions' and action = 'delete'));
  get diagnostics v_deleted = row_count;

  perform set_config('dormpay.audit_purge', 'off', true);
  return v_deleted;
end;
$$;

revoke all on function public.purge_audit_logs(interval, boolean) from public, anon, authenticated;
grant execute on function public.purge_audit_logs(interval, boolean) to service_role;

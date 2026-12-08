-- GlowCare Phase 2 — revoke default grants on staff-only tables (security hardening)
--
-- Requirements v1.1 §7.5: the 18 tables below are service-role only. RLS is
-- already enabled on all of them and they have no customer/anon policies, but
-- Supabase's default ACLs grant SELECT to anon/authenticated, so PostgREST
-- returned HTTP 200 with an empty body instead of 403 permission-denied.
-- Revoking the privileges makes the denial explicit at the privilege layer and
-- shrinks the grant surface. RLS policies and RLS itself are NOT changed.
--
-- Idempotent: revoking a privilege that is not held is a no-op.

revoke all on
  public.staff_profiles,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.user_roles,
  public.audit_logs,
  public.warehouses,
  public.inventory_levels,
  public.inventory_movements,
  public.idempotency_keys,
  public.shipping_zones,
  public.shipping_methods,
  public.carriers,
  public.return_reasons,
  public.ai_usage,
  public.ai_prompt_versions,
  public.outbox_events,
  public.rate_limits
from anon, authenticated;

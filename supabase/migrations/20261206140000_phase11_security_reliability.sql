-- Phase 11: security and reliability hardening.

-- 1. Warehouse-scoped stock reservation/release.
-- Remove the Phase 10 two-argument release first: with the new defaulted
-- three-argument signature it would otherwise stay resolvable and could be
-- called without a warehouse scope.
drop function if exists public.release_stock(uuid, int);

create or replace function public.reserve_stock(
  p_variant_id uuid,
  p_qty int,
  p_warehouse_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse_id uuid;
  updated_count int;
begin
  if p_qty is null or p_qty <= 0 then
    return false;
  end if;

  if p_warehouse_id is not null then
    v_warehouse_id := p_warehouse_id;
  else
    select id into v_warehouse_id
      from public.warehouses
     where is_default = true and is_active = true
     limit 1;
  end if;

  if v_warehouse_id is null then
    return false;
  end if;

  update public.inventory_levels
     set reserved = reserved + p_qty,
         updated_at = now(),
         version = version + 1
   where variant_id = p_variant_id
     and warehouse_id = v_warehouse_id
     and (on_hand - reserved) >= p_qty;

  get diagnostics updated_count = row_count;
  return updated_count = 1;
end;
$$;

create or replace function public.release_stock(
  p_variant_id uuid,
  p_qty int,
  p_warehouse_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse_id uuid;
  updated_count int;
begin
  if p_qty is null or p_qty <= 0 then
    return false;
  end if;

  if p_warehouse_id is not null then
    v_warehouse_id := p_warehouse_id;
  else
    select id into v_warehouse_id
      from public.warehouses
     where is_default = true and is_active = true
     limit 1;
  end if;

  if v_warehouse_id is null then
    return false;
  end if;

  update public.inventory_levels
     set reserved = greatest(0, reserved - p_qty),
         updated_at = now(),
         version = version + 1
   where variant_id = p_variant_id
     and warehouse_id = v_warehouse_id;

  get diagnostics updated_count = row_count;
  return updated_count > 0;
end;
$$;

-- 2. Outbox claiming/retry support.
alter table public.outbox_events
  add column if not exists locked_at timestamptz,
  add column if not exists locked_by text,
  add column if not exists last_error text,
  add column if not exists max_attempts int not null default 5;

-- allow 'processing' status
alter table public.outbox_events drop constraint if exists outbox_events_status_check;
alter table public.outbox_events
  add constraint outbox_events_status_check
  check (status in ('pending', 'processing', 'dispatched', 'failed'));

create index if not exists outbox_claim_idx
  on public.outbox_events (status, available_at, locked_at);

create or replace function public.claim_outbox_events(
  p_batch_size int default 50,
  p_lock_seconds int default 300
)
returns setof public.outbox_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_size int := greatest(1, least(coalesce(p_batch_size, 50), 500));
  v_lock_seconds int := greatest(30, least(coalesce(p_lock_seconds, 300), 3600));
  v_lock_token text := gen_random_uuid()::text;
begin
  -- One statement claims rows atomically. FOR UPDATE SKIP LOCKED lets
  -- concurrent workers skip rows another worker currently holds. Expired
  -- processing claims are eligible again; live claims are not.
  return query
  with candidates as (
    select e.id
      from public.outbox_events e
     where e.available_at <= now()
       and (
         e.status = 'pending'
         or (
           e.status = 'processing'
           and (e.locked_at is null or e.locked_at < now() - make_interval(secs => v_lock_seconds))
         )
       )
     order by e.available_at, e.created_at
     for update skip locked
     limit v_batch_size
  )
  update public.outbox_events e
     set status = 'processing',
         locked_at = now(),
         locked_by = v_lock_token,
         attempts = e.attempts + 1,
         last_error = null
    from candidates c
   where e.id = c.id
   returning e.*;
end;
$$;

-- Service-role only: Supabase default ACLs otherwise expose these RPCs to
-- anon/authenticated through PostgREST.
revoke all on function public.reserve_stock(uuid, int, uuid) from public, anon, authenticated;
revoke all on function public.release_stock(uuid, int, uuid) from public, anon, authenticated;
revoke all on function public.claim_outbox_events(int, int) from public, anon, authenticated;
-- Defined in Phase 10; repeated here so databases that already applied the
-- earlier Phase 10 file are hardened too.
revoke all on function public.bump_rate_limit(text, timestamptz) from public, anon, authenticated;

grant execute on function public.reserve_stock(uuid, int, uuid) to service_role;
grant execute on function public.release_stock(uuid, int, uuid) to service_role;
grant execute on function public.claim_outbox_events(int, int) to service_role;
grant execute on function public.bump_rate_limit(text, timestamptz) to service_role;
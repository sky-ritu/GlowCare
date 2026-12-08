-- Phase 10: atomic helpers for concurrency-safe stock reservation and rate limits.
--
-- The stock helpers are warehouse-scoped here as well as in Phase 11. Keeping
-- this version scoped means a database that stops after Phase 10 cannot expose
-- an unscoped stock mutation. Phase 11 replaces these definitions again and
-- removes the obsolete two-argument release_stock(uuid, int) if it exists.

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

create or replace function public.bump_rate_limit(
  p_bucket text,
  p_window_start timestamptz
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count int;
begin
  insert into public.rate_limits (bucket, window_start, count)
  values (p_bucket, p_window_start, 1)
  on conflict (bucket, window_start)
  do update set count = public.rate_limits.count + 1
  returning count into new_count;

  return new_count;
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
  return updated_count = 1;
end;
$$;

-- These are service-role RPCs. Supabase grants EXECUTE to anon/authenticated by
-- default, so revoke both the PUBLIC grant and any explicit client grants.
revoke all on function public.reserve_stock(uuid, int, uuid) from public, anon, authenticated;
revoke all on function public.release_stock(uuid, int, uuid) from public, anon, authenticated;
revoke all on function public.bump_rate_limit(text, timestamptz) from public, anon, authenticated;

grant execute on function public.reserve_stock(uuid, int, uuid) to service_role;
grant execute on function public.release_stock(uuid, int, uuid) to service_role;
grant execute on function public.bump_rate_limit(text, timestamptz) to service_role;

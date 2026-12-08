-- GlowCare Phase 2 — post-migration verification (read-only).
--
-- Run the sections one at a time in Supabase Dashboard -> SQL Editor.
-- Sections 2 and 3 are independent; section 5 needs the history step first.

-- ---------------------------------------------------------------------------
-- 1. Seed data: every row must say PASS (expected counts from the seed file)
-- ---------------------------------------------------------------------------
with expected (table_name, expected_rows) as (
  values
    ('roles', 7), ('permissions', 14), ('role_permissions', 33),
    ('settings', 8),
    ('categories', 8), ('brands', 1), ('skin_types', 5), ('skin_concerns', 6),
    ('ingredients', 20), ('products', 12), ('product_variants', 12),
    ('product_ingredients', 36), ('product_skin_types', 37), ('product_concerns', 22),
    ('warehouses', 1), ('inventory_levels', 12), ('inventory_movements', 12)
)
select
  e.table_name,
  e.expected_rows,
  a.actual_rows,
  case when a.actual_rows = e.expected_rows then 'PASS' else 'FAIL' end as result
from expected e
cross join lateral (
  select coalesce(
    (xpath('/row/c/text()',
       query_to_xml(format('select count(*) as c from public.%I', e.table_name), false, true, '')
    ))[1]::text::int,
    -1
  ) as actual_rows
) a
order by e.table_name;

-- ---------------------------------------------------------------------------
-- 2. Structure: table count, RLS coverage, policies, auth wiring
--    All three columns should read 65 / 65 / 53 / 1 / 3 / 3.
-- ---------------------------------------------------------------------------
select 'public tables' as check, 65 as expected, count(*) as actual
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
union all
select 'tables with RLS enabled', 65, count(*)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
union all
select 'RLS policies defined', 53, count(*)
from pg_policies
where schemaname = 'public'
union all
select 'handle_new_user trigger on auth.users', 1, count(*)
from pg_trigger
where tgname = 'on_auth_user_created'
union all
select 'auth helper functions', 3, count(*)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('handle_new_user', 'is_staff', 'has_permission')
union all
select 'public settings rows', 3, count(*)
from public.settings
where is_public;

-- ---------------------------------------------------------------------------
-- 3a. RLS smoke test as the anonymous role, rolled back afterwards.
--     Expected visible_rows 12 / 12 / 8 / 3.
-- ---------------------------------------------------------------------------
begin;
set local role anon;
select 'products' as relation, count(*) as visible_rows from public.products
union all select 'product_variants', count(*) from public.product_variants
union all select 'categories', count(*) from public.categories
union all select 'settings (public only)', count(*) from public.settings;
rollback;

-- ---------------------------------------------------------------------------
-- 3b. Grant matrix for the browser roles. anon_can_read must be false in every
--     row. customer_can_read true means a signed-in customer holds the table
--     grant; RLS policies still narrow those rows to the customer's own records.
--     Staff-only tables must read false for both.
-- ---------------------------------------------------------------------------
select rel as relation,
       has_table_privilege('anon', format('public.%I', rel), 'select') as anon_can_read,
       has_table_privilege('authenticated', format('public.%I', rel), 'select') as customer_can_read
from unnest(array[
  'orders', 'order_items', 'payment_records', 'refund_records',
  'profiles', 'addresses', 'staff_profiles', 'user_roles',
  'role_permissions', 'audit_logs', 'inventory_levels', 'ai_prompt_versions'
]) as rel;

-- ---------------------------------------------------------------------------
-- 4. Confirm the catalogue the storefront will read
-- ---------------------------------------------------------------------------
select p.name, v.sku, v.price_minor, il.on_hand
from public.products p
join public.product_variants v on v.product_id = p.id
left join public.inventory_levels il on il.variant_id = v.id
order by p.name;

-- ---------------------------------------------------------------------------
-- 5. Migration history (run after 04_record_migration_history.sql)
--    Expected: exactly the three Phase 2 versions.
-- ---------------------------------------------------------------------------
select version, name
from supabase_migrations.schema_migrations
order by version;

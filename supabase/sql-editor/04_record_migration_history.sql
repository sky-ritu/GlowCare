-- GlowCare — record the Phase 2, Phase 10, Phase 11 and Phase 12 migrations in
-- Supabase's history table (supabase_migrations.schema_migrations).
--
-- Run this in Supabase Dashboard -> SQL Editor ONLY AFTER all seven migration
-- files have been applied successfully, in this order:
--   20261206120000_phase2_schema.sql
--   20261206120100_phase2_rls.sql
--   20261206120200_phase2_seed.sql
--   20261206120300_phase2_revoke_staff_grants.sql
--   20261206130000_phase10_hardening.sql
--   20261206140000_phase11_security_reliability.sql
--   20261207120000_phase12_atomic_historical_approval.sql
--
-- Why: `supabase db push` compares supabase/migrations/*.sql against
-- supabase_migrations.schema_migrations. SQL Editor runs are not recorded
-- automatically, so without these rows a later CLI push would try to re-apply
-- every file.
--
-- Safety properties of this script:
--   * It only touches supabase_migrations.schema_migrations. No application
--     table, row, function or grant is read for writing or changed.
--   * The row shape matches what the CLI itself creates (version text primary
--     key, statements text[], name text); missing columns are added and an
--     existing CLI-created table is reused as-is.
--   * A preflight check refuses to record anything unless the Phase 10, Phase 11
--     and Phase 12 objects actually exist, so a migration cannot be marked as
--     applied before it is.
--   * Inserts use `on conflict (version) do nothing`, so existing history rows
--     (Phase 2 or anything else) are never duplicated and never rewritten.
--     A follow-up statement fills in a NULL name only; it cannot overwrite a
--     name that is already recorded.
--   * Everything runs in one transaction: either all seven rows are recorded or
--     nothing changes, which keeps re-runs safe.

begin;

create schema if not exists supabase_migrations;

create table if not exists supabase_migrations.schema_migrations (
  version text not null primary key
);

alter table supabase_migrations.schema_migrations
  add column if not exists statements text[],
  add column if not exists name text;

-- ---------------------------------------------------------------------------
-- Preflight: verify the Phase 10/Phase 11/Phase 12 work is really in place
-- before any version number is recorded. Raises (and rolls the transaction
-- back) when a required function is missing or the obsolete unscoped helper
-- still exists.
-- ---------------------------------------------------------------------------
do $$
declare
  missing text[] := array[]::text[];
begin
  if to_regprocedure('public.reserve_stock(uuid,integer,uuid)') is null then
    missing := missing || 'public.reserve_stock(uuid, integer, uuid)'::text;
  end if;

  if to_regprocedure('public.release_stock(uuid,integer,uuid)') is null then
    missing := missing || 'public.release_stock(uuid, integer, uuid)'::text;
  end if;

  if to_regprocedure('public.bump_rate_limit(text,timestamptz)') is null then
    missing := missing || 'public.bump_rate_limit(text, timestamptz)'::text;
  end if;

  if to_regprocedure('public.claim_outbox_events(integer,integer)') is null then
    missing := missing || 'public.claim_outbox_events(integer, integer)'::text;
  end if;

  if to_regprocedure('public.approve_historical_outbox_events(uuid,uuid[],text,text,timestamptz)') is null then
    missing := missing || 'public.approve_historical_outbox_events(uuid, uuid[], text, text, timestamptz)'::text;
  end if;

  if array_length(missing, 1) is not null then
    raise exception
      'Refusing to record migration history (Phase 10/11/12). Missing: %. Apply the migrations first.',
      array_to_string(missing, ', ');
  end if;

  -- Phase 11 must have removed the unscoped two-argument helper; if it is still
  -- resolvable, Phase 11 did not fully apply and must not be marked done.
  if to_regprocedure('public.release_stock(uuid,integer)') is not null then
    raise exception
      'Refusing to record Phase 11 history. The obsolete public.release_stock(uuid, int) still exists; re-apply 20261206140000_phase11_security_reliability.sql.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Record the versions. Existing rows (Phase 2 or otherwise) are left untouched.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values
  ('20261206120000', 'phase2_schema'),
  ('20261206120100', 'phase2_rls'),
  ('20261206120200', 'phase2_seed'),
  ('20261206120300', 'phase2_revoke_staff_grants'),
  ('20261206130000', 'phase10_hardening'),
  ('20261206140000', 'phase11_security_reliability'),
  ('20261207120000', 'phase12_atomic_historical_approval')
on conflict (version) do nothing;

-- Fill in a missing name for the versions above (for example a row created by a
-- tool that recorded only the version). Never replaces an existing name.
update supabase_migrations.schema_migrations as m
set name = v.name
from (
  values
    ('20261206120000', 'phase2_schema'),
    ('20261206120100', 'phase2_rls'),
    ('20261206120200', 'phase2_seed'),
    ('20261206120300', 'phase2_revoke_staff_grants'),
    ('20261206130000', 'phase10_hardening'),
    ('20261206140000', 'phase11_security_reliability'),
    ('20261207120000', 'phase12_atomic_historical_approval')
) as v(version, name)
where m.version = v.version
  and m.name is null;

commit;

-- ---------------------------------------------------------------------------
-- Result: expect exactly seven rows, 20261206120000 through 20261207120000.
-- ---------------------------------------------------------------------------
select version, name
from supabase_migrations.schema_migrations
order by version;

# GlowCare database (Phase 2)

Everything here implements Requirements v1.1 §7. Migrations are forward-only and
applied by the Supabase CLI — never at app boot.

## Layout

```
supabase/
  migrations/
    20261206120000_phase2_schema.sql   # 65 tables, indexes, triggers, auth helpers
    20261206120100_phase2_rls.sql      # RLS on every table + privileges
    20261206120200_phase2_seed.sql     # roles, permissions, settings, catalogue v1
```

## Apply to a Supabase project

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

`db push` runs the three migrations in order. The seed migration is idempotent:
re-running it never duplicates rows and never overwrites later admin edits.

## Environment

Copy `.env.example` to `.env.local` and fill in the project URL, anon key and
service-role key. The service-role key is server-only; it must never be used in
client components or exposed as `NEXT_PUBLIC_*`.

## Dev accounts (never production)

```bash
DEV_SEED_ALLOW=true node scripts/seed-dev-accounts.mjs
```

| Account | Role | Purpose |
|---|---|---|
| `customer@glowcare.test` | none | Customer isolation tests |
| `admin@glowcare.test` | `super_admin` | Admin gateway |
| `catalog@glowcare.test` | `catalog_manager` | Catalogue work (Phase 7) |
| `support@glowcare.test` | `support_agent` | Support work (Phase 8) |

Shared password: `GlowcareDemo!2026`. Accounts are created through the Auth admin
API with `email_confirm: true`, so they cannot be used against production unless
someone deliberately runs the script there — which it refuses by design.

## Seed contents (v1)

- 8 categories (Exfoliator defined but empty until a product exists)
- 1 brand (GlowCare), 20 ingredients, 5 skin types, 6 canonical concerns
- 12 prototype products with one default variant each, BDT prices in poisha
- 1 warehouse and opening stock per variant (42, 27, 18, … from the prototype)
- 7 roles (3 enabled), 14 permissions, role mappings
- Settings with commercial values deliberately unset: `vat.enabled=false`,
  `vat.rate=null`, `shipping.free_shipping_threshold_minor=null`,
  `returns.window_days=null`

**Concerns note:** §14 asks for 8 concerns, but the prototype's eight filter pills
collapse onto six canonical values (e.g. "Dark spots" and "Hyperpigmentation" are
both "Uneven tone"). Six were seeded so no filter can lead to an impossible
result. Adding the other two values is a data decision for the client.

## RLS model

- RLS is enabled on all 65 tables.
- Anonymous: active, non-deleted catalogue + published content + approved reviews.
- Customers: their own profile, addresses, wishlist, routines, orders, returns,
  tickets, notifications and AI conversations, via `auth.uid()`.
- Staff tables (`roles`, `audit_logs`, inventory, payments…) have **no** policies:
  they are reachable only through the service-role client after a
  `has_permission()` check in a Server Action.
- Guest carts are written server-side with the service role, keyed by an httpOnly
  token, because a guest has no JWT claim for RLS to scope on.

## Verified locally

The migrations, seed idempotency and cross-account isolation were executed against
a real PostgreSQL 16 engine (PGlite, with `citext`, `pg_trgm`, `pgcrypto`) — see
the Phase 2 verification report. A hosted Supabase project has not been provisioned
yet; `db push` therefore remains to be run once credentials exist.

## Hosted project setup (checklist)

1. **Create the project** — Supabase Dashboard → New project. Region: benchmark
   `ap-southeast-1` (Singapore) against `ap-south-1` (Mumbai) from Dhaka before
   committing; the project cannot be moved later. Save the database password.
2. **Copy the keys** — Project Settings → API: project URL, anon/publishable key,
   service_role/secret key. Put them in `.env.local` (never commit):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable
   key), `SUPABASE_SECRET_KEY` (secret key; `SUPABASE_SERVICE_ROLE_KEY` still
   works for legacy keys), `NEXT_PUBLIC_SITE_URL`.
3. **Apply migrations** — either paste the three files in `supabase/migrations/`
   into the SQL Editor in filename order (schema → rls → seed), or run
   `npx supabase@latest link --project-ref <ref>` then `npx supabase@latest db push`.
   `db push` does not need Docker; only `supabase start` does.
4. **Auth settings** — Authentication → URL Configuration: Site URL
   `http://127.0.0.1:3000`, redirect URLs `http://127.0.0.1:3000/auth/confirm`
   and `http://127.0.0.1:3000/auth/callback`. Providers → Email: keep
   "Confirm email" on and set minimum password length to 12.
5. **Seed dev accounts** — `DEV_SEED_ALLOW=true npm run seed:dev`.
6. **Verify** — `DEV_SEED_ALLOW=true node scripts/verify-hosted-rls.mjs` signs in
   two temporary accounts, proves cross-account isolation through PostgREST and
   removes them afterwards.


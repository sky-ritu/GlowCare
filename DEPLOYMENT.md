# GlowCare — Deployment Readiness (Phase 10)

## Environment variables
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY` (server only)
- `NEXT_PUBLIC_SITE_URL`
- `CRON_SECRET`
- `EMAIL_PROVIDER` (`log` by default; `resend` to deliver real email)
- `RESEND_API_KEY` (server only)
- `EMAIL_FROM` (verified sender, required for Resend)
- `EMAIL_REPLY_TO`, `EMAIL_SUPPORT`, `EMAIL_DEV_ALLOWLIST` (optional)
- `EMAIL_HOLD_MISSING_RECIPIENT` (optional; **on** unless set to `false`)
- Payment simulation mode is stored in the database `settings` table under key `payments.simulated_mode` (auto_paid/manual/random), not an environment variable. Set it via admin settings or SQL.
- `DEV_SEED_ALLOW` (must be `false` in production)

## Database
1. Apply all migrations in `supabase/migrations` in order, including `20261206130000_phase10_hardening.sql`, `20261206140000_phase11_security_reliability.sql` and `20261207120000_phase12_atomic_historical_approval.sql`. The Phase 12 file adds `approve_historical_outbox_events`; without it the historical approval form fails closed with "Could not record the approval. Nothing was approved."
2. Record migration history: run `supabase/sql-editor/04_record_migration_history.sql` (update it to include Phase 10 and Phase 11 migration names) or use Supabase CLI `supabase db push`.
3. Verify RLS policies are enabled on every `public` table.
2. Verify RLS policies are enabled on every `public` table.
3. Seed only in non-production: `DEV_SEED_ALLOW=true NODE_ENV=development npm run seed:dev`.
4. Create the `product-images` storage bucket (or let the signed-upload route create it).

## Build and test
- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run build`

## Health and observability
- `GET /api/health` should return `{ status: "ok" }`.
- Cron endpoints require `x-cron-secret: $CRON_SECRET`.
- Outbox dispatch: `POST /api/cron/dispatch-outbox`.

## Storage bucket policies
- Bucket `product-images` is created by the signed-upload route (public read for product images).
- Uploads are limited to 5 MB and JPEG/PNG/WebP/GIF; extension must match content type.
- Staff require `catalogue.write` permission; product must exist and not be deleted.
- Signed upload URLs are short-lived; paths are scoped to `${productId}/${uuid}-${safeName}`.

## MFA recovery
- Staff enroll TOTP at `/account/security` (mandatory for admin access).
- Lost device recovery: sign in with password, then use "Recover MFA" (password re-verification removes enrolled factors and signs out).
- Admins can reset a staff member's MFA via service-role tooling if needed.

## Security
- Service-role key must never appear in `NEXT_PUBLIC_*` or client bundles.
- Staff MFA enrollment is available at `/account/security`; sign-in challenges enrolled users.
- AI rate limiting is active (20/min and daily caps).
- Stock reservation uses atomic `reserve_stock` RPC.

## Backup and recovery
- Enable Supabase daily backups and PITR on Pro.
- Monthly restore drill into a scratch project.
- Migrations and seed are reproducible from the repository.

## Outstanding QA requirements
- RLS verification suite across all tables.
- E2E: checkout, admin MFA AAL1/AAL2, outbox retry, warehouse stock.
- Accessibility and performance audits.
- Backup/restore drill.

## Launch checklist
- [ ] Hosting provider selected (Vercel or Node/VPS)
- [ ] Custom domain + TLS configured
- [ ] Supabase region benchmarked from Dhaka
- [ ] All migrations applied to production
- [ ] Environment variables set in hosting platform
- [ ] Production build succeeds
- [ ] Smoke test: browse, cart, checkout (COD), order tracking, admin login
- [ ] MFA enrolled for all staff
- [ ] Backup and restore drill completed
## Staging environment setup (separate Supabase project)

### Dashboard actions (Supabase)
1. Create a new Supabase project named `glowcare-staging` in a non-production region.
2. Wait for provisioning to complete.
3. Project Settings -> API: copy Project URL, anon/publishable key, and service (secret) key.
4. Authentication -> URL Configuration: set Site URL to your staging app origin and add redirect URLs:
   - `http://127.0.0.1:3000/auth/callback`
   - `http://127.0.0.1:3000/auth/confirm`
   - staging app callback/confirm URLs.
5. Authentication -> Providers: enable Email (and OAuth if testing).
6. Storage -> create bucket `product-images` (public read) if not auto-created by the app.
7. SQL Editor: apply migrations in order (see below), or use CLI `supabase db push`.

### Terminal commands (project)
```bash
# 1. Create staging env file (do not commit)
cp .env.example .env.staging
# fill values from Supabase Dashboard -> Project Settings -> API
# CRON_SECRET: openssl rand -hex 32
# DEV_SEED_ALLOW=true (staging only)
# NODE_ENV must not be production when seeding

# 2. Apply migrations with Supabase CLI (preferred)
supabase link --project-ref <staging-project-ref>
supabase db push

# 3. Seed staging-only test accounts
DEV_SEED_ALLOW=true NODE_ENV=development npm run seed:dev

# 4. Run automated checks
npm run typecheck
npm run lint
npm run test
npm run build

# 5. Start staging app
npm run dev
```

### Migration order
1. `20261206120000_phase2_schema.sql`
2. `20261206120100_phase2_rls.sql`
3. `20261206120200_phase2_seed.sql`
4. `20261206120300_phase2_revoke_staff_grants.sql`
5. `20261206130000_phase10_hardening.sql`
6. `20261206140000_phase11_security_reliability.sql`

### Verify database (SQL Editor)
```sql
select version, name from supabase_migrations.schema_migrations order by version;
select count(*) from information_schema.tables where table_schema = 'public';
select count(*) from pg_tables where schemaname = 'public' and rowsecurity = true;
select count(*) from pg_trigger where not tgisinternal;
select routine_name from information_schema.routines where routine_schema = 'public' and routine_type = 'FUNCTION';
```

### Staging test accounts (seed script)
- `customer@glowcare.test` — customer
- `admin@glowcare.test` — super_admin
- `catalog@glowcare.test` — catalog_manager
- `support@glowcare.test` — support_agent
- Shared dev password is documented in `scripts/seed-dev-accounts.mjs` and `supabase/README.md` (staging only).

### CRON_SECRET and outbox schedule
- Generate `CRON_SECRET` with `openssl rand -hex 32`.
- Store it in staging env and in your scheduler.
- Call `POST /api/cron/dispatch-outbox` with header `x-cron-secret: $CRON_SECRET`.
- Suggested schedule: every 1-5 minutes in staging.
- The route claims a batch of 50 with a 300 second lease, sends one email per event and returns `{ claimed, sent, skipped, failed, retried, held }`.

### Transactional email (Resend)
How it works:
1. Checkout and admin actions write `outbox_events` rows (order, payment, shipment, delivery, cancellation, return and refund events).
2. `POST /api/cron/dispatch-outbox` claims pending events, resolves the customer address from `orders.email` (falling back to the account email), renders the branded HTML + plain-text template, sends it, and records the attempt in `notifications` (`channel = 'email'`, payload carries `outbox_event_id`).
3. Transient provider errors (429/5xx/timeouts) go back to `pending` with exponential backoff up to `max_attempts`; permanent errors (bad request, unrecognised event) become `failed` with `last_error`.
4. An event whose order has no usable address (no `orders.email` and no account email) is **held**, not failed: it is written back as `failed` with `last_error` starting `[held]`, `attempts` restored to its pre-claim value, and no provider call. `failed` rows are never claimed again, so it can only leave that state through the admin requeue action below. Disable with `EMAIL_HOLD_MISSING_RECIPIENT=false`.
5. Duplicate protection: only `processing` rows owned by the claiming worker are completed, an existing `sent` notification for the same `outbox_event_id` skips the send, and every Resend request carries `Idempotency-Key: glowcare-outbox-<event id>`.
6. Historical protection: every event row written by this build carries `payload._dispatch_origin = "live"`. A claimed row without that marker is **held** before any address is resolved (see below), so turning on a provider cannot email the orders that were queued while delivery only logged.

Set up Resend:
1. Create a Resend account and verify the sending domain (SPF/DKIM records at your DNS host).
2. Create an API key with send permission.
3. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` (a verified address on that domain, e.g. `GlowCare <orders@yourdomain.com>`), optionally `EMAIL_REPLY_TO` and `EMAIL_SUPPORT`.
4. Keep `EMAIL_FROM` on the verified domain — Resend rejects a mismatch and the outbox records the rejection.
5. Set `EMAIL_DEV_ALLOWLIST` in staging (e.g. `you@yourteam.com,@glowcare.test`). Outside production a real provider refuses any other recipient, so staging can never email a customer.

Behaviour to expect:
- `EMAIL_PROVIDER` unset or `log`: delivery attempts are logged with a masked recipient and no mail leaves the machine. This is the local default.
- `EMAIL_PROVIDER=resend` without `RESEND_API_KEY`/`EMAIL_FROM`: the cron route returns 503 **before claiming anything**, so no event is consumed or marked failed.
- `NODE_ENV=production` with `EMAIL_PROVIDER=log`: also 503, so production cannot silently mark customer emails as delivered.
- Unknown event types are not emailed; they are marked dispatched with a log line naming the reason.
- Do not run the dispatcher against a database whose pending queue should stay untouched. Read-only inspection: `select status, count(*) from public.outbox_events group by status;`

Verify without sending:
- `npm test` covers recipient resolution, template rendering, provider failure classification and dispatch decisions.
- Locally, place an order with `EMAIL_PROVIDER=log` and check the `[mail:log]` line and the `notifications` row.
- Staging, with Resend and an allowlist: trigger one dispatch, confirm the `notifications` row has `status = 'sent'` and a `provider_id`, and confirm the provider dashboard shows exactly one message.

### Historical events already in the queue
`outbox_events` contains rows written before real delivery existed. Having an email address does not make them eligible: the dispatcher only sends a row that either carries the live marker (written by `placeOrder` or an admin order action) or has a recorded admin approval for **that** event. The gate is evaluated before recipient resolution, is not controlled by `EMAIL_HOLD_MISSING_RECIPIENT`, and has no bulk switch.

What the first dispatch run does to a historical row: no provider call and no `notifications` row; the row is written back as `failed` with `attempts` restored and `last_error` starting `[held] This event was queued before real email delivery was enabled…`. That is the protection working, not a delivery failure. Nothing in the code, a migration or a script releases existing rows automatically.

Approving one event:
1. Admin → Orders → open the order. **Historical events** lists the order's undelivered, unapproved historical events and is hidden when there are none.
2. Tick only the individual events you can justify. There is no select-all and no cross-order approval.
3. Record why the dispatch is approved (at least 5 characters) and tick the confirmation that you verified the events belong to this order and the customer expects them.
4. Submit. The write is the single `approve_historical_outbox_events` RPC: it re-checks order scope, `pending`/`failed`, an unclaimed row, no live marker, no `sent` email delivery and no existing `_dispatch_approval`, in the same `UPDATE` that writes. Only `payload` on the ids it returns changes — an approval record `{ by, at, reason }` under `_dispatch_approval`; status, attempts, leases and `last_error` are untouched, and nothing is sent. Because check and write are one statement, two admins approving the same event produce exactly one success; the other matches no row and is reported as changed. The change is audit-logged as `order.notifications.approve_historical` with only the ids the RPC actually approved, and requires `orders.write` plus an AAL2 MFA session.
5. A `pending` event can then go out on the next cron run. An event already parked as `failed` also needs requeueing with the retry form, which still requires a valid customer-supplied `orders.email`.

Read-only inspection (no writes):
```sql
select id, event_type, status, created_at,
       payload->>'_dispatch_origin'   as origin,
       payload->>'_dispatch_approval' as approval
  from public.outbox_events
 order by created_at;
```
An approval is permanent: once an event's payload holds `_dispatch_approval`, the approve action refuses that event (and the whole selection it belongs to) and nothing is written, so the original approver, timestamp and reason cannot be replaced. The database enforces the same rule inside the RPC, so the immutability holds even when two admins submit at the same instant or a write bypasses the form. A record the dispatcher cannot validate stays exactly as found — the event keeps being held and is reported instead of being overwritten into an approved state. To change an approval, treat it as a security incident: inspect the row, do not hand-edit `payload`.

Do not bulk-update `payload`, do not add `_dispatch_origin` by hand, and do not approve an event you cannot tie to a real order. A valid order email is not evidence that a months-old event should be mailed.

### Existing orders with a missing email
Checkout now always stores a customer address: guest orders require the field, signed-in orders prefill it from the account, and an account without an email must supply one. The browser and `placeOrder` run the same rules from `lib/email.ts`.

Orders created before that rule can still have `orders.email = NULL`. Their queued events are held with `missing_recipient`; nothing is guessed or backfilled, and no dispatcher run can send them.

Correcting one:
1. Admin → Orders → filter **Missing order email** → open the order.
2. In **Order email & notification retries**, enter the address the customer gave you, record how they supplied it, and tick the confirmation box. Only `orders.email` (and `version`) changes; items, totals, address and history are untouched, and no outbox row is written — saving an address never queues or sends mail. The write is guarded by the row's `version`, so a concurrent edit (or any other order update) makes it fail with "This order changed since you loaded it" instead of overwriting a newer address.
3. The change is written to `audit_logs` as `order.contact_email.add` (first address) or `order.contact_email.update`, including the previous value, the new `version` and the recorded reason. If that insert fails the form reports it instead of claiming success; the audit row contains no credentials.
4. Review the failed events listed for the order (held ones show `[held] No customer email…`), select the ones to retry, record why the retry is safe, confirm again, and requeue. They return to `pending` with a fresh attempt budget (`attempts = 0`, lease cleared) and are sent by the next `dispatch-outbox` run — never by the form itself.
5. Events already recorded as `sent` in `notifications` are filtered out before the form is built and rejected again server-side, so a `failed` row with a successful delivery cannot be requeued.
6. The requeue is a single conditional `update … where status = 'failed'`, and the audit row lists only the ids that update actually matched. Two admins acting at once cannot requeue or double-log the same event; the second sees "Those events changed first".

Do not add an address that the customer did not provide, and do not requeue events for an order you have not verified. The retry button only works when a valid order email is saved and at least one selected event is `failed` for that order. Both actions require the `orders.write` permission (super_admin, operations_manager), an active staff profile and an AAL2 MFA session.

### Staging browser checklist
- Storefront: home, shop, filters, product detail, routine builder.
- Cart: add, update, remove, drawer.
- Checkout: COD and simulated payments, address validation, stock check.
- Order confirmation and tracking.
- Customer portal: profile, addresses, orders, wishlist, security/MFA.
- GlowAI: chat, rate limits, guest token handling.
- Admin: login (AAL1 rejection when MFA enrolled), MFA challenge, dashboard, catalog CRUD, inventory adjust, orders, reports, settings, content, banners.
- Uploads: valid/invalid MIME, extension mismatch, oversized, missing product, unauthorized staff.
- Outbox: trigger dispatch, verify retry/backoff on failure.

### Safety rules
- Never use production Supabase for staging tests.
- Never paste secrets, passwords, or DB connection strings into chat.
- Do not delete or modify production records.

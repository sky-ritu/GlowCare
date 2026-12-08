# GlowCare — Requirements & Delivery Specification

**Version:** 1.1 (Draft for approval)
**Date:** 2026-12-06
**Status:** Awaiting client approval — no implementation has begun
**Source blueprint:** ShopMate Commerce — Full Application Blueprint v1.0 (36 pp., supplied as `download (3)`, PDF)
**Adapted for:** GlowCare, a single-retailer skincare store for Bangladesh

---

## Document control

### Provenance of source files (must remain unchanged)

| File | Size | SHA-256 |
|---|---|---|
| `GlowCare_Premium_Skincare_Commerce_UI.html` | 134,355 B | `31b376a9ec53c233a7fdd9e444232ade36cb88c62d5d13664753ecbccb674a29` |
| `download (3)` (ShopMate blueprint PDF) | 485,492 B | `d5343dd2fc2a339a66e6c4ca9fe89524825911bf921746aac22b0f1ffaed36f7` |

Both are **read-only references**. The HTML is never edited, replaced, reformatted or deleted. Any future template extraction reads from it and produces new files.

> Note: the supplied file is a **PDF**, not the `.docx` named in earlier instructions. It is treated as the approved functional baseline per client confirmation.

### How this document relates to the blueprint

The blueprint is used as the **functional, data and engineering reference**. Its branding, market assumptions, technology choices and US-specific rules are **not** carried over. Section 20 maps every blueprint section to its adapted counterpart and states what changed and why.

### Revision history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-06 | Initial adaptation of the ShopMate blueprint to GlowCare |
| 1.1 | 2026-12-06 | Client review: shipping, VAT and returns made configurable and explicitly unapproved; seed catalogue reduced to the 12 existing prototype products; single brand; three roles enabled; hosting left open; English confirmed with Bangla-readiness; CSS illustrations confirmed as canonical |

---

## 1. Product overview

### 1.1 What GlowCare is

GlowCare is a direct-to-consumer skincare retailer for the Bangladeshi market. It sells a curated catalogue of cleansers, toners, serums, moisturisers, sunscreens, exfoliators, eye care and face masks, and differentiates on **personalisation**: a deterministic routine finder and a catalogue-grounded assistant (GlowAI), both of which only recommend products that actually exist in the catalogue at their real prices.

The existing HTML prototype defines the product's visual identity and information architecture. This specification defines the system behind it.

### 1.2 Surfaces

One web application with three surfaces:

1. **Storefront** — public shopping, routine finder, guest checkout, order tracking, content pages, auth, GlowAI.
2. **Customer portal** — 12 authenticated sections covering orders, returns, wishlist, routine, reviews, tickets, addresses and profile.
3. **Admin workspace** — 19 sections covering catalogue, inventory, orders, fulfilment, returns, support, content, reporting, staff and GlowAI operations.

### 1.3 Business model and constraints

| Attribute | Decision |
|---|---|
| Retail model | Single retailer, own inventory (no marketplace, no multi-tenancy) |
| Market | Bangladesh |
| Currency | BDT (৳), stored as integer **poisha** |
| Payments | **Simulated only.** No gateway, no card data, no PCI scope |
| AI | **Mock provider** behind a service abstraction. No external AI API |
| Accounts | Optional for shopping; required for order history, returns, wishlist sync |
| Fulfilment | Single warehouse (Dhaka) in v1; schema keeps multi-warehouse open |
| Language | English (en-BD) at launch; Bangla (bn-BD) architecture-ready |
| Timezone | `Asia/Dhaka` for display; UTC in the database |

### 1.4 Success measures (first 90 days after launch)

- Storefront LCP under 2.5 s on a mid-range Android device over 4G.
- Checkout completion rate and cart-abandonment baseline established.
- Routine finder completion rate (started → result shown) tracked.
- GlowAI containment: share of assistant conversations resolved without a support ticket.
- Zero oversells; zero unauthorised admin writes; zero cross-customer data exposure.

---

## 2. Scope

### 2.1 In scope (v1)

**Catalogue & discovery**
Category tree (8 skincare roots, optional sub-categories), brands, products, size variants, SKUs, images, tags, ingredients, skin types, concerns, full-text and fuzzy search, faceted filtering, sorting, related products.

**Inventory**
Single warehouse with per-variant stock, reservations during checkout, adjustable levels, reorder points, append-only movement ledger. Schema supports additional warehouses without change.

**Commerce**
Cart (guest and authenticated, merged on login), wishlist, addresses, shipping zones and methods, checkout, simulated payment, orders, order status history, cancellation, guest tracking, returns/RMA with inspection and status-only refunds, reviews, product Q&A.

**Content & support**
CMS pages, banners, FAQ, support tickets with threaded replies and GlowAI handoff, notification records and an outbox (no external email provider yet).

**Accounts**
Supabase Auth (email + password, verification, reset), customer profile, skin profile, saved routine, notification preferences, data export and account deletion requests.

**Admin**
All 19 sections in §12, delivered across Phases 7–9, with role-based permissions, audit logging, CSV import/export and reports.

**GlowAI**
Three surfaces (storefront, customer support, admin copilot), mock provider, catalogue/order grounding, quotas, usage logging, prompt management, feedback capture and escalation to tickets.

### 2.2 Out of scope (v1)

- Real payment gateways, card storage, bKash/Nagad merchant APIs.
- Coupons, discounts, gift cards, loyalty points (schema leaves room via `discount_minor`).
- Tax-engine integration, VAT challans, BIN issuance (prices are VAT-inclusive; see §3.6).
- Multi-warehouse routing, transfers between locations, purchase orders, supplier management.
- Marketplace sellers, multi-tenancy, international shipping, currencies other than BDT.
- External AI providers, embeddings/vector search, streaming responses.
- Native mobile apps, PWA installation, SMS/phone-OTP authentication.
- Subscriptions, bundles, "build a box" commerce.
- Real courier API integration (simulated carrier adapter only).

### 2.3 Explicitly rejected from the blueprint

| Blueprint requirement | Why rejected |
|---|---|
| 3 portals on 3 subdomains | Single Next.js app with `/`, `/account`, `/admin` is simpler, cheaper and shares one design system; split remains possible later |
| Astro + React islands + Python FastAPI + Redis + R2 + ARQ | Client-mandated Next.js + Supabase stack; one language, one deploy, managed infrastructure |
| Custom JWT, opaque refresh tokens, Argon2id, CSRF double-submit | Supabase Auth provides verified sessions, rotation and cookie handling |
| `auth_sessions`, `password_reset_tokens`, `email_verifications`, `mfa_secret_enc` | Managed by Supabase's `auth` schema |
| US addresses, 50 states, USPS/UPS/FedEx/DHL, US weight zones | Bangladesh divisions/districts/thanas and local couriers |
| USD cents, US sales tax | BDT poisha, VAT-inclusive pricing |
| 10 generic categories, 1,000 products, 100 warehouses | 8 skincare categories, realistic seed volume, one warehouse |
| pgvector embeddings + ChatterMate.ai API | No external AI in v1; abstraction and tables reserved |
| Zinc/indigo shadcn theme, 10 px radius, dark mode | GlowCare's sage/cream identity, 20 px radius, light only |
| Cloudflare Pages/Workers deployment | Next.js on a Node host + managed Supabase |

---

## 3. Market adaptation — Bangladesh

### 3.1 Currency and money handling

- All monetary values are `bigint` **minor units**: `price_minor`, `subtotal_minor`, `total_minor`, etc. `1 BDT = 100 poisha`.
- Never use floating point for money. Rounding is half-up, applied at line level, then summed.
- Every order stores `currency char(3) default 'BDT'`.
- Display format: `৳1,250` for whole taka; `৳1,250.50` when poisha are non-zero; thousands separators per `en-BD`.
- Prices are stored **VAT-inclusive** once a VAT rate is configured; while VAT is disabled, no VAT line appears anywhere (see §3.6).

### 3.2 Addresses

Bangladeshi address hierarchy, validated server-side:

| Field | Rule |
|---|---|
| `recipient_name` | required, 2–80 chars |
| `phone` | required, normalised to `+8801XXXXXXXXX`; local input `01[3-9]XXXXXXXX` accepted |
| `division` | required, one of 8: Dhaka, Chattogram, Rajshahi, Khulna, Barishal, Sylhet, Rangpur, Mymensingh |
| `district` | required, one of 64, constrained to the selected division |
| `upazila_thana` | required where applicable |
| `area_union` | optional |
| `address_line` | required, 10–200 chars (house, road, block) |
| `landmark` | optional, 0–100 chars — commonly used by BD couriers |
| `postcode` | optional, 4 digits |
| `label` | Home / Office / Other |
| `is_default` | at most one per customer (enforced by partial unique index) |

Reference data for divisions/districts ships as a versioned seed file, not hardcoded in components.

### 3.3 Shipping

**Zones (structure only — every value is configuration)**

| Zone | Coverage | Rate source | ETA source |
|---|---|---|---|
| Inside Dhaka | Dhaka City Corporation areas | `shipping_methods.base_minor` | `eta_min_days`–`eta_max_days` |
| Dhaka Suburban | Savar, Keraniganj, Gazipur, Narayanganj, other Dhaka district | `shipping_methods.base_minor` | `eta_min_days`–`eta_max_days` |
| Outside Dhaka | All other districts | `shipping_methods.base_minor` | `eta_min_days`–`eta_max_days` |

- **No shipping charge, threshold, surcharge, fee or ETA in this document is a final business decision.** The zone structure above is the only fixed element.
- Every value is a database row editable in `/admin/settings` and `shipping_methods`, with every change written to `audit_logs`. Nothing is hardcoded in components, copy or server logic.
- Seed values exist only to make checkout testable. They are marked **provisional** in the seed file and in the admin UI, and replacing them requires no deployment.
- Configurable per zone: base rate, per-weight surcharge and weight band, ETA range, free-shipping eligibility, COD fee, active flag.
- Weight surcharge, free-shipping threshold and COD fee are each **optional** — any can be disabled (set to none) without a code change.
- The announcement-bar free-shipping message is generated from the current threshold and hidden entirely when no threshold is configured.

**Couriers (simulated)**

`Pathao Courier`, `Steadfast`, `RedX`, `eCourier`. A `CarrierAdapter` interface exposes `createShipment`, `getTracking`, `cancelShipment`. v1 ships `SimulatedCarrier`, producing plausible tracking numbers per courier and advancing statuses from a scheduled job. A real adapter can replace it without schema change.

**Delivery expectations** are shown at checkout per selected method and repeated on the confirmation page.

### 3.4 Payment methods (simulated)

| Method | UI label | Simulated behaviour |
|---|---|---|
| `cod` | Cash on Delivery | Order placed `unpaid`; marked `paid` when the shipment is marked delivered (manually or by simulation) |
| `bkash` | bKash | Mock confirmation screen; success/failure/cancel per `SIMULATED_PAYMENT_MODE` |
| `nagad` | Nagad | Same as bKash |
| `card` | Card (demo) | Mock screen only; **no card fields are ever collected or stored** |
| `bank_transfer` | Bank transfer | Order placed `pending`; admin manually marks paid with a reference |

Global switch `SIMULATED_PAYMENT_MODE`:

- `auto_paid` — non-COD orders are marked `paid` immediately (default for demos).
- `manual` — admin marks payment in the order screen.
- `random` — deterministic pseudo-random outcome per order number, for QA coverage of failure paths.

Every attempt writes a `payment_records` row (`provider = 'simulated'`, method, amount, status, reference, raw JSON). Refunds are status-only records; **no money moves anywhere**.

### 3.5 Returns and refunds

- Return window: **configurable** (`settings.returns.window_days`). The seeded value is a placeholder for testing only and is **not a finalized business policy**.
- Hygiene and fault rules are **provisional defaults stored as settings** (e.g. unopened/sealed required, damage/expiry/wrong-item exceptions), each toggleable without a code change.
- Who pays return shipping is a setting (`returns.customer_pays_shipping`, with a fault exception), not a hardcoded rule.
- Refund routes are a configurable set (bKash, Nagad, bank transfer, store credit) — all recorded as status, none executed.
- Because the policy is unsettled, the customer-facing Returns page renders its rules **from configuration**, and every return records which policy version was applied.
- Return status dictionary retained in full from the blueprint (§7.4) so future policy changes need no schema migration.

### 3.6 VAT

- **VAT is disabled in v1 until the applicable rate is verified with the client's accountant.** `settings.vat.enabled` ships as `false` and `settings.vat.rate` as `null`; no percentage is hardcoded in components, seed logic, invoices or tests.
- When enabled, prices are treated as **VAT-inclusive** (the Bangladeshi retail convention) and the component is derived for display and invoices (`vat = total × rate / (100 + rate)`); `orders.tax_minor` stays `0` because the tax is embedded in the price.
- If a tax-exclusive model is later required, that is an explicit change request (settings change plus a totals migration), not an assumption made now.
- While disabled, the checkout, order confirmation, invoice and admin order screens show **no VAT line at all** — not a zero-value row.
- BIN registration, VAT challans and NBR submissions are out of scope for v1.

### 3.7 Identity and accounts

- Supabase Auth with email + password; email verification on signup; password reset by email.
- Password policy: minimum 12 characters, checked server-side; breached-password screening optional.
- Guest checkout allowed. The guest cart is keyed by an httpOnly cart token and merged into the customer cart at login.
- Guest order tracking: **order number + phone number** (phone is the primary identifier in BD; email is optional at checkout).
- Staff accounts are created by invitation from the admin, never by public signup.
- Staff TOTP MFA is specified and deferred to Phase 10.

### 3.8 Locale and content

- UI copy in English at launch; all strings externalised for Bangla translation later.
- Dates displayed `Asia/Dhaka`, e.g. `6 Dec 2026`; order timestamps stored UTC.
- Numerals: Western (`0–9`) at launch; a formatting layer allows Bengali numerals without component changes.
- All prices, ETAs and policy thresholds read from settings, not literals.

### 3.9 Legal and privacy

- Pages required at launch: Privacy Policy, Terms of Service, Shipping Policy, Returns & Refunds, Contact.
- Data practices aligned with Bangladesh's draft personal-data protection framework (purpose limitation, retention, consent, breach notice). CCPA/CPRA language from the blueprint is removed as inapplicable.
- Self-service data export and account-deletion request flows are retained.
- Cosmetic-guidance disclaimer appears on product pages, routine results and every GlowAI surface: **not medical advice**.

---

## 4. Technology stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript, strict mode** | One codebase for storefront, portal and admin; server components keep catalogue pages fast and SEO-friendly |
| Styling | **Tailwind CSS** with GlowCare design tokens; small set of owned primitives (shadcn-style, restyled) | Preserves the existing visual identity; no third-party theme imposed |
| Database | **Supabase PostgreSQL** | Managed Postgres with backups, RLS, extensions (`pg_trgm`, `citext`, `pgcrypto`), closest region to BD |
| ORM / SQL | **Drizzle ORM + SQL migrations via Supabase CLI** | Typed schema, explicit SQL for transactions and row locks; no codegen daemon; no pooling/prepared-statement friction with Supavisor |
| Auth | **Supabase Auth** (`@supabase/ssr`) | httpOnly cookie sessions, verification, reset, MFA-ready |
| Storage | **Supabase Storage** | Product images, review images, return evidence; signed uploads from admin |
| Validation | **Zod** at every boundary (forms, server actions, route handlers, seed) | Input integrity; shared client/server schemas |
| Forms | React Hook Form + Zod resolver | Inline validation matching the prototype's layout |
| Server state | Server Components + Server Actions; TanStack Query only where live client state is needed | Fewer moving parts, no duplicated cache layer |
| Jobs | **`pg_cron` + SQL/route handlers** (Supabase scheduled jobs) | Replaces Redis + ARQ; enough for outbox, tracking simulation, order auto-completion |
| Email | Outbox + `notifications` rows; pluggable `MailProvider` with a **log provider** in v1 | No provider commitment yet; nothing silently lost |
| AI | `AIProvider` interface with **`MockAIProvider`** | Meets the no-external-API constraint; swap-in ready |
| Charts | Recharts (admin) | Matches the dashboard bar-chart visual |
| Testing | Vitest, Playwright, pgTAP (RLS), axe-core | Unit → E2E → policy-level security |
| Tooling | pnpm, ESLint, Prettier, TypeScript, GitHub Actions | One pipeline for lint, types, tests, migrations, preview |

**Supabase region:** `ap-southeast-1` (Singapore) preferred, `ap-south-1` (Mumbai) as the benchmark alternative — measure both from Dhaka before provisioning.

**No Redis.** Rate limiting, quotas and idempotency are Postgres-backed (`rate_limits`, `idempotency_keys`) because the traffic profile does not justify a second datastore.

---

## 5. System architecture

### 5.1 Shape

```
Browser
  │  HTTPS, httpOnly session cookies
  ▼
Next.js application (single deploy)
  ├─ (store)    public, server-rendered, cached
  ├─ (account)  authenticated, no-store
  ├─ (admin)    authenticated + permission-checked
  ├─ Server Actions  mutations (validate → authorise → service → DB)
  └─ Route Handlers  health, AI chat, cron, storage callbacks
        │
        ├── Supabase Auth        (identity, sessions, MFA)
        ├── Supabase Postgres    (source of truth, RLS, transactions)
        ├── Supabase Storage     (media, signed URLs)
        └── AIProvider (mock)    (no network egress in v1)
```

### 5.2 Layering rules (enforced by review, not convention alone)

1. **Route/component layer** — rendering, form state, calls one service function. No SQL, no business rules.
2. **Service layer** (`services/*`) — business rules, state machines, transaction boundaries. The only place that mutates orders, inventory, returns or payments.
3. **Data layer** (`db/*`) — Drizzle schema, queries, typed row mappers.
4. **Integration layer** (`lib/ai`, `lib/mail`, `lib/carrier`) — adapters behind interfaces; swappable, mockable.
5. **Policy layer** (`lib/auth`, RLS) — authorisation in two places: application checks *and* database policies.

### 5.3 Data access rules

- The **service-role key never leaves the server** and is never referenced in client components or `NEXT_PUBLIC_*` variables.
- Browser code talks only to Server Actions / Route Handlers, never to Postgres directly.
- `supabase-js` is used for Auth and Storage; **all transactional commerce** goes through the Drizzle client, because order placement needs multi-statement transactions and `supabase-js` cannot provide them.
- Every service function that changes money, stock or status runs in an explicit transaction and writes an `audit_logs` row.
- Read paths for catalogue are cached (`revalidate` + tag invalidation on admin writes); personalised responses are `no-store`.

### 5.4 Background jobs

| Job | Trigger | Purpose |
|---|---|---|
| `dispatch_outbox` | every 2 min | Turn outbox events into notification rows / mail-provider calls |
| `simulate_tracking` | every 15 min | Advance simulated shipment events for demo and staging data |
| `auto_complete_orders` | hourly | Move `delivered` → `completed` after the return window |
| `expire_carts` | daily | Release abandoned guest carts and their reservations |
| `refresh_reports` | hourly / nightly | Refresh materialised report views |
| `purge_rate_limits` | hourly | Retention for `rate_limits` and expired idempotency keys |

All jobs are idempotent and safe to re-run. Each writes a `notifications`/audit record of what it changed.

### 5.5 Failure behaviour

- Checkout is **atomic**: reservations, order, items, history, payment record and outbox event either all commit or none do.
- If a job fails, the next run retries; no partial states are left visible to customers.
- If the AI provider fails or is disabled, every surface degrades to a static help panel — the storefront never blocks on AI.
- Simulated payment failures leave the order `pending` with a `failed` payment record and a clear retry path.

---

## 6. Design system — preservation rules

The prototype's identity is a **hard requirement**. Nothing below may be redesigned without explicit approval.

### 6.1 Tokens (authoritative)

| Token | Value | Usage |
|---|---|---|
| `cream` | `#F7F5EF` | page background |
| `paper` | `#FFFEFA` | cards, header, surfaces |
| `ink` | `#242823` | primary text |
| `muted` | `#777C73` | secondary text |
| `line` | `#E8E8DF` | borders, dividers |
| `sage` | `#9AAA85` | accent, decorative shapes |
| `sage-dark` | `#5E7052` | primary buttons, links |
| `olive` | `#72805F` | secondary accent |
| `rose` | `#D9B8AD` | soft highlight |
| `section-alt` | `#F0F1EA` | alternating section background |
| `announcement` | `#354536` | top announcement bar |
| `radius` | `20px` | cards, panels, inputs |
| `radius-sm` | `12px` | inputs, small controls |
| `shadow` | `0 14px 40px rgba(46,57,39,.09)` | card elevation |

Semantic additions required by real data (new, but derived from the palette): `success` (`#5E7052`), `warning` (`#B45309` on `#FEF3C7`), `danger` (`#B91C1C` on `#FEE2E2`), `info` (olive tint). Status badges reuse the prototype's `.status` / `.status.orange` / `.status.pink` shapes.

### 6.2 Typography

- Display: serif stack beginning with `Georgia` — preserved from the prototype's detail headings.
- Body/UI: **Inter, self-hosted** (`next/font/local`), with the prototype's existing fallback chain.
- The prototype declares `font-family: Inter` but loads no webfont; this is corrected by self-hosting, not by changing the typeface.
- Eyebrow labels keep uppercase, `letter-spacing: .13em`, 11 px.
- No change to heading scale or line-height rhythm.

### 6.3 Layout invariants

- Announcement bar → 82 px sticky topbar → full-bleed hero → alternating sections at `78px 6.5%` padding → footer.
- Two-column hero on desktop, single column at ≤768 px.
- `20px` radii, 1 px `--line` borders, soft shadow only — no hard shadows, no gradients beyond existing ones.
- Breakpoints preserved at **1000 px, 768 px, 430 px**.
- Dashboard shells keep `245px` side nav + content, sticky nav below the topbar.

### 6.4 Component disposition

| Prototype element | Disposition |
|---|---|
| Topbar, announcement, mobile nav, footer | Preserve markup structure; rebuild as components |
| Hero with CSS bottle, sun, petal | Preserve exactly, including decorative artwork |
| Category tiles, skin-type cards, concern pills | Preserve visuals; drive from database |
| Product card, product visual, badge, wishlist heart | Preserve; the CSS illustration is the v1 visual (photography additive only) |
| Filter sidebar, sort control, product count | Preserve; add all 8 categories and the missing "Normal" type |
| Product detail layout, ingredient list, notice block | Preserve; add variants, reviews, Q&A |
| Cart drawer / modal, toast | Preserve shape; add a real cart page |
| Routine form and AM/PM result columns | Preserve; correct the rule engine |
| Customer dashboard shell and panels | Preserve; wire all 12 sections to real data |
| Admin dashboard, KPI cards, bar chart, tables | Preserve; real aggregates, real tables |
| GlowAI chat panel, suggestions, bubbles, product cards | Preserve; new provider behind it |
| ChatterMate/AI-canvas runtime, `__ai_prompt` panel, pink outlines, `cm-auto-fix` block, second theme | **Removed** — editor artifacts, not design |

### 6.5 Accessibility requirements

WCAG 2.2 AA. Specifically: real `<button>`/`<a>` semantics (no clickable divs), visible 2 px focus rings using `sage-dark`, dialog role + focus trap + Escape on the modal, `aria-live` on toasts, labelled form fields, alt text on all images, 4.5:1 contrast for body text (the prototype's `#9A9D94` on cream fails and will be darkened), keyboard-operable filters, and a mobile filter drawer replacing the `display:none` breakpoint.

### 6.6 Responsive and media rules

- Mobile-first storefront; admin usable from 768 px, optimised for ≥1280 px.
- Product imagery: the **existing CSS bottle illustration is the canonical product visual** in v1 and must be reproduced exactly per product tone. The `product_images` pipeline exists but is empty at launch; if photography is added later it renders through `next/image` with fixed aspect ratios, and the illustration remains the fallback.
- No dark mode in v1 (prototype has none). Token architecture leaves the door open.

---

## 7. Data model

### 7.1 Conventions

- `snake_case` everywhere; plural table names.
- Primary keys `uuid default gen_random_uuid()`. (Blueprint's UUIDv7 is not used; ordering is not a requirement and v4 keeps migrations simple.)
- Human-facing sequences are separate unique columns: `orders.order_number` (`GC-100001`), `returns.rma_number` (`RMA-2001`), `support_tickets.ticket_number` (`TK-1001`).
- Money: `bigint` poisha, `*_minor` suffix, `CHECK (>= 0)`.
- Time: `timestamptz`, UTC, `created_at`/`updated_at` on every table, updated by trigger.
- Statuses: `text` + `CHECK` constraint (easier to evolve than Postgres enums), mirrored by TypeScript string unions.
- Soft delete: `deleted_at` on catalogue and content tables only; orders and ledgers are never deleted.
- Concurrency: `version int` on `products`, `orders`, `inventory_levels`; reservations use `SELECT … FOR UPDATE`.
- Snapshots: `order_items` copy product name, SKU, variant title and unit price; `orders.shipping_address` is a JSON snapshot.
- Extensions: `citext` (emails where used), `pg_trgm` (fuzzy search), `pgcrypto`. `vector` reserved for a future real AI phase.

### 7.2 Domains and tables (65 application tables + Supabase `auth` schema)

**Identity & access (9)**
`profiles` (id = `auth.users.id`, full_name, phone, status, locale, avatar_path) · `customer_skin_profiles` (skin_type_id, concern_ids[], sensitivity, budget_band, updated_at) · `staff_profiles` (display_name, job_title, status) · `roles` · `permissions` · `role_permissions` · `user_roles` · `addresses` · `audit_logs`.

**Catalogue (13)**
`categories` (parent_id, slug, name, description, path, sort_order, is_active, image_path) · `brands` · `products` (slug, name, category_id, brand_id, short_desc, description, how_to_use, ingredients_text, specs jsonb, status, rating_avg, rating_count, `search_vector` generated, published_at, deleted_at) · `product_variants` (sku, title, size_ml, price_minor, compare_at_minor, weight_g, is_default, status) · `product_images` (storage_path, alt, sort_order, variant_id) · `tags` · `product_tags` · `ingredients` (name, inci_name, description, benefits, cautions, is_active) · `product_ingredients` (product_id, ingredient_id, is_key, sort_order) · `skin_types` (name, slug, description) · `skin_concerns` (name, slug, description) · `product_skin_types` · `product_concerns`.

**Inventory (3)**
`warehouses` (name, division, district, is_default) · `inventory_levels` (variant_id, warehouse_id, on_hand, reserved, reorder_point, version; `CHECK (reserved <= on_hand)`) · `inventory_movements` (append-only: variant_id, warehouse_id, type, qty_delta, reason, ref_type, ref_id, actor_id).

**Cart, wishlist & personalisation (6)**
`carts` (user_id nullable, guest_token, status, currency, expires_at) · `cart_items` (cart_id, variant_id, qty, unit_price_minor) · `wishlist_items` (user_id, product_id) · `skin_quiz_responses` (user_id, answers jsonb, recommended_routine_id) · `routines` (user_id, name, source `finder|manual`, is_active) · `routine_items` (routine_id, variant_id, step, time_of_day).

**Orders & payments (5)**
`orders` · `order_items` · `order_status_history` · `payment_records` · `idempotency_keys`.

**Shipping & fulfilment (6)**
`shipping_zones` · `shipping_methods` · `carriers` · `shipments` · `shipment_items` · `tracking_events`.

**Returns & refunds (4)**
`return_reasons` · `returns` · `return_items` · `refund_records`.

**Reviews & Q&A (4)**
`reviews` (order_item_id for verified purchase, rating, title, body, status, image_paths) · `review_votes` · `product_questions` · `product_answers`.

**Support & content (5)**
`support_tickets` · `ticket_messages` · `cms_pages` (slug, title, body_md, status, seo fields) · `banners` · `faqs`.

**AI (5)**
`ai_conversations` (surface, user_id, guest_token, status) · `ai_messages` (role, content, product_ids[], action jsonb) · `ai_usage` (request/response tokens, latency, status) · `ai_feedback` (helpful, comment) · `ai_prompt_versions` (surface, version, prompt, is_active).

**System (5)**
`outbox_events` · `notifications` · `notification_preferences` · `settings` (key, value jsonb, updated_by) · `rate_limits` (bucket, window_start, count).

### 7.3 Status dictionaries

| Column | Allowed values |
|---|---|
| `orders.status` | pending · confirmed · processing · partially_shipped · shipped · delivered · completed · cancelled · on_hold |
| `orders.payment_status` | unpaid · pending · authorized · paid · failed · partially_refunded · refunded · voided |
| `orders.fulfillment_status` | unfulfilled · partially_fulfilled · fulfilled · returned · partially_returned |
| `shipments.status` | label_created · picked_up · in_transit · out_for_delivery · delivered · delayed · exception · returned_to_sender |
| `returns.status` | requested · approved · rejected · label_issued · in_transit · received · inspected · refund_pending · refunded · exchanged · closed |
| `refund_records.status` | pending · processed · failed · cancelled |
| `support_tickets.status` | open · pending_customer · pending_internal · escalated · resolved · closed |
| `reviews.status` | pending · approved · rejected · flagged |
| `products.status` | draft · active · archived |
| `profiles.status` | active · invited · suspended · locked · deleted |
| `payment_records.method` | cod · bkash · nagad · card · bank_transfer |
| `inventory_movements.type` | receive · reserve · release · commit · adjust · return_restock · damage |

Only transitions implemented in a given phase are exposed in the UI; the full dictionary is installed from Phase 2 so later phases need no migration.

### 7.4 Indexes (minimum)

`products (status, category_id)`, `products (slug)` unique, GIN on `products.search_vector`, GIN `products.name gin_trgm_ops`, `product_variants (product_id)`, `product_variants (sku)` unique, `inventory_levels (variant_id)`, `orders (customer_id, placed_at desc)`, `orders (status, payment_status, fulfillment_status)`, `order_items (order_id)`, `returns (status)`, `reviews (product_id, status)`, `ai_messages (conversation_id, created_at)`, partial indexes excluding `deleted_at IS NOT NULL`.

### 7.5 Row-Level Security

RLS enabled on **every** table in `public`.

- **Anonymous:** read `products`/`variants`/`images`/`categories`/`brands`/`ingredients`/`skin_types`/`skin_concerns` where `status = 'active'` and not deleted; read `cms_pages`/`faqs`/`banners` where published; insert `carts`/`cart_items` scoped to their guest token; insert `reviews`/`questions` only with a valid order item (enforced in service, verified by policy).
- **Customer:** all of the above plus own `profiles`, `addresses`, `orders`, `order_items`, `payment_records`, `returns`, `tickets`, `wishlist_items`, `routines`, `notifications` via `auth.uid()`.
- **Staff:** no direct table access from the browser. Admin mutations execute in Server Actions using the service role **after** an explicit permission check; the audit log records actor, action and diff.
- **Defence in depth:** even with service-role access, every query is scoped by the authenticated user id or staff permission — RLS is the floor, not the only control.

Storage policies: `product-images` public read / staff write; `review-images` and `return-evidence` private, owner-or-staff read, signed URLs only.

### 7.6 Migrations and seeding

- SQL migrations in `db/migrations`, applied with Supabase CLI; forward-only, each reviewed, each reversible by a documented compensating migration.
- Expand → deploy → contract for breaking changes.
- Seed is idempotent, deterministic (`--seed 42`), and **refused when `NODE_ENV=production`**.
- Seed data is created by replaying service-layer transitions so every seeded order is a legal state with balanced inventory.

---

## 8. Core workflows

### 8.1 Checkout (simulated payment)

1. Customer selects address (or guest enters one) → shipping method (rate from zone) → payment method.
2. `POST` server action with an `Idempotency-Key`.
3. Transaction: lock `inventory_levels` rows `FOR UPDATE` → validate availability → create/confirm cart snapshot → insert `orders` (`pending`), `order_items` (price snapshots), `payment_records` (`pending`), `order_status_history`, `outbox_events(order.placed)` → reserve stock (`inventory_movements.reserve`) → clear cart → commit.
4. Simulated payment outcome per method and `SIMULATED_PAYMENT_MODE`:
   - success → `payment_records.status = paid`, `orders.payment_status = paid`, `orders.status = confirmed`.
   - failure → `payment_records.status = failed`, order stays `pending`, stock stays reserved for 30 minutes, retry offered.
   - COD → order `confirmed`, `payment_status = unpaid`.
5. Redirect to `/order/[order_number]/confirmation`; the page is accessible with the order number + phone (or session).
6. Confirmation writes a `notifications` row (log provider); no external email in v1.

**Invariants:** total = subtotal + shipping + tax(0) − discount(0); no negative stock; no oversell under concurrency; `total_minor` recomputed server-side and never trusted from the client.

### 8.2 Order lifecycle

```
pending → confirmed → processing → partially_shipped → shipped → delivered → completed
   │           │            │
   └───────────┴────────────┴──→ cancelled      (only before processing)
                └──────────────→ on_hold        (stock/fraud review)
```

- Customer may cancel while `pending` or `confirmed`; cancellation releases reservations (`inventory_movements.release`).
- Moving to `processing` converts reserved stock to deducted `on_hand` (`commit`).
- Every transition writes `order_status_history` (from, to, actor, reason) and an audit row; illegal transitions return a typed error (409-equivalent), not a silent no-op.
- `completed` is set by `auto_complete_orders` after the return window, or manually.

### 8.3 Shipping lifecycle

```
label_created → picked_up → in_transit → out_for_delivery → delivered
                       └→ delayed / exception → returned_to_sender
```

Partial shipments supported: `shipment_items` select order items and quantities; order becomes `partially_shipped` until everything ships. Tracking events are appended by the simulated carrier job or by admin action. Delivery of a COD order marks the payment `paid`.

### 8.4 Returns / RMA

```
requested → approved → label_issued → in_transit → received → inspected
                                                                 ├→ refund_pending → refunded → closed
                                                                 ├→ exchanged → closed
                                                                 └→ rejected (damaged/not eligible)
```

- Eligibility: delivered, within `settings.returns.window_days`, and passing the configured hygiene/fault rule (provisional default: unopened/sealed, with damage, wrong-item and expiry exceptions); never applies to final-sale items.
- The window and rules are read from configuration at request time, so a policy change takes effect without a deploy; each return stores the policy version it was assessed under.
- Inspection records condition and resaleability; `return_restock` movement only when resellable.
- Refund records are status-only; `orders.payment_status` moves to `partially_refunded` / `refunded`.
- Customer sees each step in the portal; no step depends on a support ticket.

### 8.5 Routine finder (deterministic, not AI)

Inputs: skin type, concerns (multi), sensitivity, current routine depth, texture preference, budget band.

Rules (server-side, unit-tested):

1. Filter to `active`, in-stock variants within the budget band.
2. Require compatibility with the selected skin type (a product tagged `All skin types` matches every type).
3. Score by concern overlap; require at least one key ingredient mapped to a selected concern when a concern is chosen.
4. Never exceed the budget band — if nothing fits a step, **omit the step** and say so, rather than substituting a pricier product (this is the prototype's main logic bug).
5. Build AM (cleanse → tone → treat → moisturise → protect) and PM (cleanse → treat → moisturise); avoid duplicate actives in one routine.
6. Respect sensitivity: exclude exfoliating acids/retinoids from a "keep it gentle" routine.
7. Persist the result as a `routines` row; allow one-click add-to-cart of the distinct variants.
8. Always show the cosmetic-guidance disclaimer.

### 8.6 Support ticket and GlowAI handoff

- Customer asks GlowAI; if confidence is low, the request is explicitly for a human, or the topic is a complaint/refund dispute, the assistant offers **"Talk to a human"**.
- Accepting creates a `support_tickets` row with the transcript attached (`ai_conversation_id`), status `open`.
- Staff reply in a thread; the customer sees it in the portal and a `notifications` row is written.
- The assistant never promises a refund, discount or delivery date it cannot verify from data.

---

## 9. Application surface

Server Actions are the primary mutation interface; Route Handlers exist only where a URL is genuinely needed.

### 9.1 Routes

| Group | Routes |
|---|---|
| Storefront | `/` · `/shop` · `/shop/[category]` · `/product/[slug]` · `/search` · `/routine` · `/cart` · `/checkout` · `/order/[number]/confirmation` · `/track` · `/pages/[slug]` · `/faq` |
| Auth | `/login` · `/register` · `/forgot-password` · `/reset-password` · `/verify-email` |
| Account | `/account` · `/account/orders` · `/account/orders/[id]` · `/account/tracking` · `/account/wishlist` · `/account/routine` · `/account/preferences` · `/account/reviews` · `/account/returns` · `/account/returns/[id]` · `/account/tickets` · `/account/tickets/[id]` · `/account/addresses` · `/account/profile` · `/account/notifications` |
| Admin | `/admin` · `/admin/products` · `/admin/products/[id]` · `/admin/categories` · `/admin/brands` · `/admin/ingredients` · `/admin/skin` · `/admin/inventory` · `/admin/orders` · `/admin/orders/[id]` · `/admin/shipments` · `/admin/returns` · `/admin/returns/[id]` · `/admin/customers` · `/admin/customers/[id]` · `/admin/reviews` · `/admin/tickets` · `/admin/tickets/[id]` · `/admin/content` · `/admin/reports` · `/admin/staff` · `/admin/audit` · `/admin/ai` · `/admin/settings` |
| API | `GET /api/health` · `POST /api/ai/chat` · `POST /api/cron/[job]` (secret-header protected) · `POST /api/storage/sign` |

### 9.2 Mutation contract

Every Server Action: parse with Zod → resolve session → authorise (role/permission/ownership) → call service → revalidate affected paths → return a discriminated result (`{ ok: true, data }` or `{ ok: false, error, fieldErrors? }`). No action returns raw database errors. Every admin action writes an audit row.

### 9.3 Error and empty states

Every data-driven screen defines: loading skeleton, empty state with one clear next action, validation error, permission error, and not-found. The prototype's single empty state is expanded into this set.

---

## 10. GlowAI specification

### 10.1 Abstraction

```
interface AIProvider {
  chat(request: AIChatRequest): Promise<AIChatResponse>
}
```

- `AIChatRequest`: `surface`, `messages[]`, `context` (grounding payload), `user?`, `guestToken?`, `locale`.
- `AIChatResponse`: `text`, `products[]` (ids only), `actions[]` (typed proposals), `confidence`, `usage`.
- Provider selected by `AI_PROVIDER=mock`. Adding a real provider later means one new adapter file — no UI, database or service changes.
- **No network calls in v1.** The mock provider answers from the database only.

### 10.2 Surfaces

| Surface | Entry point | Capabilities | Grounding |
|---|---|---|---|
| Storefront | floating launcher + section CTA | product discovery, comparison, ingredient explanations, routine help, shipping/returns FAQ | catalogue, ingredients, FAQ/CMS |
| Customer | account "Ask GlowAI" + ticket handoff | order status, tracking summary, return eligibility, cancel eligibility, escalation | that customer's orders/shipments/returns only |
| Admin | `✧ GlowAI Admin` + `/admin/ai` | low-stock and sales summaries, review summaries, product-copy drafts, return triage suggestions, ticket reply drafts, KPI questions | catalogue, inventory, orders, reports views |

### 10.3 Guardrails

- Answers only reference products that exist and are active, at database prices. The model/mock never invents a price.
- No medical diagnosis, treatment claims, or guarantees; a fixed disclaimer is attached to health-adjacent answers.
- Customer surface is scoped by `customer_id`; a cross-customer data leak is a release blocker.
- Admin actions are **proposals**: generated copy is saved as a `draft`; triage and replies require human confirmation and a normal permission-checked mutation.
- Out-of-scope requests get a bounded refusal plus a path to support.

### 10.4 Quotas, logging, feedback

`rate_limits` per surface: guest 20 messages/day per IP+cart token, customer 50/day, staff 200/day. Every request writes `ai_usage`; every conversation writes `ai_conversations`/`ai_messages`; 👍/👎 writes `ai_feedback`. `/admin/ai` shows volume, helpful rate, escalations and recent conversations, and edits the active prompt per surface (`ai_prompt_versions`).

### 10.5 Mock behaviour (deterministic, demo-safe)

Intent routing over keywords and known entities: category/product/ingredient/concern/routine/order/tracking/return/shipping/policy. Responses are composed from database rows, so demos are accurate and reproducible. Unknown intent returns a short help menu. The prototype's keyword matcher is the seed for this logic, moved server-side and made data-driven.

---

## 11. Customer portal inventory (12 sections)

| Section | Contents |
|---|---|
| Overview | Greeting, order/active/wishlist/return counters (real), recent orders, shortcuts |
| My Orders | Paginated list, filters by status, detail with items, totals, timeline |
| Track Orders | Active shipments, per-shipment tracking events, ETA |
| Wishlist | Saved products, add-to-cart, remove, empty state |
| My Skincare Routine | Saved AM/PM routine, edit, re-run finder, add all to cart |
| Skin Preferences | Skin type, concerns, sensitivity, budget band, ingredient preferences |
| Product Reviews | Written reviews, status (pending/approved), edit/delete within window |
| My Returns | List, start-return wizard (order → items → reason → evidence), status timeline |
| Support Tickets | List, thread view, reply, attach to order/return, "talk to a human" from GlowAI |
| Saved Addresses | CRUD, default selection, BD validation |
| Profile Settings | Name, phone, email change (re-verification), password change, data export, account deletion request |
| Notifications | Order updates, promos opt-in, in-app notification list |

All 12 are backed by real data. No placeholder rows, no hardcoded names or dates.

---

## 12. Admin workspace inventory (19 sections)

| # | Section | Key capabilities |
|---|---|---|
| 1 | Dashboard | Revenue, orders, customers, AOV, low-stock alerts, pending returns/tickets, revenue chart, recent orders |
| 2 | Products | List/filter/search, create/edit, status, variants + SKUs + prices, SEO fields, draft/publish, CSV import/export |
| 3 | Categories | Tree CRUD, ordering, activation, product counts, image |
| 4 | Brands | CRUD, slug, description, product counts |
| 5 | Ingredients | CRUD (INCI name, benefits, cautions), product associations, "key ingredient" flag |
| 6 | Skin types & concerns | CRUD, product mapping, usage counts |
| 7 | Inventory | Levels per variant, adjust with reason, reorder points, movement ledger, warehouse settings |
| 8 | Orders | List/filter, detail, status transitions, notes, mark payment, cancel, refund link, print invoice |
| 9 | Shipments | Create shipment (items + courier), tracking events, partial shipments, bulk actions |
| 10 | Returns & refunds | Queue, approve/reject, receive, inspect, restock, refund records |
| 11 | Customers | Search, 360 view (orders, returns, tickets, reviews, lifetime value), suspend |
| 12 | Reviews & Q&A | Moderation queue, approve/reject/flag, replies to questions |
| 13 | Support tickets | Inbox, assignment, status, thread replies, order/return context, AI transcript |
| 14 | Content | CMS pages, banners, FAQ, publish state, preview |
| 15 | Reports | Sales, products, categories, inventory, returns, customers; date ranges; CSV export |
| 16 | Staff & roles | Invite staff, assign roles, deactivate, permission matrix |
| 17 | Audit log | Filterable by actor/entity/action/date, before/after diff |
| 18 | GlowAI management | Usage, helpful rate, escalations, prompt versions, feature flags |
| 19 | Settings | Store profile, shipping zones/rates/threshold, VAT (off until verified), return window, payment mode, notification templates — all editable with audit history |

---

## 13. RBAC & security

### 13.1 Roles

`super_admin`, `store_manager`, `catalog_manager`, `inventory_manager`, `fulfillment`, `support_agent`, `analyst`.

Permissions are strings (`products:write`, `inventory:adjust`, `orders:transition`, `returns:refund`, `customers:read_pii`, `staff:manage`, `settings:write`, `ai:configure`). Roles are bundles only. v1 **enables exactly three roles**: `super_admin` (all), `catalog_manager` (catalogue + media), `support_agent` (tickets, reviews, customer read without PII export). Their permissions are seeded and enforced from Phase 2; no accounts exist for the other four roles, which are defined, documented and assignable from Phase 9 without a migration.

### 13.2 Security controls

- Sessions: Supabase httpOnly, `Secure`, `SameSite=Lax` cookies; server-side session refresh in middleware.
- Authorisation checked **twice**: in the Server Action and by RLS.
- CSRF: Server Actions enforce same-origin; Route Handlers validate `Origin`/`Sec-Fetch-Site` for unsafe methods.
- Rate limits (Postgres-backed): login 5/min/IP, checkout 10/min/user, AI 20/min/user, review submission 5/hour.
- Validation: Zod on every input; parameterised SQL only (Drizzle); rich text sanitised before storage and render.
- Uploads: type/size allowlist, signed URLs, no executable content, images re-encoded.
- Security headers: HSTS, CSP with nonces (no inline `onclick` anywhere — the prototype's 130 inline handlers are replaced by event handlers), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Secrets: hosting environment only; `.env` never committed; secret scanning in CI; service-role key grepped out of client bundles in CI.
- Audit: every admin write records actor, entity, before/after, IP, user agent.
- PII: minimal collection (name, phone, address, optional email); no card data ever; export/delete workflows; retention documented.
- Dependency and container scanning in CI; Dependabot enabled.

### 13.3 Threat notes specific to this build

- **Stored XSS via catalogue content** — the prototype's editor injects raw input into `innerHTML`. All admin content is sanitised, rendered as text/Markdown with an allowlist, and never via `dangerouslySetInnerHTML` on user data.
- **Client-trusted prices** — totals are always recomputed server-side from variant prices and shipping method; the client's numbers are display-only.
- **Reservation abuse** — reservations expire (30 min) and are released by a job; repeated failures rate-limit the checkout endpoint.
- **Cross-customer leakage through AI** — customer-surface grounding queries are scoped by `customer_id` at the SQL level, verified by tests.
- **Admin reachability** — `/admin` is guarded in middleware and in every action; hidden UI is never the only control.

---

## 14. Seed and demo data

Deterministic, idempotent, production-blocked. The **catalogue is seeded from the client's approved prototype**, not invented; only demo transactions (customers, orders, tickets, reviews) are generated.

| Entity | Count | Notes |
|---|---|---|
| Categories | 8 roots, 0 sub-categories | All 8 defined; 7 hold products at launch. Exfoliator is defined but empty and hidden from the storefront grid |
| Brands | 1 | GlowCare only — no fictional brands |
| Products | 12 | Exactly the prototype catalogue (IDs 1–12); names, prices, sizes, descriptions, ingredients and ratings preserved |
| Variants | 12 | One default variant per product, size taken from the prototype (15–180 ml), unique SKUs |
| Product images | 0 | CSS bottle illustrations are the product visual; table left empty until photography exists |
| Ingredients | 20 | Exactly the prototype's ingredient set (oat extract, ceramides, niacinamide, zinc PCA, squalane, …) |
| Skin types / concerns | 5 / 8 | Matching the prototype's vocabulary |
| Customers | 120 | BD names, `+880` phones, division/district spread |
| Addresses | ~180 | 1–3 per customer |
| Staff | 6 | 2 per enabled role (super_admin, catalog_manager, support_agent); no accounts for disabled roles |
| Orders | 300 | All statuses represented; spread over 12 months |
| Shipments / tracking events | ~250 / ~1,400 | Pathao/Steadfast/RedX/eCourier formats |
| Returns / refund records | 40 / 30 | All return statuses |
| Reviews / Q&A | 400 / 80 | Ratings averaging ~4.3, all moderation states |
| Carts / wishlists | 60 / 60 | Includes abandoned guest carts |
| Support tickets / messages | 60 / 300 | 30% linked to orders, 20% to returns |
| CMS pages / banners / FAQs | 12 / 6 / 30 | Policies, buying guides, seasonal banners |
| AI conversations / messages | 120 / 600 | 40 per surface, with usage and feedback |
| Notifications / audit logs | 400 / 1,000 | Generated by replaying transitions |

**Catalogue source and category coverage.** The seed reproduces the 12 approved demo products verbatim: Cleanser 2 · Toner 2 · Serum 3 · Moisturiser 2 · Sunscreen 1 · Eye Care 1 · Face Mask 1 · Exfoliator 0. Because no exfoliator product exists, that category is seeded as defined-but-empty and the **storefront category grid renders only categories with at least one published product**; all 8 tiles appear the moment products are added. No product is invented to fill it. Admin shows the empty category with an explicit "no products yet" state.

**Order status coverage:** completed 25% · delivered 15% · shipped 12% · partially_shipped 5% · processing 10% · confirmed 8% · pending 8% · on_hold 4% · cancelled 8% (of which some refunded).
**Payment coverage:** paid 55% · pending 10% · unpaid (COD) 15% · failed 5% · refunded 5% · partially_refunded 5% · authorized 3% · voided 2%.
**Fulfilment coverage:** fulfilled 50% · unfulfilled 25% · partially_fulfilled 10% · returned 8% · partially_returned 7%.

Fixed dev accounts (dev/staging only, documented in the seed README, disabled in production): `customer@glowcare.test`, `admin@glowcare.test`, plus one account per enabled staff role.

---

## 15. Deployment, environments, CI/CD, observability

### 15.1 Environments

| Environment | App | Database | AI | Payments |
|---|---|---|---|---|
| Local | `next dev` | Local Supabase (Docker) | mock | auto_paid |
| Preview (per PR) | Preview deploy | Branch database or shared dev | mock | auto_paid |
| Staging | Staging deploy | Dedicated Supabase project, full seed | mock | random (QA) |
| Production | Production deploy | Supabase Pro, PITR | mock (until a provider is approved) | manual / COD |

### 15.2 Hosting

- Next.js: **host undecided** (§19, D9). The build targets framework-level constraints that hold for either Vercel or a Dockerised Node server on a VPS: standard Node runtime, Server Actions, `next/image`, environment-variable secrets and an external scheduler for cron. No host-specific API is used before the decision is made.
- Supabase: managed Postgres + Auth + Storage, region chosen by latency test from Dhaka.
- Custom domain with TLS; `/admin` optionally behind an additional access gate (IP allowlist or SSO) when hosting permits.

### 15.3 Delivery pipeline

PR: install → lint → typecheck → unit tests → build → migration dry-run → preview deploy → Playwright smoke on preview.
Merge to `main`: migrate (staging) → deploy staging → full E2E → manual approval → migrate production → deploy production → smoke + uptime check.
Migrations run as a separate, gated step — never as part of the app boot.

### 15.4 Observability

Structured JSON logs with `request_id`; error tracking (Sentry, optional) on app and client; Supabase query/log insights; uptime check on `/` and `/api/health`; alerts on 5xx > 1%, p95 > 800 ms, failed cron runs, outbox backlog > 100, and payment-record anomalies.

### 15.5 Backup and recovery

Supabase daily backups + PITR on Pro; RPO ≤ 15 min, RTO ≤ 4 h; monthly restore drill into a scratch project; seed and migration history are reproducible from the repository.

---

## 16. Testing strategy

| Level | Tooling | Focus |
|---|---|---|
| Unit | Vitest | Money maths, shipping rates, routine rules, state-machine transitions, permission resolution, Zod schemas |
| Integration | Vitest + local Supabase | Checkout transaction, reservation/release, order transitions, return flow, RLS policies, CSV import |
| Policy | pgTAP / SQL tests | Cross-customer isolation, staff restrictions, service-role boundaries |
| E2E | Playwright | Browse → filter → product → cart → checkout (COD + bKash mock) → confirmation → track; return wizard; admin product create → publish → order → ship → return |
| Accessibility | axe-core + manual keyboard pass | Storefront, checkout, admin tables, modal, mobile filter drawer |
| Performance | Lighthouse CI + scripted load | Catalogue LCP/TTFB; checkout under concurrent load (no oversell) |
| AI | Fixture conversations | Grounding accuracy, refusal of out-of-scope, cross-customer leakage, price fidelity |

Quality gates per phase: build + typecheck + lint clean, new logic covered by unit tests, no critical axe violations on touched screens, no console errors, responsive at 3 breakpoints.

---

## 17. Phased delivery plan

Eleven phases (0–10). Sized S/M/L/XL rather than dated, because team size is not yet confirmed. Each phase ends in something demonstrable and a gate that must pass.

| Phase | Size | Scope | Exit criteria |
|---|---|---|---|
| **0 · Foundation & guardrails** | S | Git init, Next.js + TS + Tailwind scaffold alongside the untouched prototype, token map, lint/format/type config, environment files, decision log, Supabase project provisioned | Original HTML hash unchanged; `build`, `lint`, `typecheck` pass on a shell; token map approved |
| **1 · Design system & storefront shell** | M | Primitives (Button, Input, Select, Checkbox, Card, Badge, Table, Dialog, Toast, EmptyState, Skeleton, Tabs); announcement/topbar/mobile nav/footer; **home page at visual parity** (hero, categories, skin types, concerns, featured, about, CTA) | Home matches reference at 1000/768/430 px; keyboard navigable; zero editor artifacts; axe clean on shell |
| **2 · Database & auth foundation** | L | All migrations for §7; RLS; seed v1 (categories, the single brand, 20 ingredients, skin types/concerns, the 12 prototype products with one variant each, inventory); Supabase Auth; `profiles` trigger; middleware guards; roles/permissions; audit scaffolding | Two accounts isolated by RLS tests; customer blocked from `/admin`; seed reproducible; session refresh works |
| **3 · Catalogue, search & routine** | L | `/shop` with real facets (every category that has published products, 5 skin types incl. Normal, concerns, price, stock), sort, pagination; FTS + trigram search with typeahead; product detail with variants, stock, ingredients, related products; wishlist; **routine finder rule engine** | No category tile leads to an empty result (empty categories are hidden, all 8 appear once populated); counts match the catalogue; routine never exceeds budget; search relevance reviewed on 20 queries |
| **4 · Cart, checkout, orders & simulated payments** | XL | Persistent cart + guest merge; BD address book; zones/methods/rates/free-shipping threshold; 4-step checkout; atomic order placement with reservations; simulated payment modes and methods; confirmation; guest tracking; order history; order state machine | Concurrency test: 20 parallel checkouts on 5 units → no oversell; illegal transitions rejected; totals verified server-side |
| **5 · Customer portal** | M | All 12 sections wired to real data, with loading/empty/error states; return wizard; ticket threads; profile, password, address CRUD; notifications | Zero hardcoded values; every screen reflects the database; E2E happy paths pass |
| **6 · GlowAI (all surfaces)** | M | `AIProvider` + `MockAIProvider`, grounding services, three surfaces, product cards, action proposals, escalation to ticket, quotas, `ai_*` logging, feedback, `/admin/ai` console | No invented products or prices; cross-customer leak test passes; provider swap requires one file |
| **7 · Admin: catalogue, media, inventory** | XL | Product/variant/image CRUD with signed uploads and validation; categories, brands, ingredients, skin types/concerns; inventory levels, adjustments, ledger; CSV import/export; audit on every write | Every write validated, permission-checked, audited, XSS-safe; ledger balances; import rejects bad rows with a report |
| **8 · Admin: orders, fulfilment, returns, support** | XL | Order list/detail/transitions/notes/mark-payment/cancel; shipments + tracking, partial fulfilment; returns queue with receive/inspect/restock/refund; customers 360; reviews & Q&A moderation; ticket inbox | Full return lifecycle reachable in UI; every order status reachable; stock returns correctly on cancellation and inspection |
| **9 · Admin: content, reports, staff, settings** | L | CMS pages/banners/FAQ; reports (sales, products, inventory, returns, customers) with CSV; staff & role assignment; audit viewer; settings (store, shipping, VAT, return window, payment mode); notification templates | Report totals reconcile with `orders`; role restrictions demonstrably enforced; settings changes affect storefront behaviour |
| **10 · Hardening & launch** | M | Security pass (headers, CSP, rate limits, validation audit), performance, accessibility sweep, SEO (metadata, OG, sitemap, JSON-LD, real URLs), demo seed, runbook, go-live | Lighthouse ≥ 90 storefront; no high/critical findings; restore drill done; launch checklist green |

### 17.1 Dependencies

`0 → 1 → 2 → 3 → 4 → 5 → 6`, with `7` and `8` depending on `4` (and `7` before `8`), `9` after `8`, and `10` last. `6` may run in parallel with `7` if two workstreams exist.

### 17.2 Prototype reuse by phase

| Prototype asset | First used in | Treatment |
|---|---|---|
| Tokens, layout, hero, section rhythm | 1 | Preserved verbatim in Tailwind theme |
| Category/skin/concern grids, product card | 1 / 3 | Visuals preserved, data-driven |
| Filters, search, sort, empty state | 3 | Preserved, corrected taxonomy |
| Product detail, ingredients, notices | 3 | Preserved, extended with variants/reviews/Q&A |
| Cart drawer, toast, modal | 4 | Preserved shape, real logic |
| Routine form and result columns | 3 | Preserved, rule engine replaced |
| Customer dashboard (12 sections) | 5 | Preserved shells, real data |
| Admin dashboard, tables, chart, editor | 7–9 | Preserved visuals, real CRUD |
| GlowAI panel and suggestions | 6 | Preserved UI, provider behind it |
| Editor runtime, `cm-auto-fix`, pink outlines, second theme | — | Removed (not design) |

---

## 18. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Prototype is non-interactive and partly broken | Migration may "preserve" bugs | Audit completed; fixes listed in §19 of the analysis; each fix has a phase and a test |
| Scope breadth (19 admin sections) | Delivery stalls | Phased plan; each admin section shipped only when its data path is real |
| Reservation/oversell bugs | Lost trust, refunds | Row locks, CHECK constraints, concurrency tests in CI gate |
| RLS gaps | Data exposure | RLS on every table + pgTAP isolation tests + service-layer scoping |
| No product photography | Weak visual merchandising | The approved CSS illustrations are the canonical visual and preserve the design; the image pipeline is ready if photography is supplied |
| Supabase region latency from Dhaka | Slow storefront | Benchmark Singapore vs Mumbai before provisioning; cache catalogue reads |
| Simulated payments mistaken for real | Expectation gap | Visible "Demo payment" labels, settings banner, no gateway credentials anywhere |
| Mock AI mistaken for real intelligence | Trust | Deterministic, data-grounded answers; visible "demo assistant" labelling in admin; no invented facts |
| Solo/small team vs 11 phases | Timeline slippage | Sizes, not dates; each phase independently shippable |

---

## 19. Decision register

**Status legend** — **Confirmed:** client-approved, build to it. **Configurable:** implemented as a setting, value deliberately unset. **Open:** deferred, no build impact yet.

| # | Decision | Status | Resolution |
|---|---|---|---|
| D1 | Shipping charges, thresholds, surcharges, fees, ETAs | **Configurable** | Zone structure fixed (Inside Dhaka / Dhaka Suburban / Outside Dhaka); every rate, threshold, weight band, fee and ETA is an admin setting. Seed values are provisional placeholders, never treated as final. |
| D2 | Payment methods to simulate | **Confirmed** | COD, bKash, Nagad, card (mock), bank transfer; `SIMULATED_PAYMENT_MODE=auto_paid` for demos |
| D3 | VAT | **Configurable — disabled** | `vat.enabled = false`, `vat.rate = null` until the rate is verified. No percentage hardcoded; no VAT line shown while disabled; inclusive model applies only once enabled. |
| D4 | Return policy | **Configurable** | Window, hygiene/fault rules, who pays return shipping, and refund routes are settings + policy content. Seeded values are provisional; the applied policy version is recorded per return. |
| D5 | Seed catalogue | **Confirmed** | Only the 12 existing prototype products — no invented products, no synthetic SKUs |
| D6 | Brands | **Confirmed** | GlowCare only |
| D7 | Product variants | **Confirmed** | Variant model retained; one default variant per product at launch (size from the prototype); additional sizes added later through admin |
| D8 | Enabled staff roles | **Confirmed** | `super_admin`, `catalog_manager`, `support_agent` enabled; the other four roles are defined, documented and assignable later |
| D9 | Hosting | **Open** | No provider chosen. Build against framework-level constraints valid for both Vercel and a Node/VPS deployment; no host-specific APIs. |
| D10 | Language | **Confirmed** | English for v1; every string externalised for Bangla, with numeral and date formatting isolated so `bn-BD` can be enabled without component changes |
| D11 | Staff MFA | **Confirmed** | Specified now, implemented in Phase 10 |
| D12 | Guest checkout | **Confirmed** | Allowed, with account creation offered after purchase |
| D13 | Product imagery | **Confirmed** | Existing CSS illustrations preserved as the canonical product visual; photography optional and additive only |
| D14 | Transactional email | **Confirmed** | Outbox + log provider in v1; real provider chosen at Phase 10 |
| D15 | Dark mode | **Confirmed** | Not in v1 |

**Not yet decided — must arrive before the relevant phase, not before Phase 1:** shipping rates (Phase 4), VAT rate (only if VAT is to be enabled), return window and hygiene policy (Phase 5), and hosting (Phase 10 at the latest). None of these blocks Phases 0–3, because all three are implemented as configuration.

---

## 20. Blueprint traceability

| Blueprint section | Adapted section | What changed |
|---|---|---|
| 01 Scope & requirements | §2 | US tax, promotions, multi-warehouse routing trimmed; skincare content, routine, ingredients added |
| 02 Tech stack | §4 | Astro/FastAPI/Redis/R2/ARQ → Next.js + Supabase + pg_cron |
| 03 System architecture | §5 | Three tiers + edge → single Next.js app + managed Supabase; layering rules retained |
| 04 Domains & auth topology | §3.7, §5 | Subdomains dropped; Supabase Auth replaces custom JWT/refresh/Argon2 |
| 05 Monorepo structure | §5, §6 (this doc's structure section) | Single app; feature-grouped `app/`, `services/`, `db/` |
| 06 Database design | §7 | 63 generic names → 65 skincare-specific tables; US constraints removed; ingredients/skin/concerns added; auth tables removed |
| 07 Workflows | §8 | Checkout, order, shipping, returns retained; payment adapted to BD methods; routine rules added; ticket handoff retained |
| 08 API surface | §9 | REST v1 → Server Actions + minimal Route Handlers; same capability coverage |
| 09 ChatterMate.ai | §10 | Real API → mock provider behind `AIProvider`; grounding, quotas, feedback, prompt versioning retained |
| 10 UI/UX system | §6 | Zinc/indigo/dark → GlowCare sage/cream tokens; accessibility targets retained |
| 11 Portal page inventory | §11, §12 | Storefront 16, customer 12, admin 19 |
| 12 RBAC & security | §13 | Roles/permissions retained; Supabase sessions; BD privacy framing |
| 13 Dummy data | §14 | 1,000 generic products → the 12 approved prototype products, with legal state replay for demo transactions |
| 14 Hosting | §15 | Coolify/AWS/Azure → Vercel/VPS + Supabase; Cloudflare specifics removed |
| 15 CI/CD & observability | §15 | Pipeline retained; Redis/OTel stack simplified |
| 16 Testing | §16 | Same levels; pgTAP added for RLS |
| 17 Delivery plan | §17 | 8 phases × 12 weeks (5–6 people) → 11 shippable phases sized S–XL |
| 18 Team, risks, go-live | §18 | Team assumptions removed; risks re-scored for this build |

---

## 21. Approval

Implementation begins only after this document is approved.

**Approved by:** ______________________  **Date:** ____________

**Approval means:** the scope in §2, the market rules in §3 (with shipping, VAT and returns remaining **unset configuration**, not approved values), the design-preservation rules in §6, the data model in §7, and the phase sequence in §17 are accepted. Any later change to these is a change request, recorded in a decision log.

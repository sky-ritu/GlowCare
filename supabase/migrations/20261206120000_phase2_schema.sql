-- GlowCare Phase 2 — schema for Requirements v1.1 §7
-- 65 application tables. Forward-only. Applied with the Supabase CLI.
-- Conventions (§7.1): snake_case, uuid v4 keys, money in poisha (*_minor),
-- timestamptz UTC, text + CHECK statuses, soft delete only on catalogue/content.

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists pg_trgm;

-- Supabase installs extensions into the `extensions` schema; include it so the
-- citext columns and trigram operators resolve there as well as locally.
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Identity & access (9)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  status text not null default 'active'
    check (status in ('active', 'invited', 'suspended', 'locked', 'deleted')),
  locale text not null default 'en',
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.skin_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.skin_concerns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customer_skin_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  skin_type_id uuid references public.skin_types (id) on delete set null,
  concern_ids uuid[] not null default '{}',
  sensitivity text,
  budget_band text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null default '',
  job_title text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text,
  recipient_name text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  area text,
  district text not null,
  division text not null,
  postcode text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  ip inet,
  user_agent text,
  request_id text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalogue (13)
-- ---------------------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete set null,
  slug text not null unique,
  name text not null,
  description text,
  path text not null default '',
  sort_order int not null default 0,
  is_active boolean not null default true,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text,
  logo_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category_id uuid not null references public.categories (id),
  brand_id uuid not null references public.brands (id),
  short_desc text not null default '',
  description text not null default '',
  how_to_use text not null default '',
  ingredients_text text not null default '',
  specs jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  rating_avg numeric(2, 1) not null default 0 check (rating_avg between 0 and 5),
  rating_count int not null default 0 check (rating_count >= 0),
  search_vector tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(name, '') || ' ' || coalesce(short_desc, '') || ' ' ||
      coalesce(description, '') || ' ' || coalesce(ingredients_text, '')
    )
  ) stored,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 1
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku citext not null unique,
  title text not null,
  size_ml numeric(7, 1),
  price_minor bigint not null check (price_minor >= 0),
  compare_at_minor bigint check (compare_at_minor is null or compare_at_minor >= 0),
  weight_g int check (weight_g is null or weight_g > 0),
  is_default boolean not null default true,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  storage_path text not null,
  alt text not null default '',
  sort_order int not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.product_tags (
  product_id uuid not null references public.products (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  primary key (product_id, tag_id)
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  inci_name text,
  description text,
  benefits text[] not null default '{}',
  cautions text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_ingredients (
  product_id uuid not null references public.products (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  is_key boolean not null default false,
  sort_order int not null default 0,
  primary key (product_id, ingredient_id)
);

create table public.product_skin_types (
  product_id uuid not null references public.products (id) on delete cascade,
  skin_type_id uuid not null references public.skin_types (id) on delete cascade,
  primary key (product_id, skin_type_id)
);

create table public.product_concerns (
  product_id uuid not null references public.products (id) on delete cascade,
  concern_id uuid not null references public.skin_concerns (id) on delete cascade,
  primary key (product_id, concern_id)
);

-- ---------------------------------------------------------------------------
-- Inventory (3)
-- ---------------------------------------------------------------------------

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  division text not null,
  district text not null,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inventory_levels (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  warehouse_id uuid not null references public.warehouses (id) on delete cascade,
  on_hand int not null default 0 check (on_hand >= 0),
  reserved int not null default 0 check (reserved >= 0),
  reorder_point int not null default 0 check (reorder_point >= 0),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (variant_id, warehouse_id),
  check (reserved <= on_hand)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  warehouse_id uuid not null references public.warehouses (id) on delete restrict,
  type text not null check (type in ('receive', 'reserve', 'release', 'commit', 'adjust', 'return_restock', 'damage')),
  qty_delta int not null,
  reason text,
  ref_type text,
  ref_id uuid,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Cart, wishlist & personalisation (6)
-- ---------------------------------------------------------------------------

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  guest_token text unique,
  status text not null default 'active' check (status in ('active', 'converted', 'abandoned', 'expired')),
  currency char(3) not null default 'BDT',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_id is not null or guest_token is not null)
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  qty int not null check (qty > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, variant_id)
);

create table public.wishlist_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null default 'My routine',
  source text not null default 'finder' check (source in ('finder', 'manual')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.routine_items (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  step int not null check (step > 0),
  time_of_day text not null default 'both' check (time_of_day in ('am', 'pm', 'both')),
  created_at timestamptz not null default now(),
  unique (routine_id, step, time_of_day)
);

create table public.skin_quiz_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  recommended_routine_id uuid references public.routines (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Orders & payments (5)
-- ---------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references public.profiles (id) on delete set null,
  guest_token text,
  email citext,
  phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'processing', 'partially_shipped', 'shipped', 'delivered', 'completed', 'cancelled', 'on_hold')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'pending', 'authorized', 'paid', 'failed', 'partially_refunded', 'refunded', 'voided')),
  fulfillment_status text not null default 'unfulfilled'
    check (fulfillment_status in ('unfulfilled', 'partially_fulfilled', 'fulfilled', 'returned', 'partially_returned')),
  currency char(3) not null default 'BDT',
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  shipping_minor bigint not null default 0 check (shipping_minor >= 0),
  vat_minor bigint not null default 0 check (vat_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  shipping_address jsonb not null default '{}'::jsonb,
  billing_address jsonb,
  notes text,
  placed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  sku text not null,
  variant_title text not null default '',
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  qty int not null check (qty > 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.payment_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  method text not null check (method in ('cod', 'bkash', 'nagad', 'card', 'bank_transfer')),
  status text not null default 'pending'
    check (status in ('pending', 'authorized', 'paid', 'failed', 'refunded', 'voided')),
  amount_minor bigint not null check (amount_minor >= 0),
  provider_ref text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  scope text not null default 'checkout',
  user_id uuid references public.profiles (id) on delete set null,
  request_hash text,
  response jsonb,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'failed')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shipping & fulfilment (6)
-- ---------------------------------------------------------------------------

create table public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  division text,
  districts text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shipping_methods (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.shipping_zones (id) on delete cascade,
  code text not null,
  name text not null,
  base_rate_minor bigint check (base_rate_minor is null or base_rate_minor >= 0),
  per_kg_minor bigint check (per_kg_minor is null or per_kg_minor >= 0),
  free_threshold_minor bigint check (free_threshold_minor is null or free_threshold_minor >= 0),
  eta_text text,
  settings jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (zone_id, code)
);

create table public.carriers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  tracking_url_template text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  carrier_id uuid references public.carriers (id) on delete set null,
  status text not null default 'label_created'
    check (status in ('label_created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'delayed', 'exception', 'returned_to_sender')),
  tracking_number text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shipment_items (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete cascade,
  qty int not null check (qty > 0),
  unique (shipment_id, order_item_id)
);

create table public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  status text not null,
  description text,
  location text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Returns & refunds (4)
-- ---------------------------------------------------------------------------

create table public.return_reasons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  requires_evidence boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.returns (
  id uuid primary key default gen_random_uuid(),
  rma_number text not null unique,
  order_id uuid not null references public.orders (id) on delete cascade,
  customer_id uuid references public.profiles (id) on delete set null,
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'label_issued', 'in_transit', 'received', 'inspected', 'refund_pending', 'refunded', 'exchanged', 'closed')),
  reason_id uuid references public.return_reasons (id) on delete set null,
  policy_version text,
  note text,
  requested_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  qty int not null check (qty > 0),
  condition text,
  resolution text check (resolution in ('refund', 'exchange', 'store_credit')),
  created_at timestamptz not null default now(),
  unique (return_id, order_item_id)
);

create table public.refund_records (
  id uuid primary key default gen_random_uuid(),
  return_id uuid references public.returns (id) on delete set null,
  order_id uuid not null references public.orders (id) on delete cascade,
  amount_minor bigint not null check (amount_minor >= 0),
  method text,
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed', 'cancelled')),
  provider_ref text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reviews & Q&A (4)
-- ---------------------------------------------------------------------------

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  order_item_id uuid references public.order_items (id) on delete set null,
  rating int not null check (rating between 1 and 5),
  title text,
  body text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'flagged')),
  image_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.review_votes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  is_helpful boolean not null default true,
  created_at timestamptz not null default now(),
  unique (review_id, user_id)
);

create table public.product_questions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table public.product_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.product_questions (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Support & content (5)
-- ---------------------------------------------------------------------------

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid references public.profiles (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  return_id uuid references public.returns (id) on delete set null,
  subject text not null,
  status text not null default 'open'
    check (status in ('open', 'pending_customer', 'pending_internal', 'escalated', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null,
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.cms_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  body_md text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  seo_title text,
  seo_description text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image_path text,
  link_url text,
  placement text not null default 'home',
  sort_order int not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer_md text not null default '',
  category text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- AI (5)
-- ---------------------------------------------------------------------------

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  surface text not null check (surface in ('storefront', 'account', 'admin')),
  user_id uuid references public.profiles (id) on delete set null,
  guest_token text,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  product_ids uuid[] not null default '{}',
  action jsonb,
  tokens int,
  created_at timestamptz not null default now()
);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.ai_conversations (id) on delete set null,
  surface text not null,
  request_tokens int not null default 0 check (request_tokens >= 0),
  response_tokens int not null default 0 check (response_tokens >= 0),
  latency_ms int,
  status text not null default 'ok',
  created_at timestamptz not null default now()
);

create table public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.ai_messages (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  helpful boolean not null,
  comment text,
  created_at timestamptz not null default now()
);

create table public.ai_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  surface text not null,
  version text not null,
  prompt text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (surface, version)
);

-- ---------------------------------------------------------------------------
-- System (5)
-- ---------------------------------------------------------------------------

create table public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  aggregate_type text not null,
  aggregate_id uuid,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'dispatched', 'failed')),
  attempts int not null default 0,
  available_at timestamptz not null default now(),
  dispatched_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  channel text not null default 'email' check (channel in ('email', 'sms', 'in_app')),
  template_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'read')),
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notification_preferences (
  user_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('email', 'sms', 'in_app')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, channel)
);

create table public.settings (
  key text primary key,
  value jsonb,
  description text,
  is_public boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0 check (count >= 0),
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- Indexes (§7.4 minimum, plus foreign-key support)
-- ---------------------------------------------------------------------------

create index products_status_category_idx on public.products (status, category_id);
create index products_name_trgm_idx on public.products using gin (name gin_trgm_ops);
create index products_search_idx on public.products using gin (search_vector);
create unique index products_slug_active_idx on public.products (slug) where deleted_at is null;

create index product_variants_product_idx on public.product_variants (product_id);
create index product_images_product_idx on public.product_images (product_id, sort_order);
create index product_ingredients_ingredient_idx on public.product_ingredients (ingredient_id);
create index product_skin_types_skin_idx on public.product_skin_types (skin_type_id);
create index product_concerns_concern_idx on public.product_concerns (concern_id);

create index inventory_levels_variant_idx on public.inventory_levels (variant_id);
create index inventory_levels_warehouse_idx on public.inventory_levels (warehouse_id);
create index inventory_movements_variant_idx on public.inventory_movements (variant_id, created_at desc);
create index inventory_movements_ref_idx on public.inventory_movements (ref_type, ref_id);

create index cart_items_cart_idx on public.cart_items (cart_id);
create index carts_user_idx on public.carts (user_id) where status = 'active';
create index wishlist_items_product_idx on public.wishlist_items (product_id);
create index routine_items_routine_idx on public.routine_items (routine_id);
create index skin_quiz_user_idx on public.skin_quiz_responses (user_id, created_at desc);

create index orders_customer_placed_idx on public.orders (customer_id, placed_at desc);
create index orders_status_idx on public.orders (status, payment_status, fulfillment_status);
create index orders_created_idx on public.orders (created_at desc);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at desc);
create index payment_records_order_idx on public.payment_records (order_id);
create index idempotency_expires_idx on public.idempotency_keys (expires_at);

create index shipments_order_idx on public.shipments (order_id);
create index shipment_items_shipment_idx on public.shipment_items (shipment_id);
create index tracking_events_shipment_idx on public.tracking_events (shipment_id, occurred_at desc);
create index shipping_methods_zone_idx on public.shipping_methods (zone_id);

create index returns_status_idx on public.returns (status);
create index returns_customer_idx on public.returns (customer_id, created_at desc);
create index return_items_return_idx on public.return_items (return_id);
create index refund_records_order_idx on public.refund_records (order_id);

create index reviews_product_status_idx on public.reviews (product_id, status);
create index reviews_user_idx on public.reviews (user_id, created_at desc);
create index product_questions_product_idx on public.product_questions (product_id, status);
create index product_answers_question_idx on public.product_answers (question_id, status);

create index support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index support_tickets_status_idx on public.support_tickets (status, created_at desc);
create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);
create index cms_pages_status_idx on public.cms_pages (status) where deleted_at is null;

create index ai_conversations_user_idx on public.ai_conversations (user_id, created_at desc);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);
create index ai_usage_surface_idx on public.ai_usage (surface, created_at desc);

create index outbox_status_idx on public.outbox_events (status, available_at);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'skin_types', 'skin_concerns', 'customer_skin_profiles', 'staff_profiles',
    'roles', 'addresses', 'categories', 'brands', 'products', 'product_variants',
    'ingredients', 'warehouses', 'inventory_levels', 'carts', 'cart_items', 'routines',
    'orders', 'order_items', 'payment_records', 'shipping_zones', 'shipping_methods',
    'carriers', 'shipments', 'returns', 'refund_records', 'reviews', 'support_tickets',
    'cms_pages', 'banners', 'faqs', 'ai_conversations'
  ]
  loop
    execute format(
      'create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auth integration: create a profile for every Supabase Auth user
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Authorization helpers used by RLS and the service layer.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.staff_profiles sp on sp.user_id = ur.user_id
    where ur.user_id = auth.uid()
      and r.is_enabled
      and sp.status = 'active'
  );
$$;

create or replace function public.has_permission(permission_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id and r.is_enabled
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.id = rp.permission_id
    join public.staff_profiles sp on sp.user_id = ur.user_id and sp.status = 'active'
    where ur.user_id = auth.uid()
      and p.key = permission_key
  );
$$;

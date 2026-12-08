-- GlowCare Phase 2 — Row Level Security (Requirements v1.1 §7.5)
-- Model: RLS is enabled on every public table. Anonymous and customer access is
-- explicit; staff never touch tables from the browser (service role + permission
-- checks in Server Actions); everything else denies by default.
--
-- Guest carts are inserted server-side with the service role, keyed by an
-- httpOnly token, because a guest has no JWT claim for RLS to scope on.

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'skin_types', 'skin_concerns', 'customer_skin_profiles', 'staff_profiles',
    'roles', 'permissions', 'role_permissions', 'user_roles', 'addresses', 'audit_logs',
    'categories', 'brands', 'products', 'product_variants', 'product_images', 'tags',
    'product_tags', 'ingredients', 'product_ingredients', 'product_skin_types',
    'product_concerns', 'warehouses', 'inventory_levels', 'inventory_movements',
    'carts', 'cart_items', 'wishlist_items', 'routines', 'routine_items',
    'skin_quiz_responses', 'orders', 'order_items', 'order_status_history',
    'payment_records', 'idempotency_keys', 'shipping_zones', 'shipping_methods',
    'carriers', 'shipments', 'shipment_items', 'tracking_events', 'return_reasons',
    'returns', 'return_items', 'refund_records', 'reviews', 'review_votes',
    'product_questions', 'product_answers', 'support_tickets', 'ticket_messages',
    'cms_pages', 'banners', 'faqs', 'ai_conversations', 'ai_messages', 'ai_usage',
    'ai_feedback', 'ai_prompt_versions', 'outbox_events', 'notifications',
    'notification_preferences', 'settings', 'rate_limits'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges (RLS narrows these; it never expands them)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select on
  public.categories, public.brands, public.products, public.product_variants,
  public.product_images, public.tags, public.product_tags, public.ingredients,
  public.product_ingredients, public.product_skin_types, public.product_concerns,
  public.skin_types, public.skin_concerns, public.cms_pages, public.faqs,
  public.banners, public.reviews, public.product_questions, public.product_answers,
  public.settings
to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant update (full_name, phone, locale, avatar_path) on public.profiles to authenticated;

grant select, insert, update, delete on
  public.customer_skin_profiles, public.addresses, public.wishlist_items,
  public.routines, public.routine_items, public.carts, public.cart_items,
  public.skin_quiz_responses, public.review_votes, public.notification_preferences
to authenticated;

grant select on
  public.orders, public.order_items, public.order_status_history, public.payment_records,
  public.shipments, public.shipment_items, public.tracking_events, public.returns,
  public.return_items, public.refund_records
to authenticated;

grant select, insert on public.support_tickets to authenticated;
grant select, insert on public.ticket_messages to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.ai_conversations, public.ai_messages to authenticated;
grant insert on public.ai_feedback to authenticated;

grant insert (product_id, user_id, order_item_id, rating, title, body, status, image_paths)
  on public.reviews to authenticated;
grant insert (product_id, user_id, body) on public.product_questions to authenticated;

-- ---------------------------------------------------------------------------
-- Anonymous + customer catalogue reads
-- ---------------------------------------------------------------------------

create policy products_public_read on public.products
  for select to anon, authenticated
  using (status = 'active' and deleted_at is null);

create policy product_variants_public_read on public.product_variants
  for select to anon, authenticated
  using (
    status = 'active'
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy categories_public_read on public.categories
  for select to anon, authenticated
  using (is_active and deleted_at is null);

create policy brands_public_read on public.brands
  for select to anon, authenticated
  using (is_active and deleted_at is null);

create policy ingredients_public_read on public.ingredients
  for select to anon, authenticated
  using (is_active);

create policy skin_types_public_read on public.skin_types
  for select to anon, authenticated
  using (true);

create policy skin_concerns_public_read on public.skin_concerns
  for select to anon, authenticated
  using (true);

create policy tags_public_read on public.tags
  for select to anon, authenticated
  using (true);

create policy product_tags_public_read on public.product_tags
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy product_ingredients_public_read on public.product_ingredients
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy product_skin_types_public_read on public.product_skin_types
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy product_concerns_public_read on public.product_concerns
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

create policy cms_pages_public_read on public.cms_pages
  for select to anon, authenticated
  using (status = 'published' and deleted_at is null);

create policy faqs_public_read on public.faqs
  for select to anon, authenticated
  using (is_active);

create policy banners_public_read on public.banners
  for select to anon, authenticated
  using (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );

create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (status = 'approved');

create policy questions_public_read on public.product_questions
  for select to anon, authenticated
  using (status = 'approved');

create policy answers_public_read on public.product_answers
  for select to anon, authenticated
  using (status = 'approved');

-- Only settings explicitly marked public are readable (no commercial rates).
create policy settings_public_read on public.settings
  for select to anon, authenticated
  using (is_public);

-- ---------------------------------------------------------------------------
-- Customer-owned rows
-- ---------------------------------------------------------------------------

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy customer_skin_profiles_own on public.customer_skin_profiles
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy addresses_own on public.addresses
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy wishlist_own on public.wishlist_items
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy routines_own on public.routines
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy routine_items_own on public.routine_items
  for all to authenticated
  using (exists (select 1 from public.routines r where r.id = routine_id and r.user_id = auth.uid()))
  with check (exists (select 1 from public.routines r where r.id = routine_id and r.user_id = auth.uid()));

create policy skin_quiz_own on public.skin_quiz_responses
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy carts_own on public.carts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy cart_items_own on public.cart_items
  for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));

create policy orders_select_own on public.orders
  for select to authenticated using (customer_id = auth.uid());

create policy order_items_select_own on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy order_history_select_own on public.order_status_history
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy payments_select_own on public.payment_records
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy shipments_select_own on public.shipments
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy shipment_items_select_own on public.shipment_items
  for select to authenticated
  using (
    exists (
      select 1 from public.shipments s
      join public.orders o on o.id = s.order_id
      where s.id = shipment_id and o.customer_id = auth.uid()
    )
  );

create policy tracking_events_select_own on public.tracking_events
  for select to authenticated
  using (
    exists (
      select 1 from public.shipments s
      join public.orders o on o.id = s.order_id
      where s.id = shipment_id and o.customer_id = auth.uid()
    )
  );

create policy returns_select_own on public.returns
  for select to authenticated using (customer_id = auth.uid());

create policy return_items_select_own on public.return_items
  for select to authenticated
  using (exists (select 1 from public.returns r where r.id = return_id and r.customer_id = auth.uid()));

create policy refunds_select_own on public.refund_records
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy tickets_select_own on public.support_tickets
  for select to authenticated using (user_id = auth.uid());
create policy tickets_insert_own on public.support_tickets
  for insert to authenticated with check (user_id = auth.uid() and status = 'open');

create policy ticket_messages_select_own on public.ticket_messages
  for select to authenticated
  using (
    not is_internal
    and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
  );
create policy ticket_messages_insert_own on public.ticket_messages
  for insert to authenticated
  with check (
    not is_internal
    and author_id = auth.uid()
    and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
  );

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notification_preferences_own on public.notification_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Verified-purchase reviews only; moderation sets status to approved.
create policy reviews_insert_verified on public.reviews
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and order_item_id is not null
    and exists (
      select 1
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = order_item_id
        and o.customer_id = auth.uid()
        and o.status in ('delivered', 'completed')
    )
  );

create policy review_votes_own on public.review_votes
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy questions_insert_own on public.product_questions
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');

create policy ai_conversations_select_own on public.ai_conversations
  for select to authenticated using (user_id = auth.uid());

create policy ai_messages_select_own on public.ai_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

create policy ai_feedback_insert_own on public.ai_feedback
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.ai_messages m
      join public.ai_conversations c on c.id = m.conversation_id
      where m.id = message_id and c.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- Deliberately no policies (service role only):
--   staff_profiles, roles, permissions, role_permissions, user_roles, audit_logs,
--   warehouses, inventory_levels, inventory_movements, idempotency_keys,
--   shipping_zones, shipping_methods, carriers, return_reasons,
--   ai_usage, ai_prompt_versions, outbox_events, rate_limits.
-- Staff surfaces read/write these through Server Actions after an explicit
-- has_permission() check, which also writes an audit_logs row.
-- ---------------------------------------------------------------------------

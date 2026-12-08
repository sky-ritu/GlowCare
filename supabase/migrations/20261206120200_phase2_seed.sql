-- GlowCare Phase 2 — seed v1 (Requirements v1.1 §14, phase 2 scope)
-- Idempotent and deterministic: safe to re-run, never overwrites later admin edits
-- because every insert is ON CONFLICT DO NOTHING. Catalogue values come from the
-- client-approved prototype (12 products, one default variant each, 20 ingredients,
-- 5 skin types, 8 categories of which 7 are populated).

-- ---------------------------------------------------------------------------
-- Roles & permissions (D8: three enabled roles, four defined and assignable later)
-- ---------------------------------------------------------------------------

insert into public.roles (key, name, description, is_enabled) values
  ('super_admin', 'Super admin', 'Full access to every admin surface', true),
  ('catalog_manager', 'Catalog manager', 'Products, variants, media, inventory, categories', true),
  ('support_agent', 'Support agent', 'Orders read, returns, tickets, customer lookups', true),
  ('operations_manager', 'Operations manager', 'Fulfilment, shipments and inventory (assigned later)', false),
  ('finance_manager', 'Finance manager', 'Payments, refunds and reports (assigned later)', false),
  ('content_editor', 'Content editor', 'CMS pages, banners and FAQs (assigned later)', false),
  ('analyst', 'Analyst', 'Read-only reporting (assigned later)', false)
on conflict (key) do nothing;

insert into public.permissions (key, description) values
  ('catalogue.read', 'View catalogue records in admin'),
  ('catalogue.write', 'Create and edit products, variants, categories and media'),
  ('inventory.write', 'Adjust stock and record movements'),
  ('orders.read', 'View orders and customer details'),
  ('orders.write', 'Change order and fulfilment state'),
  ('returns.write', 'Process returns and refunds'),
  ('customers.read', 'View customer profiles and addresses'),
  ('support.write', 'Reply to tickets and moderate reviews'),
  ('content.write', 'Edit CMS pages, banners and FAQs'),
  ('reports.read', 'View sales, inventory and customer reports'),
  ('staff.manage', 'Invite staff and assign roles'),
  ('settings.write', 'Change store configuration'),
  ('audit.read', 'Read the audit log'),
  ('ai.manage', 'Manage AI prompt versions and review usage')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on true
where (r.key = 'super_admin')
   or (r.key = 'catalog_manager' and p.key in ('catalogue.read', 'catalogue.write', 'inventory.write', 'reports.read'))
   or (r.key = 'support_agent' and p.key in ('orders.read', 'returns.write', 'customers.read', 'support.write'))
   or (r.key = 'operations_manager' and p.key in ('orders.read', 'orders.write', 'inventory.write'))
   or (r.key = 'finance_manager' and p.key in ('orders.read', 'returns.write', 'reports.read'))
   or (r.key = 'content_editor' and p.key in ('content.write', 'catalogue.read'))
   or (r.key = 'analyst' and p.key in ('reports.read', 'orders.read', 'catalogue.read'))
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Settings: commercial values stay unset/null (D1, D3, D4) — never literals in code
-- ---------------------------------------------------------------------------

insert into public.settings (key, value, description, is_public) values
  ('store.currency', '"BDT"'::jsonb, 'Storefront currency', true),
  ('store.country', '"BD"'::jsonb, 'Operating country', true),
  ('store.locale', '"en"'::jsonb, 'Content locale (bn-BD later)', true),
  ('vat.enabled', 'false'::jsonb, 'VAT disabled until the rate is verified', false),
  ('vat.rate', 'null'::jsonb, 'VAT percentage; null while disabled', false),
  ('shipping.free_shipping_threshold_minor', 'null'::jsonb, 'Free-shipping threshold in poisha; unset', false),
  ('returns.window_days', 'null'::jsonb, 'Return window in days; unset', false),
  ('payments.simulated_mode', '"auto_paid"'::jsonb, 'Simulated payment outcome for demos', false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Catalogue: 8 categories (Exfoliator populated later), one brand
-- ---------------------------------------------------------------------------

insert into public.categories (slug, name, description, path, sort_order, is_active) values
  ('cleanser', 'Cleansers', 'Gentle daily cleansing for every skin type', 'cleanser', 1, true),
  ('toner', 'Toners', 'Hydrating layers that prep skin for what follows', 'toner', 2, true),
  ('serum', 'Serums', 'Targeted treatments for tone, texture and hydration', 'serum', 3, true),
  ('moisturizer', 'Moisturizers', 'Barrier-supporting creams and gels', 'moisturizer', 4, true),
  ('sunscreen', 'Sunscreens', 'Everyday mineral protection', 'sunscreen', 5, true),
  ('eye-care', 'Eye Care', 'Cushioned care for the eye area', 'eye-care', 6, true),
  ('face-mask', 'Face Masks', 'Weekly comfort and extra care', 'face-mask', 7, true),
  ('exfoliator', 'Exfoliators', 'Resurfacing treatments', 'exfoliator', 8, true)
on conflict (slug) do nothing;

insert into public.brands (slug, name, description, is_active) values
  ('glowcare', 'GlowCare', 'Thoughtful botanical skincare, made personal.', true)
on conflict (slug) do nothing;

insert into public.skin_types (slug, name, description, sort_order) values
  ('oily', 'Oily', 'Shine and visible pores, often by midday', 1),
  ('dry', 'Dry', 'Tightness or flaking, especially after cleansing', 2),
  ('combination', 'Combination', 'Oily in the T-zone, drier on the cheeks', 3),
  ('sensitive', 'Sensitive', 'Reacts easily to new products or fragrance', 4),
  ('normal', 'Normal', 'Balanced, comfortable and rarely reactive', 5)
on conflict (slug) do nothing;

-- Six canonical concerns: the prototype's eight pills collapse onto these values
-- (e.g. "Acne & breakouts" and "Blackheads & whiteheads" map to Breakouts/Blackheads).
insert into public.skin_concerns (slug, name, description, sort_order) values
  ('dehydration', 'Dehydration', 'Tightness, dullness or fine lines from water loss', 1),
  ('uneven-tone', 'Uneven tone', 'Dark spots, post-blemish marks or uneven colour', 2),
  ('breakouts', 'Breakouts', 'Congestion, spots and blemish-prone skin', 3),
  ('barrier-care', 'Barrier care', 'Redness or reactivity from a stressed barrier', 4),
  ('fine-lines', 'Fine lines', 'Early textural lines and loss of bounce', 5),
  ('blackheads', 'Blackheads', 'Visible congestion around the nose and chin', 6)
on conflict (slug) do nothing;

insert into public.ingredients (slug, name, inci_name, description, benefits) values
  ('oat-extract', 'Oat extract', 'Avena Sativa Kernel Extract', 'Soothing botanical for reactive skin', '{Soothing,Barrier support}'),
  ('ceramides', 'Ceramides', 'Ceramide NP', 'Skin-identical lipids that support the barrier', '{Barrier support,Hydration}'),
  ('glycerin', 'Glycerin', 'Glycerin', 'Humectant that draws water into the skin', '{Hydration}'),
  ('panthenol', 'Panthenol', 'Panthenol', 'Pro-vitamin B5 that comforts dry skin', '{Soothing,Hydration}'),
  ('hyaluronic-acid', 'Hyaluronic acid', 'Sodium Hyaluronate', 'Holds water for a plumped, hydrated feel', '{Hydration}'),
  ('green-tea', 'Green tea', 'Camellia Sinensis Leaf Extract', 'Antioxidant-rich botanical', '{Antioxidant,Soothing}'),
  ('niacinamide', 'Niacinamide', 'Niacinamide', 'Supports tone and a balanced-looking complexion', '{Tone,Balance}'),
  ('zinc-pca', 'Zinc PCA', 'Zinc PCA', 'Helps manage excess shine', '{Oil control}'),
  ('squalane', 'Squalane', 'Squalane', 'Lightweight emollient with a soft finish', '{Moisture}'),
  ('zinc-oxide', 'Zinc oxide', 'Zinc Oxide', 'Mineral UV filter', '{UV protection}'),
  ('vitamin-e', 'Vitamin E', 'Tocopherol', 'Antioxidant that pairs with vitamin C', '{Antioxidant}'),
  ('lactic-acid', 'Lactic acid', 'Lactic Acid', 'Gentle alpha-hydroxy acid for surface renewal', '{Exfoliation}'),
  ('rose-water', 'Rose water', 'Rosa Damascena Flower Water', 'Light, refreshing floral water', '{Soothing}'),
  ('aloe', 'Aloe', 'Aloe Barbadensis Leaf Juice', 'Cooling, water-rich botanical', '{Soothing,Hydration}'),
  ('vitamin-c', 'Vitamin C', 'Ascorbic Acid', 'Antioxidant for a brighter-looking tone', '{Antioxidant,Tone}'),
  ('ferulic-acid', 'Ferulic acid', 'Ferulic Acid', 'Antioxidant stabiliser for vitamin C', '{Antioxidant}'),
  ('allantoin', 'Allantoin', 'Allantoin', 'Comforting agent for a soft after-feel', '{Soothing}'),
  ('peptides', 'Peptides', 'Palmitoyl Tripeptide-1', 'Signal peptides for a firmer feel', '{Firming}'),
  ('caffeine', 'Caffeine', 'Caffeine', 'Awakening agent for the eye area', '{De-puffing}'),
  ('honey', 'Honey', 'Mel', 'Humectant with a rich, comforting texture', '{Hydration,Soothing}')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Products & default variants (prototype catalogue, BDT prices stored in poisha)
-- ---------------------------------------------------------------------------

insert into public.products
  (slug, name, category_id, brand_id, short_desc, description, how_to_use, ingredients_text, status, rating_avg, rating_count, published_at)
select
  v.slug, v.name, c.id, b.id, v.short_desc, v.description, v.how_to_use, v.ingredients_text,
  'active', v.rating, v.review_count, now()
from (values
  ('cloud-milk-cleanser', 'Cloud Milk Cleanser', 'cleanser',
   'A cushiony, low-foam cleanser that lifts away the day while leaving skin feeling soft and comfortable.',
   'A cushiony, low-foam cleanser that lifts away the day while leaving skin feeling soft and comfortable.',
   'Massage onto damp skin morning and evening, then rinse with lukewarm water.',
   'Oat extract, Ceramides, Glycerin', 4.9::numeric, 128),
  ('dewdrop-hydrating-toner', 'Dewdrop Hydrating Toner', 'toner',
   'A light, comforting layer of hydration to prep skin for the rest of your routine.',
   'A light, comforting layer of hydration to prep skin for the rest of your routine.',
   'Press a few drops into clean skin after cleansing, before serum.',
   'Panthenol, Hyaluronic acid, Green tea', 4.8::numeric, 86),
  ('daily-balance-serum', 'Daily Balance Serum', 'serum',
   'A featherweight daily serum with niacinamide and green tea for a balanced-looking complexion.',
   'A featherweight daily serum with niacinamide and green tea for a balanced-looking complexion.',
   'Apply two to three drops to clean skin, morning and evening, before moisturiser.',
   'Niacinamide, Zinc PCA, Green tea', 4.9::numeric, 214),
  ('ceramide-comfort-cream', 'Ceramide Comfort Cream', 'moisturizer',
   'A velvety moisturizer with ceramides and squalane for a soft, nourished skin feel.',
   'A velvety moisturizer with ceramides and squalane for a soft, nourished skin feel.',
   'Smooth over the face and neck as the last step of your evening routine.',
   'Ceramides, Squalane, Oat extract', 4.8::numeric, 173),
  ('mineral-veil-spf-30', 'Mineral Veil SPF 30', 'sunscreen',
   'A comfortable mineral sunscreen with a soft, natural finish for everyday wear.',
   'A comfortable mineral sunscreen with a soft, natural finish for everyday wear.',
   'Apply generously as the final morning step and reapply through the day.',
   'Zinc oxide, Squalane, Vitamin E', 4.7::numeric, 96),
  ('soft-reset-exfoliating-serum', 'Soft Reset Exfoliating Serum', 'serum',
   'A gentle-feeling leave-on exfoliating serum. Introduce gradually and follow with daytime sun protection.',
   'A gentle-feeling leave-on exfoliating serum. Introduce gradually and follow with daytime sun protection.',
   'Use two or three evenings a week on clean skin; always follow with sunscreen the next morning.',
   'Lactic acid, Green tea, Glycerin', 4.6::numeric, 74),
  ('petal-water-essence', 'Petal Water Essence', 'toner',
   'A refreshing essence with a delicate, water-light texture for a dewy finish.',
   'A refreshing essence with a delicate, water-light texture for a dewy finish.',
   'Pat into clean skin after cleansing, morning and evening.',
   'Rose water, Panthenol, Glycerin', 4.8::numeric, 101),
  ('cloudlight-gel-cream', 'Cloudlight Gel Cream', 'moisturizer',
   'A breathable gel-cream that gives lightweight hydration without a heavy finish.',
   'A breathable gel-cream that gives lightweight hydration without a heavy finish.',
   'Apply to the face and neck morning and evening after serum.',
   'Hyaluronic acid, Aloe, Squalane', 4.7::numeric, 118),
  ('bright-morning-c-serum', 'Bright Morning C Serum', 'serum',
   'A morning antioxidant serum designed to complement a consistent sun-care routine.',
   'A morning antioxidant serum designed to complement a consistent sun-care routine.',
   'Apply in the morning before moisturiser and sunscreen.',
   'Vitamin C, Vitamin E, Ferulic acid', 4.8::numeric, 89),
  ('calm-water-gel-cleanser', 'Calm Water Gel Cleanser', 'cleanser',
   'A fresh, gentle gel cleanser that rinses clean without a tight after-feel.',
   'A fresh, gentle gel cleanser that rinses clean without a tight after-feel.',
   'Massage onto damp skin morning and evening, then rinse thoroughly.',
   'Green tea, Glycerin, Allantoin', 4.6::numeric, 65),
  ('silk-veil-eye-cream', 'Silk Veil Eye Cream', 'eye-care',
   'A silky eye-area moisturizer with peptides and squalane for a smooth, cushioned feel.',
   'A silky eye-area moisturizer with peptides and squalane for a smooth, cushioned feel.',
   'Tap a small amount around the orbital bone morning and evening.',
   'Peptides, Squalane, Caffeine', 4.7::numeric, 54),
  ('sunday-cloud-mask', 'Sunday Cloud Mask', 'face-mask',
   'A comforting rinse-off mask for an easy, at-home moment of extra care.',
   'A comforting rinse-off mask for an easy, at-home moment of extra care.',
   'Apply an even layer to clean skin, leave for ten minutes, then rinse.',
   'Oat extract, Honey, Panthenol', 4.8::numeric, 77)
) as v(slug, name, category_slug, short_desc, description, how_to_use, ingredients_text, rating, review_count)
join public.categories c on c.slug = v.category_slug
join public.brands b on b.slug = 'glowcare'
on conflict (slug) do nothing;

insert into public.product_variants (product_id, sku, title, size_ml, price_minor, is_default, status)
select p.id, v.sku, v.title, v.size_ml, v.price_minor, true, 'active'
from (values
  ('cloud-milk-cleanser', 'GC-CLE-001', '150 ml', 150, 288000::bigint),
  ('dewdrop-hydrating-toner', 'GC-TON-002', '180 ml', 180, 336000::bigint),
  ('daily-balance-serum', 'GC-SER-003', '30 ml', 30, 456000::bigint),
  ('ceramide-comfort-cream', 'GC-MOI-004', '50 ml', 50, 432000::bigint),
  ('mineral-veil-spf-30', 'GC-SUN-005', '50 ml', 50, 384000::bigint),
  ('soft-reset-exfoliating-serum', 'GC-SER-006', '30 ml', 30, 408000::bigint),
  ('petal-water-essence', 'GC-TON-007', '150 ml', 150, 312000::bigint),
  ('cloudlight-gel-cream', 'GC-MOI-008', '50 ml', 50, 372000::bigint),
  ('bright-morning-c-serum', 'GC-SER-009', '30 ml', 30, 504000::bigint),
  ('calm-water-gel-cleanser', 'GC-CLE-010', '150 ml', 150, 264000::bigint),
  ('silk-veil-eye-cream', 'GC-EYE-011', '15 ml', 15, 348000::bigint),
  ('sunday-cloud-mask', 'GC-MAS-012', '75 ml', 75, 324000::bigint)
) as v(slug, sku, title, size_ml, price_minor)
join public.products p on p.slug = v.slug
on conflict (sku) do nothing;

-- Skin types per product
insert into public.product_skin_types (product_id, skin_type_id)
select p.id, s.id
from (values
  ('cloud-milk-cleanser', 'sensitive'), ('cloud-milk-cleanser', 'dry'), ('cloud-milk-cleanser', 'combination'),
  ('dewdrop-hydrating-toner', 'dry'), ('dewdrop-hydrating-toner', 'sensitive'), ('dewdrop-hydrating-toner', 'normal'),
  ('daily-balance-serum', 'oily'), ('daily-balance-serum', 'combination'), ('daily-balance-serum', 'normal'),
  ('ceramide-comfort-cream', 'dry'), ('ceramide-comfort-cream', 'sensitive'), ('ceramide-comfort-cream', 'combination'),
  ('mineral-veil-spf-30', 'sensitive'), ('mineral-veil-spf-30', 'dry'), ('mineral-veil-spf-30', 'normal'),
  ('soft-reset-exfoliating-serum', 'oily'), ('soft-reset-exfoliating-serum', 'combination'),
  ('petal-water-essence', 'dry'), ('petal-water-essence', 'sensitive'), ('petal-water-essence', 'normal'),
  ('cloudlight-gel-cream', 'oily'), ('cloudlight-gel-cream', 'combination'), ('cloudlight-gel-cream', 'normal'),
  ('bright-morning-c-serum', 'normal'), ('bright-morning-c-serum', 'dry'), ('bright-morning-c-serum', 'combination'),
  ('calm-water-gel-cleanser', 'oily'), ('calm-water-gel-cleanser', 'sensitive'), ('calm-water-gel-cleanser', 'combination'),
  ('silk-veil-eye-cream', 'normal'), ('silk-veil-eye-cream', 'dry'), ('silk-veil-eye-cream', 'oily'),
  ('silk-veil-eye-cream', 'combination'), ('silk-veil-eye-cream', 'sensitive'),
  ('sunday-cloud-mask', 'dry'), ('sunday-cloud-mask', 'sensitive'), ('sunday-cloud-mask', 'normal')
) as v(product_slug, skin_slug)
join public.products p on p.slug = v.product_slug
join public.skin_types s on s.slug = v.skin_slug
on conflict do nothing;

-- Concerns per product
insert into public.product_concerns (product_id, concern_id)
select p.id, c.id
from (values
  ('cloud-milk-cleanser', 'barrier-care'), ('cloud-milk-cleanser', 'dehydration'),
  ('dewdrop-hydrating-toner', 'dehydration'), ('dewdrop-hydrating-toner', 'barrier-care'),
  ('daily-balance-serum', 'uneven-tone'), ('daily-balance-serum', 'breakouts'),
  ('ceramide-comfort-cream', 'barrier-care'), ('ceramide-comfort-cream', 'fine-lines'),
  ('mineral-veil-spf-30', 'uneven-tone'),
  ('soft-reset-exfoliating-serum', 'blackheads'), ('soft-reset-exfoliating-serum', 'uneven-tone'),
  ('petal-water-essence', 'dehydration'),
  ('cloudlight-gel-cream', 'dehydration'), ('cloudlight-gel-cream', 'barrier-care'),
  ('bright-morning-c-serum', 'uneven-tone'), ('bright-morning-c-serum', 'fine-lines'),
  ('calm-water-gel-cleanser', 'breakouts'), ('calm-water-gel-cleanser', 'barrier-care'),
  ('silk-veil-eye-cream', 'fine-lines'), ('silk-veil-eye-cream', 'dehydration'),
  ('sunday-cloud-mask', 'dehydration'), ('sunday-cloud-mask', 'barrier-care')
) as v(product_slug, concern_slug)
join public.products p on p.slug = v.product_slug
join public.skin_concerns c on c.slug = v.concern_slug
on conflict do nothing;

-- Key ingredients per product
insert into public.product_ingredients (product_id, ingredient_id, is_key, sort_order)
select p.id, i.id, true, v.sort_order
from (values
  ('cloud-milk-cleanser', 'oat-extract', 1), ('cloud-milk-cleanser', 'ceramides', 2), ('cloud-milk-cleanser', 'glycerin', 3),
  ('dewdrop-hydrating-toner', 'panthenol', 1), ('dewdrop-hydrating-toner', 'hyaluronic-acid', 2), ('dewdrop-hydrating-toner', 'green-tea', 3),
  ('daily-balance-serum', 'niacinamide', 1), ('daily-balance-serum', 'zinc-pca', 2), ('daily-balance-serum', 'green-tea', 3),
  ('ceramide-comfort-cream', 'ceramides', 1), ('ceramide-comfort-cream', 'squalane', 2), ('ceramide-comfort-cream', 'oat-extract', 3),
  ('mineral-veil-spf-30', 'zinc-oxide', 1), ('mineral-veil-spf-30', 'squalane', 2), ('mineral-veil-spf-30', 'vitamin-e', 3),
  ('soft-reset-exfoliating-serum', 'lactic-acid', 1), ('soft-reset-exfoliating-serum', 'green-tea', 2), ('soft-reset-exfoliating-serum', 'glycerin', 3),
  ('petal-water-essence', 'rose-water', 1), ('petal-water-essence', 'panthenol', 2), ('petal-water-essence', 'glycerin', 3),
  ('cloudlight-gel-cream', 'hyaluronic-acid', 1), ('cloudlight-gel-cream', 'aloe', 2), ('cloudlight-gel-cream', 'squalane', 3),
  ('bright-morning-c-serum', 'vitamin-c', 1), ('bright-morning-c-serum', 'vitamin-e', 2), ('bright-morning-c-serum', 'ferulic-acid', 3),
  ('calm-water-gel-cleanser', 'green-tea', 1), ('calm-water-gel-cleanser', 'glycerin', 2), ('calm-water-gel-cleanser', 'allantoin', 3),
  ('silk-veil-eye-cream', 'peptides', 1), ('silk-veil-eye-cream', 'squalane', 2), ('silk-veil-eye-cream', 'caffeine', 3),
  ('sunday-cloud-mask', 'oat-extract', 1), ('sunday-cloud-mask', 'honey', 2), ('sunday-cloud-mask', 'panthenol', 3)
) as v(product_slug, ingredient_slug, sort_order)
join public.products p on p.slug = v.product_slug
join public.ingredients i on i.slug = v.ingredient_slug
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Inventory: single default warehouse, opening stock from the prototype
-- ---------------------------------------------------------------------------

insert into public.warehouses (name, division, district, is_default, is_active)
select 'Dhaka Fulfilment', 'Dhaka', 'Dhaka', true, true
where not exists (select 1 from public.warehouses where is_default);

insert into public.inventory_levels (variant_id, warehouse_id, on_hand, reorder_point)
select v.id, w.id, s.stock, 5
from (values
  ('GC-CLE-001', 42), ('GC-TON-002', 27), ('GC-SER-003', 18), ('GC-MOI-004', 9),
  ('GC-SUN-005', 36), ('GC-SER-006', 14), ('GC-TON-007', 31), ('GC-MOI-008', 6),
  ('GC-SER-009', 22), ('GC-CLE-010', 40), ('GC-EYE-011', 19), ('GC-MAS-012', 25)
) as s(sku, stock)
join public.product_variants v on v.sku = s.sku
join public.warehouses w on w.is_default
on conflict (variant_id, warehouse_id) do nothing;

insert into public.inventory_movements (variant_id, warehouse_id, type, qty_delta, reason, ref_type)
select il.variant_id, il.warehouse_id, 'receive', il.on_hand, 'Opening stock (seed)', 'seed'
from public.inventory_levels il
where not exists (
  select 1 from public.inventory_movements m
  where m.variant_id = il.variant_id and m.ref_type = 'seed'
);

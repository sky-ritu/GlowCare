/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import { getCurrentUser, createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export type AdminContext = {
  user: any;
  admin: any;
  staff: { user_id: string; display_name: string; job_title: string | null; status: string };
  roles: string[];
  permissions: string[];
};

export async function getAdminContext(requiredPermission?: string): Promise<AdminContext | null> {
  if (!isSupabaseConfigured()) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data: staff } = await admin
    .from("staff_profiles")
    .select("user_id, display_name, job_title, status")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!staff || staff.status !== "active") return null;

  // Mandatory MFA for staff: enrolled + AAL2 session required.
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = (factors?.totp ?? []).some((f: any) => f.status === "verified");
    if (!verifiedTotp) return null; // not enrolled
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal?.currentLevel !== "aal2") return null;
  }

  const { data: roleRows } = await admin
    .from("user_roles")
    .select("role_id, roles(key, is_enabled)")
    .eq("user_id", user.id);

  const roleIds = (roleRows ?? []).map((r: any) => r.role_id);
  const roles = (roleRows ?? [])
    .map((r: any) => r.roles)
    .filter((r: any) => r?.is_enabled && r?.key)
    .map((r: any) => r.key as string);

  let permissionKeys: string[] = [];
  if (roleIds.length > 0) {
    const { data: rp } = await admin
      .from("role_permissions")
      .select("permission_id, permissions(key)")
      .in("role_id", roleIds);
    permissionKeys = Array.from(
      new Set((rp ?? []).map((r: any) => r.permissions?.key).filter(Boolean)),
    );
  }

  const ctx: AdminContext = { user, admin, staff, roles, permissions: permissionKeys };
  if (requiredPermission && !permissionKeys.includes(requiredPermission)) return null;
  return ctx;
}

export function hasPermission(ctx: AdminContext, key: string): boolean {
  return ctx.permissions.includes(key);
}

export async function writeAudit(
  ctx: AdminContext,
  action: string,
  entityType: string,
  entityId: string | null,
  before: any,
  after: any,
): Promise<boolean> {
  try {
    const { error } = await ctx.admin.from("audit_logs").insert({
      actor_id: ctx.user.id,
      actor_role: ctx.roles.join(","),
      action,
      entity_type: entityType,
      entity_id: entityId,
      before,
      after,
    });
    // Most writes may proceed without an audit row; sensitive actions check this.
    return !error;
  } catch {
    return false;
  }
}

export async function listAdminProducts(params: {
  q?: string;
  status?: string;
  categoryId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}) {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) return { products: [], total: 0, ctx: null };
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = ctx.admin
    .from("products")
    .select(
      "id, slug, name, short_desc, description, status, category_id, brand_id, published_at, created_at, updated_at, specs, " +
        "category:categories(id, slug, name), brand:brands(id, slug, name), " +
        "variants:product_variants(id, sku, title, size_ml, price_minor, compare_at_minor, status, is_default)",
      { count: "exact" },
    )
    .is("deleted_at", null);

  if (params.status && params.status !== "all") q = q.eq("status", params.status);
  if (params.categoryId) q = q.eq("category_id", params.categoryId);
  if (params.q) q = q.ilike("name", `%${params.q}%`);

  if (params.sort === "name") q = q.order("name", { ascending: true });
  else if (params.sort === "updated") q = q.order("updated_at", { ascending: false });
  else q = q.order("created_at", { ascending: false });

  const { data, count, error } = await q.range(from, to);
  if (error) return { products: [], total: 0, ctx };

  // inventory map
  const variantIds = (data ?? []).flatMap((p: any) => (p.variants ?? []).map((v: any) => v.id));
  const stockMap = new Map<string, { onHand: number; reserved: number; reorder: number }>();
  if (variantIds.length > 0) {
    const { data: inv } = await ctx.admin
      .from("inventory_levels")
      .select("variant_id, on_hand, reserved, reorder_point")
      .in("variant_id", variantIds);
    for (const r of inv ?? []) {
      stockMap.set(r.variant_id, { onHand: r.on_hand, reserved: r.reserved, reorder: r.reorder_point });
    }
  }

  const products = (data ?? []).map((p: any) => ({
    ...p,
    variants: (p.variants ?? []).map((v: any) => ({
      ...v,
      stock: stockMap.get(v.id) ?? { onHand: 0, reserved: 0, reorder: 0 },
    })),
  }));

  return { products, total: count ?? 0, ctx };
}

export async function listCategoriesAdmin() {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) return { categories: [], ctx: null };
  const { data } = await ctx.admin
    .from("categories")
    .select("id, slug, name, description, sort_order, is_active, deleted_at, created_at")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });
  return { categories: data ?? [], ctx };
}

export async function listTaxonomy() {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) return { skinTypes: [], concerns: [], ingredients: [], brands: [], ctx: null };
  const [st, sc, ing, br] = await Promise.all([
    ctx.admin.from("skin_types").select("id, slug, name").order("sort_order"),
    ctx.admin.from("skin_concerns").select("id, slug, name").order("sort_order"),
    ctx.admin.from("ingredients").select("id, slug, name, is_active").eq("is_active", true).order("name"),
    ctx.admin.from("brands").select("id, slug, name, is_active").is("deleted_at", null).order("name"),
  ]);
  return {
    skinTypes: st.data ?? [],
    concerns: sc.data ?? [],
    ingredients: ing.data ?? [],
    brands: br.data ?? [],
    ctx,
  };
}

export async function getAdminProduct(id: string) {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) return { product: null, ctx: null };
  const { data: product } = await ctx.admin
    .from("products")
    .select(
      "id, slug, name, short_desc, description, how_to_use, ingredients_text, status, category_id, brand_id, specs, published_at, created_at, updated_at, " +
        "category:categories(id, slug, name), brand:brands(id, slug, name), " +
        "variants:product_variants(id, sku, title, size_ml, price_minor, compare_at_minor, weight_g, status, is_default), " +
        "skin:product_skin_types(skin_type_id, skin_type:skin_types(id, name)), " +
        "concerns:product_concerns(concern_id, concern:skin_concerns(id, name)), " +
        "ingredients:product_ingredients(ingredient_id, is_key, sort_order, ingredient:ingredients(id, name)), " +
        "images:product_images(id, storage_path, alt, sort_order, is_primary)",
    )
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!product) return { product: null, ctx };

  // inventory per variant
  const vIds = (product.variants ?? []).map((v: any) => v.id);
  const invMap = new Map();
  if (vIds.length) {
    const { data: inv } = await ctx.admin
      .from("inventory_levels")
      .select("id, variant_id, warehouse_id, on_hand, reserved, reorder_point")
      .in("variant_id", vIds);
    for (const r of inv ?? []) invMap.set(r.variant_id, r);
  }
  product.variants = (product.variants ?? []).map((v: any) => ({ ...v, inventory: invMap.get(v.id) ?? null }));

  const { data: warehouses } = await ctx.admin.from("warehouses").select("id, name, is_default, is_active").eq("is_active", true);
  product.warehouses = warehouses ?? [];

  return { product, ctx };
}

export async function getAdminDashboard() {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) return null;
  const [products, categories, inventory, movements, orders, returns, tickets] = await Promise.all([
    ctx.admin.from("products").select("id, status, deleted_at").is("deleted_at", null),
    ctx.admin.from("categories").select("id, is_active, deleted_at").is("deleted_at", null),
    ctx.admin.from("inventory_levels").select("variant_id, on_hand, reserved, reorder_point"),
    ctx.admin.from("inventory_movements").select("id", { count: "exact", head: true }),
    ctx.admin.from("orders").select("id, status, total_minor, payment_status"),
    ctx.admin.from("returns").select("id, status").eq("status", "requested"),
    ctx.admin.from("support_tickets").select("id, status").in("status", ["open", "pending_customer", "pending_internal", "escalated"]),
  ]);
  const prod = products.data ?? [];
  const lowStock = (inventory.data ?? []).filter((r: any) => (r.on_hand - r.reserved) <= (r.reorder_point ?? 0)).length;
  const orderList = orders.data ?? [];
  const revenueOrders = orderList.filter((o: any) => o.status !== "cancelled");
  const revenueMinor = revenueOrders.reduce((sum: number, o: any) => sum + (o.total_minor ?? 0), 0);
  return {
    ctx,
    productCounts: {
      total: prod.length,
      active: prod.filter((p: any) => p.status === "active").length,
      draft: prod.filter((p: any) => p.status === "draft").length,
      archived: prod.filter((p: any) => p.status === "archived").length,
    },
    categoryCount: (categories.data ?? []).length,
    inventoryRows: (inventory.data ?? []).length,
    lowStock,
    movementCount: movements.count ?? 0,
    orderCount: orderList.length,
    revenueMinor,
    aovMinor: revenueOrders.length > 0 ? Math.round(revenueMinor / revenueOrders.length) : 0,
    pendingReturns: (returns.data ?? []).length,
    openTickets: (tickets.data ?? []).length,
  };
}

export async function listInventoryAdmin() {
  const ctx = await getAdminContext("inventory.write");
  // allow read with inventory? require catalogue.read at least
  if (!ctx) {
    const c2 = await getAdminContext("catalogue.read");
    if (!c2) return { rows: [], ctx: null };
  }
  const c = ctx ?? (await getAdminContext("catalogue.read"));
  if (!c) return { rows: [], ctx: null };
  const { data: levels } = await c.admin
    .from("inventory_levels")
    .select("id, variant_id, warehouse_id, on_hand, reserved, reorder_point, updated_at, variant:product_variants(id, sku, title, product:products(id, name, slug, status)), warehouse:warehouses(id, name, is_default)")
    .order("updated_at", { ascending: false });
  return { rows: levels ?? [], ctx: c };
}

export async function ensureOrderFulfilmentSeeds(admin: any) {
  const { data: carriers } = await admin.from("carriers").select("id").limit(1);
  if (!carriers || carriers.length === 0) {
    await admin.from("carriers").insert([
      { code: "steadfast", name: "Steadfast", tracking_url_template: "https://steadfast.com.bd/tracking/{tracking_number}", is_active: true },
      { code: "pathao", name: "Pathao Courier", tracking_url_template: "https://pathao.com/tracking/{tracking_number}", is_active: true },
      { code: "redx", name: "RedX", tracking_url_template: "https://redx.com.bd/track/{tracking_number}", is_active: true },
    ]);
  }
  const { data: reasons } = await admin.from("return_reasons").select("id").limit(1);
  if (!reasons || reasons.length === 0) {
    await admin.from("return_reasons").insert([
      { code: "damaged", label: "Damaged or defective", requires_evidence: true, is_active: true },
      { code: "wrong_item", label: "Wrong item received", requires_evidence: true, is_active: true },
      { code: "not_as_described", label: "Not as described", requires_evidence: false, is_active: true },
      { code: "changed_mind", label: "Changed mind", requires_evidence: false, is_active: true },
      { code: "other", label: "Other", requires_evidence: false, is_active: true },
    ]);
  }
}

export function allowedOrderTransitions(status: string): string[] {
  const map: Record<string, string[]> = {
    pending: ["confirmed", "cancelled", "on_hold"],
    confirmed: ["processing", "partially_shipped", "shipped", "cancelled", "on_hold"],
    processing: ["partially_shipped", "shipped", "cancelled", "on_hold"],
    partially_shipped: ["shipped", "delivered", "cancelled"],
    shipped: ["delivered"],
    delivered: ["completed"],
    on_hold: ["pending", "confirmed", "cancelled"],
    cancelled: [],
    returned: [],
    completed: [],
  };
  return map[status] ?? [];
}

export async function listAdminOrders(params: {
  q?: string;
  status?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  contactEmail?: "all" | "missing" | "present";
  dateFrom?: string;
  dateTo?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}) {
  const ctx = await getAdminContext("orders.read");
  if (!ctx) return { orders: [], total: 0, ctx: null };
  await ensureOrderFulfilmentSeeds(ctx.admin);
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let orderIdFilter: string[] | null = null;
  if (params.paymentMethod && params.paymentMethod !== "all") {
    const { data } = await ctx.admin.from("payment_records").select("order_id").eq("method", params.paymentMethod);
    orderIdFilter = Array.from(new Set((data ?? []).map((r: any) => r.order_id)));
    if (orderIdFilter.length === 0) return { orders: [], total: 0, ctx };
  }

  let q = ctx.admin
    .from("orders")
    .select(
      "id, order_number, status, payment_status, fulfillment_status, currency, total_minor, phone, email, customer_id, placed_at, created_at, customer:profiles(id, full_name), payments:payment_records(id, method, status, amount_minor, provider_ref, created_at)",
      { count: "exact" },
    );

  if (orderIdFilter) q = q.in("id", orderIdFilter);
  if (params.status && params.status !== "all") q = q.eq("status", params.status);
  if (params.paymentStatus && params.paymentStatus !== "all") q = q.eq("payment_status", params.paymentStatus);
  if (params.contactEmail === "missing") q = q.is("email", null);
  else if (params.contactEmail === "present") q = q.not("email", "is", null);
  if (params.dateFrom) q = q.gte("placed_at", params.dateFrom);
  if (params.dateTo) q = q.lte("placed_at", params.dateTo);
  if (params.q) {
    const term = `%${params.q}%`;
    q = q.or(`order_number.ilike.${term},email.ilike.${term},phone.ilike.${term}`);
  }
  if (params.sort === "oldest") q = q.order("placed_at", { ascending: true });
  else if (params.sort === "total") q = q.order("total_minor", { ascending: false });
  else if (params.sort === "status") q = q.order("status", { ascending: true });
  else q = q.order("placed_at", { ascending: false });

  const { data, count, error } = await q.range(from, to);
  if (error) return { orders: [], total: 0, ctx };
  return { orders: data ?? [], total: count ?? 0, ctx };
}

export async function getAdminOrder(id: string) {
  const ctx = await getAdminContext("orders.read");
  if (!ctx) return { order: null, ctx: null };
  await ensureOrderFulfilmentSeeds(ctx.admin);
  const { data: order } = await ctx.admin
    .from("orders")
    .select("*, customer:profiles(id, full_name, status)")
    .eq("id", id)
    .maybeSingle();
  if (!order) return { order: null, ctx };
  const [itemsRes, historyRes, paymentsRes, shipmentsRes, returnsRes, outboxRes] = await Promise.all([
    ctx.admin.from("order_items").select("*").eq("order_id", id),
    ctx.admin.from("order_status_history").select("*").eq("order_id", id).order("created_at", { ascending: true }),
    ctx.admin.from("payment_records").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    ctx.admin
      .from("shipments")
      .select("*, carrier:carriers(id, code, name, tracking_url_template), items:shipment_items(*, order_item:order_items(id, product_name, sku, qty))")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    ctx.admin
      .from("returns")
      .select("*, reason:return_reasons(id, code, label), items:return_items(*, order_item:order_items(id, product_name, sku, qty)), refunds:refund_records(*)")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    ctx.admin
      .from("outbox_events")
      .select("id, event_type, status, attempts, max_attempts, available_at, dispatched_at, last_error, created_at, payload")
      .eq("aggregate_type", "order")
      .eq("aggregate_id", id)
      .order("created_at", { ascending: false }),
  ]);

  // Email delivery log for this order's events. `notifications.payload` stores
  // `outbox_event_id`, so the admin can tell a failed send from one that already
  // went out (a retry would be skipped by the dispatcher's duplicate guard).
  const outboxEvents = outboxRes.data ?? [];
  const outboxEventIds = outboxEvents.map((event: any) => event.id).filter(Boolean);
  let emailDeliveries: any[] = [];
  if (outboxEventIds.length > 0) {
    try {
      const { data } = await ctx.admin
        .from("notifications")
        .select("id, status, payload, sent_at, created_at")
        .eq("channel", "email")
        .filter("payload->>outbox_event_id", "in", `(${outboxEventIds.join(",")})`);
      emailDeliveries = data ?? [];
    } catch {
      emailDeliveries = [];
    }
  }

  return {
    order,
    items: itemsRes.data ?? [],
    history: historyRes.data ?? [],
    payments: paymentsRes.data ?? [],
    shipments: shipmentsRes.data ?? [],
    returns: returnsRes.data ?? [],
    outboxEvents,
    emailDeliveries,
    ctx,
  };
}

export async function listCarriersAdmin() {
  const ctx = await getAdminContext("orders.read");
  if (!ctx) return [];
  await ensureOrderFulfilmentSeeds(ctx.admin);
  const { data } = await ctx.admin.from("carriers").select("id, code, name, tracking_url_template, is_active").eq("is_active", true).order("name");
  return data ?? [];
}

export function reportDateBounds(from?: string, to?: string) {
  const start = from ? new Date(`${from}T00:00:00+06:00`) : null;
  const end = to ? new Date(`${to}T00:00:00+06:00`) : null;
  const endExclusive = end ? new Date(end.getTime() + 24 * 60 * 60 * 1000) : null;
  return { start, endExclusive };
}

export async function getAdminReports(ctx: any, from?: string, to?: string) {
  const { start, endExclusive } = reportDateBounds(from, to);
  let q = ctx.admin.from("orders").select("id, order_number, status, payment_status, total_minor, placed_at, created_at");
  if (start) q = q.gte("placed_at", start.toISOString());
  if (endExclusive) q = q.lt("placed_at", endExclusive.toISOString());
  const { data: orders } = await q.order("placed_at", { ascending: true });
  const orderList = orders ?? [];
  const orderIds = orderList.map((o: any) => o.id);

  let items: any[] = [];
  if (orderIds.length > 0) {
    const { data } = await ctx.admin.from("order_items").select("order_id, product_id, product_name, qty, line_total_minor").in("order_id", orderIds);
    items = data ?? [];
  }

  const revenueOrders = orderList.filter((o: any) => o.status !== "cancelled");
  const revenueMinor = revenueOrders.reduce((sum: number, o: any) => sum + (o.total_minor ?? 0), 0);
  const totalOrders = orderList.length;
  const aovMinor = revenueOrders.length > 0 ? Math.round(revenueMinor / revenueOrders.length) : 0;

  const byDay = new Map<string, { orders: number; revenue: number }>();
  for (const o of orderList) {
    const day = new Date(o.placed_at ?? o.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    const entry = byDay.get(day) ?? { orders: 0, revenue: 0 };
    entry.orders += 1;
    if (o.status !== "cancelled") entry.revenue += o.total_minor ?? 0;
    byDay.set(day, entry);
  }
  const salesByDay = Array.from(byDay.entries()).map(([day, v]) => ({ day, ...v })).sort((a, b) => a.day.localeCompare(b.day));

  const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const it of items) {
    const key = it.product_id ?? it.product_name;
    const entry = productMap.get(key) ?? { name: it.product_name, qty: 0, revenue: 0 };
    entry.qty += it.qty ?? 0;
    entry.revenue += it.line_total_minor ?? 0;
    productMap.set(key, entry);
  }
  const productPerformance = Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue);

  const statusCounts = new Map<string, number>();
  const paymentCounts = new Map<string, number>();
  for (const o of orderList) {
    statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
    paymentCounts.set(o.payment_status, (paymentCounts.get(o.payment_status) ?? 0) + 1);
  }

  const { data: levels } = await ctx.admin
    .from("inventory_levels")
    .select("on_hand, reserved, reorder_point, variant:product_variants(id, sku, title, product:products(id, name))");
  const lowStock = (levels ?? []).filter((r: any) => (r.on_hand ?? 0) - (r.reserved ?? 0) <= (r.reorder_point ?? 0));

  let returnsQuery = ctx.admin.from("returns").select("id, status, created_at, refunds:refund_records(amount_minor, status)");
  if (start) returnsQuery = returnsQuery.gte("created_at", start.toISOString());
  if (endExclusive) returnsQuery = returnsQuery.lt("created_at", endExclusive.toISOString());
  const { data: returns } = await returnsQuery;
  const returnList = returns ?? [];
  const refundedAmount = returnList.reduce((sum: number, r: any) => {
    return sum + (r.refunds ?? []).reduce((s: number, rf: any) => s + (rf.status === "processed" ? (rf.amount_minor ?? 0) : 0), 0);
  }, 0);

  return {
    totalOrders,
    revenueMinor,
    aovMinor,
    revenueOrders: revenueOrders.length,
    salesByDay,
    productPerformance,
    statusCounts: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    paymentCounts: Array.from(paymentCounts.entries()).map(([status, count]) => ({ status, count })),
    lowStock,
    returns: {
      total: returnList.length,
      byStatus: Object.entries(returnList.reduce((acc: any, r: any) => { acc[r.status] = (acc[r.status] ?? 0) + 1; return acc; }, {})).map(([status, count]) => ({ status, count })),
      refundedAmount,
    },
  };
}

export async function listReturnReasonsAdmin() {
  const ctx = await getAdminContext("orders.read");
  if (!ctx) return [];
  await ensureOrderFulfilmentSeeds(ctx.admin);
  const { data } = await ctx.admin.from("return_reasons").select("id, code, label, requires_evidence, is_active").eq("is_active", true).order("label");
  return data ?? [];
}

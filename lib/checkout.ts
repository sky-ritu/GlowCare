/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";
import { EMAIL_MAX_LENGTH, resolveCheckoutEmail } from "@/lib/email";
import { tagLiveEventPayload } from "@/lib/mail/origin";
import { z } from "zod";

const DIVISIONS = [
  "Dhaka",
  "Chattogram",
  "Rajshahi",
  "Khulna",
  "Barishal",
  "Sylhet",
  "Rangpur",
  "Mymensingh",
] as const;

export const addressSchema = z.object({
  recipientName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(24),
  // Shape only. The required/format rules live in `lib/email.ts`, which the
  // checkout form runs too, so browser and server cannot drift apart.
  email: z.string().trim().max(EMAIL_MAX_LENGTH).optional().or(z.literal("")),
  division: z.enum(DIVISIONS),
  district: z.string().trim().min(2).max(60),
  area: z.string().trim().max(80).optional().or(z.literal("")),
  line1: z.string().trim().min(10).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  postcode: z.string().trim().max(10).optional().or(z.literal("")),
  label: z.enum(["Home", "Office", "Other"]).optional(),
  saveAddress: z.boolean().optional(),
});

export const checkoutSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().positive() })).min(1),
  address: addressSchema,
  shippingMethodId: z.string().uuid(),
  paymentMethod: z.enum(["cod", "bkash", "nagad", "card", "bank_transfer"]),
  idempotencyKey: z.string().min(8).max(120),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export type ShippingOption = {
  id: string;
  zoneId: string;
  zoneName: string;
  code: string;
  name: string;
  etaText: string | null;
  baseRateMinor: number;
  perKgMinor: number | null;
  freeThresholdMinor: number | null;
  codFeeMinor: number;
  available: boolean;
};

export type VatSettings = { enabled: boolean; rate: number | null };

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("880")) return `+${digits}`;
  if (digits.startsWith("0")) return `+88${digits}`;
  if (digits.startsWith("1")) return `+880${digits}`;
  return raw.trim();
}

function adminClient() {
  return createSupabaseAdminClient();
}

async function ensureShippingSeed(admin: any) {
  const { data: zones } = await admin.from("shipping_zones").select("id").limit(1);
  if (zones && zones.length > 0) return;

  const zoneRows = [
    { name: "Inside Dhaka", division: "Dhaka", districts: ["Dhaka"], is_active: true },
    { name: "Dhaka Suburban", division: "Dhaka", districts: ["Gazipur", "Narayanganj"], is_active: true },
    { name: "Outside Dhaka", division: null, districts: [], is_active: true },
  ];
  const { data: insertedZones } = await admin.from("shipping_zones").insert(zoneRows).select("id, name");
  if (!insertedZones) return;

  const methodSpecs: Record<string, { base: number; eta: string; express?: boolean }> = {
    "Inside Dhaka": { base: 6000, eta: "2-3 business days" },
    "Dhaka Suburban": { base: 8000, eta: "3-5 business days" },
    "Outside Dhaka": { base: 12000, eta: "5-7 business days" },
  };
  const methodRows: any[] = [];
  for (const z of insertedZones) {
    const spec = methodSpecs[z.name] ?? { base: 10000, eta: "5-7 business days" };
    methodRows.push(
      {
        zone_id: z.id,
        code: "standard",
        name: "Standard delivery",
        base_rate_minor: spec.base,
        per_kg_minor: 500,
        free_threshold_minor: null,
        eta_text: spec.eta,
        settings: { cod_fee_minor: 5000 },
        is_active: true,
      },
      {
        zone_id: z.id,
        code: "express",
        name: "Express delivery",
        base_rate_minor: spec.base * 2,
        per_kg_minor: 800,
        free_threshold_minor: null,
        eta_text: "1-2 business days",
        settings: { cod_fee_minor: 5000 },
        is_active: true,
      }
    );
  }
  await admin.from("shipping_methods").insert(methodRows);
}

export async function getVatSettings(): Promise<VatSettings> {
  const admin = adminClient();
  if (!admin) return { enabled: false, rate: null };
  const { data } = await admin
    .from("settings")
    .select("key, value")
    .in("key", ["vat.enabled", "vat.rate"]);
  let enabled = false;
  let rate: number | null = null;
  for (const r of data ?? []) {
    if (r.key === "vat.enabled") enabled = Boolean(r.value);
    if (r.key === "vat.rate") rate = r.value === null ? null : Number(r.value);
  }
  return { enabled, rate };
}

export async function getShippingOptions(input: {
  division: string;
  district: string;
}): Promise<ShippingOption[]> {
  const admin = adminClient();
  if (!admin) return [];
  await ensureShippingSeed(admin);

  const { data: zones } = await admin
    .from("shipping_zones")
    .select("id, name, division, districts, is_active")
    .eq("is_active", true);

  // Prefer specific zones (district/division match) over the catch-all zone.
  const specific: string[] = [];
  const catchAlls: string[] = [];
  for (const z of zones ?? []) {
    const divMatch = z.division && z.division === input.division;
    const distMatch = Array.isArray(z.districts) && z.districts.includes(input.district);
    const catchAll = (!z.division || z.division === null) && (!z.districts || z.districts.length === 0);
    if (catchAll) {
      catchAlls.push(z.id);
      continue;
    }
    if (distMatch || (divMatch && (z.districts ?? []).length === 0)) {
      specific.push(z.id);
    }
  }

  let zoneIds: string[] = [];
  if (specific.length > 0) {
    zoneIds = Array.from(new Set(specific));
  } else if (catchAlls.length > 0) {
    zoneIds = [catchAlls[0]];
  } else if (zones && zones.length > 0) {
    zoneIds = [zones[zones.length - 1].id];
  }

  const { data: methods } = await admin
    .from("shipping_methods")
    .select("id, zone_id, code, name, base_rate_minor, per_kg_minor, free_threshold_minor, eta_text, settings, is_active")
    .in("zone_id", zoneIds)
    .eq("is_active", true);

  const zoneById = new Map((zones ?? []).map((z: any) => [z.id, z]));
  const opts: ShippingOption[] = [];
  for (const m of methods ?? []) {
    const z = zoneById.get(m.zone_id);
    opts.push({
      id: m.id,
      zoneId: m.zone_id,
      zoneName: z?.name ?? "",
      code: m.code,
      name: m.name,
      etaText: m.eta_text ?? null,
      baseRateMinor: Number(m.base_rate_minor ?? 0),
      perKgMinor: m.per_kg_minor === null ? null : Number(m.per_kg_minor),
      freeThresholdMinor: m.free_threshold_minor === null ? null : Number(m.free_threshold_minor),
      codFeeMinor: Number(m.settings?.cod_fee_minor ?? 0),
      available: true,
    });
  }
  return opts;
}

export async function computeShipping(input: {
  method: ShippingOption;
  subtotalMinor: number;
  totalWeightG: number;
  paymentMethod: string;
  freeThresholdMinor: number | null;
}): Promise<number> {
  const threshold = input.freeThresholdMinor ?? input.method.freeThresholdMinor;
  let base = input.method.baseRateMinor;
  if (input.method.perKgMinor !== null) {
    const kg = Math.max(1, Math.ceil(input.totalWeightG / 1000));
    base += input.method.perKgMinor * kg;
  }
  let shipping = 0;
  if (threshold !== null && input.subtotalMinor >= threshold) {
    shipping = 0;
  } else {
    shipping = base;
  }
  if (input.paymentMethod === "cod") {
    shipping += input.method.codFeeMinor;
  }
  // global free shipping threshold from settings overrides if set
  return shipping;
}

async function getSetting(admin: any, key: string): Promise<any> {
  const { data } = await admin.from("settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}

export type PlaceOrderResult =
  | { ok: true; orderNumber: string; orderId: string; paymentStatus: string; orderStatus: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export async function placeOrder(raw: unknown): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path.join(".")] = issue.message;
    }
    return { ok: false, error: "Please check the form and try again.", fieldErrors };
  }
  const input = parsed.data;

  const admin = adminClient();
  if (!admin) return { ok: false, error: "Store is not configured." };

  const user = await getCurrentUser();
  const userId = user?.id ?? null;

  // The address every order email will go to. Never a constant: the customer's
  // own input, or the signed-in account email as the fallback. This is the same
  // resolver the checkout form runs before submitting.
  const emailResolution = resolveCheckoutEmail({
    email: input.address.email,
    accountEmail: user?.email,
  });
  if (!emailResolution.ok) {
    return {
      ok: false,
      error: emailResolution.message,
      fieldErrors: { "address.email": emailResolution.message },
    };
  }
  const contactEmail: string = emailResolution.email;

  // idempotency check
  const { data: existingKey } = await admin
    .from("idempotency_keys")
    .select("id, status, response")
    .eq("key", input.idempotencyKey)
    .maybeSingle();

  if (existingKey && existingKey.status === "completed" && existingKey.response) {
    const r = existingKey.response as any;
    return { ok: true, orderNumber: r.orderNumber, orderId: r.orderId, paymentStatus: r.paymentStatus, orderStatus: r.orderStatus };
  }
  if (existingKey && existingKey.status === "in_progress") {
    return { ok: false, error: "This order is already being processed. Please wait." };
  }

  // insert idempotency key
  const requestHash = JSON.stringify({
    items: input.items,
    address: input.address,
    method: input.shippingMethodId,
    pay: input.paymentMethod,
    email: contactEmail,
  });
  const { data: keyRow, error: keyErr } = await admin
    .from("idempotency_keys")
    .insert({ key: input.idempotencyKey, scope: "checkout", user_id: userId, request_hash: requestHash, status: "in_progress" })
    .select("id")
    .single();
  if (keyErr || !keyRow) {
    return { ok: false, error: "Could not start checkout. Please retry." };
  }

  // Reservations this request took, so an unexpected failure can give them back.
  const reservedItems: { variantId: string; qty: number; warehouseId: string | null }[] = [];

  try {
    // fetch variants for cart items
    const productIds = input.items.map((i) => i.productId);
    const { data: variants } = await admin
      .from("product_variants")
      .select("id, product_id, sku, title, size_ml, price_minor, weight_g, is_default, status, product:products(id, name, status, deleted_at)")
      .in("product_id", productIds);

    // map product -> default variant
    const variantByProduct = new Map<string, any>();
    for (const v of variants ?? []) {
      if (v.status !== "active") continue;
      const prod = Array.isArray(v.product) ? v.product[0] : v.product;
      if (prod?.status !== "active" || prod?.deleted_at) continue;
      (v as any).product = prod;
      const cur = variantByProduct.get(v.product_id);
      if (!cur || v.is_default) variantByProduct.set(v.product_id, v);
    }

    // validate items
    const lineItems: { variant: any; qty: number }[] = [];
    for (const it of input.items) {
      const v = variantByProduct.get(it.productId);
      if (!v) {
        return failOrder(admin, keyRow.id, `Product no longer available.`);
      }
      lineItems.push({ variant: v, qty: it.qty });
    }

    // stock check
    const variantIds = lineItems.map((l) => l.variant.id);
    const { data: invRows } = await admin
      .from("inventory_levels")
      .select("variant_id, on_hand, reserved")
      .in("variant_id", variantIds);

    const invByVariant = new Map<string, { on_hand: number; reserved: number }>();
    for (const r of invRows ?? []) invByVariant.set(r.variant_id, r);

    for (const l of lineItems) {
      const inv = invByVariant.get(l.variant.id);
      const available = inv ? (inv.on_hand ?? 0) - (inv.reserved ?? 0) : 0;
      if (available < l.qty) {
        return failOrder(admin, keyRow.id, `Not enough stock for ${l.variant.product?.name ?? "an item"}.`);
      }
    }

    // shipping method
    const { data: methodRow } = await admin
      .from("shipping_methods")
      .select("id, zone_id, code, name, base_rate_minor, per_kg_minor, free_threshold_minor, eta_text, settings, is_active, zone:shipping_zones(id, name, is_active)")
      .eq("id", input.shippingMethodId)
      .maybeSingle();
    if (!methodRow || !methodRow.is_active) {
      return failOrder(admin, keyRow.id, "Selected shipping method is unavailable.");
    }

    // totals
    const subtotalMinor = lineItems.reduce((s, l) => s + Number(l.variant.price_minor) * l.qty, 0);
    const totalWeightG = lineItems.reduce((s, l) => s + Number(l.variant.weight_g ?? 0) * l.qty, 0);

    const freeThresholdSetting = await getSetting(admin, "shipping.free_shipping_threshold_minor");
    const globalThreshold = freeThresholdSetting === null ? null : Number(freeThresholdSetting);

    const method: ShippingOption = {
      id: methodRow.id,
      zoneId: methodRow.zone_id,
      zoneName: (Array.isArray(methodRow.zone) ? (methodRow.zone[0] as any)?.name : (methodRow.zone as any)?.name) ?? "",
      code: methodRow.code,
      name: methodRow.name,
      etaText: methodRow.eta_text ?? null,
      baseRateMinor: Number(methodRow.base_rate_minor ?? 0),
      perKgMinor: methodRow.per_kg_minor === null ? null : Number(methodRow.per_kg_minor),
      freeThresholdMinor: methodRow.free_threshold_minor === null ? null : Number(methodRow.free_threshold_minor),
      codFeeMinor: Number(methodRow.settings?.cod_fee_minor ?? 0),
      available: true,
    };

    const threshold = method.freeThresholdMinor ?? globalThreshold;
    let base = method.baseRateMinor;
    if (method.perKgMinor !== null) {
      const kg = Math.max(1, Math.ceil(totalWeightG / 1000));
      base += method.perKgMinor * kg;
    }
    let shippingMinor = 0;
    if (!(threshold !== null && subtotalMinor >= threshold)) {
      shippingMinor = base;
    }
    if (input.paymentMethod === "cod") shippingMinor += method.codFeeMinor;

    const discountMinor = 0;
    const vatMinor = 0;
    const totalMinor = subtotalMinor + shippingMinor + vatMinor - discountMinor;

    // order number
    const { count } = await admin.from("orders").select("id", { count: "exact", head: true });
    const orderNumber = `GC-${100001 + (count ?? 0)}`;

    const phone = normalizePhone(input.address.phone);
    const shippingAddress = {
      recipient_name: input.address.recipientName,
      phone,
      division: input.address.division,
      district: input.address.district,
      area: input.address.area || null,
      line1: input.address.line1,
      line2: input.address.line2 || null,
      postcode: input.address.postcode || null,
      label: input.address.label ?? null,
    };

    // simulated payment mode
    const mode = (await getSetting(admin, "payments.simulated_mode")) ?? "auto_paid";
    const isCod = input.paymentMethod === "cod";
    let paymentOutcome: "paid" | "failed" | "pending" = "pending";
    if (isCod) paymentOutcome = "pending"; // COD stays unpaid until delivery
    else if (mode === "auto_paid") paymentOutcome = "paid";
    else if (mode === "manual") paymentOutcome = "pending";
    else if (mode === "random") {
      // deterministic pseudo-random by order number
      let h = 0;
      for (let i = 0; i < orderNumber.length; i++) h = (h * 31 + orderNumber.charCodeAt(i)) >>> 0;
      paymentOutcome = h % 5 === 0 ? "failed" : "paid";
    }

    const { data: defaultWarehouse } = await admin.from("warehouses").select("id").eq("is_default", true).maybeSingle();
    const defaultWarehouseId = defaultWarehouse?.id ?? null;

    // reserve inventory atomically before creating the order
    for (const l of lineItems) {
      const { data: reservedOk, error: reserveErr } = await admin.rpc("reserve_stock", {
        p_variant_id: l.variant.id,
        p_qty: l.qty,
        p_warehouse_id: defaultWarehouseId,
      });
      if (reserveErr || !reservedOk) {
        return failOrder(admin, keyRow.id, `Not enough stock for ${l.variant.product?.name ?? "an item"}.`);
      }
      reservedItems.push({ variantId: l.variant.id, qty: l.qty, warehouseId: defaultWarehouseId });
      await admin.from("inventory_movements").insert({
        variant_id: l.variant.id,
        warehouse_id: defaultWarehouseId,
        type: "reserve",
        qty_delta: l.qty,
        reason: "checkout",
        ref_type: "order",
        ref_id: null,
        actor_id: userId,
      });
    }

    const now = new Date().toISOString();
    const initialStatus = isCod ? "confirmed" : paymentOutcome === "paid" ? "confirmed" : "pending";
    const initialPaymentStatus = isCod ? "unpaid" : paymentOutcome === "paid" ? "paid" : paymentOutcome === "failed" ? "failed" : "pending";

    // insert order
    const { data: orderRow, error: orderErr } = await admin
      .from("orders")
      .insert({
        order_number: orderNumber,
        customer_id: userId,
        guest_token: userId ? null : input.idempotencyKey,
        email: contactEmail,
        phone,
        status: initialStatus,
        payment_status: initialPaymentStatus,
        fulfillment_status: "unfulfilled",
        currency: "BDT",
        subtotal_minor: subtotalMinor,
        discount_minor: discountMinor,
        shipping_minor: shippingMinor,
        vat_minor: vatMinor,
        total_minor: totalMinor,
        shipping_address: shippingAddress,
        notes: input.notes || null,
        placed_at: now,
      })
      .select("id")
      .single();
    if (orderErr || !orderRow) {
      for (const l of lineItems) {
        try {
          await admin.rpc("release_stock", { p_variant_id: l.variant.id, p_qty: l.qty, p_warehouse_id: defaultWarehouseId });
        } catch {
          // best-effort release
        }
      }
      reservedItems.length = 0;
      return failOrder(admin, keyRow.id, "Could not create order. Please retry.");
    }

    // The order now owns the reservation; later failures must not release it.
    reservedItems.length = 0;

    // order items
    const itemRows = lineItems.map((l) => ({
      order_id: orderRow.id,
      variant_id: l.variant.id,
      product_id: l.variant.product_id ?? l.variant.product?.id,
      product_name: l.variant.product?.name ?? "",
      sku: l.variant.sku,
      variant_title: l.variant.title ?? "",
      unit_price_minor: Number(l.variant.price_minor),
      qty: l.qty,
      line_total_minor: Number(l.variant.price_minor) * l.qty,
    }));
    await admin.from("order_items").insert(itemRows);

    // payment record
    await admin.from("payment_records").insert({
      order_id: orderRow.id,
      method: input.paymentMethod,
      status: isCod ? "pending" : paymentOutcome === "paid" ? "paid" : paymentOutcome === "failed" ? "failed" : "pending",
      amount_minor: totalMinor,
      provider_ref: paymentOutcome === "paid" ? `SIM-${orderNumber}` : null,
      raw: { mode, simulated: true },
    });

    // status history
    await admin.from("order_status_history").insert({
      order_id: orderRow.id,
      from_status: null,
      to_status: initialStatus,
      note: "Order placed",
      actor_id: userId,
    });

    // outbox. The live marker is what makes this event eligible for real
    // delivery; rows written without it stay held until an admin approves them.
    await admin.from("outbox_events").insert({
      event_type: "order.placed",
      aggregate_type: "order",
      aggregate_id: orderRow.id,
      payload: tagLiveEventPayload({ order_number: orderNumber }),
    });

    // record reservation movements against the created order
    for (const l of lineItems) {
      await admin
        .from("inventory_movements")
        .update({ ref_id: orderRow.id })
        .eq("ref_type", "order")
        .is("ref_id", null)
        .eq("variant_id", l.variant.id);
    }

    // save address if requested & authenticated
    if (userId && input.address.saveAddress) {
      await admin.from("addresses").insert({
        user_id: userId,
        label: input.address.label ?? "Home",
        recipient_name: input.address.recipientName,
        phone,
        line1: input.address.line1,
        line2: input.address.line2 || null,
        area: input.address.area || null,
        district: input.address.district,
        division: input.address.division,
        postcode: input.address.postcode || null,
        is_default: false,
      });
    }

    // notification row
    await admin.from("notifications").insert({
      user_id: userId,
      channel: "in_app",
      template_key: "order.placed",
      payload: { order_number: orderNumber },
      status: "queued",
    });

    // mark idempotency completed
    const response = { orderNumber, orderId: orderRow.id, paymentStatus: initialPaymentStatus, orderStatus: initialStatus };
    await admin
      .from("idempotency_keys")
      .update({ status: "completed", response })
      .eq("id", keyRow.id);

    // clear server cart if exists (best effort)
    if (userId) {
      const { data: cart } = await admin.from("carts").select("id").eq("user_id", userId).eq("status", "active").maybeSingle();
      if (cart) {
        await admin.from("cart_items").delete().eq("cart_id", cart.id);
        await admin.from("carts").update({ status: "converted" }).eq("id", cart.id);
      }
    }

    return { ok: true, orderNumber, orderId: orderRow.id, paymentStatus: initialPaymentStatus, orderStatus: initialStatus };
  } catch {
    // Give back anything reserved before the failure so stock cannot leak.
    for (const r of reservedItems) {
      try {
        await admin.rpc("release_stock", {
          p_variant_id: r.variantId,
          p_qty: r.qty,
          p_warehouse_id: r.warehouseId,
        });
      } catch {
        // best effort; the reservation will be reconciled manually if this fails
      }
    }
    await admin.from("idempotency_keys").update({ status: "failed" }).eq("id", keyRow.id);
    return { ok: false, error: "Checkout failed. Please try again." };
  }
}

async function failOrder(admin: any, keyId: string, message: string): Promise<PlaceOrderResult> {
  await admin.from("idempotency_keys").update({ status: "failed" }).eq("id", keyId);
  return { ok: false, error: message };
}

export async function getOrderForConfirmation(orderNumber: string, phone?: string) {
  const admin = adminClient();
  if (!admin) return null;
  const { data: order } = await admin
    .from("orders")
    .select("id, order_number, status, payment_status, fulfillment_status, total_minor, shipping_minor, subtotal_minor, vat_minor, discount_minor, shipping_address, placed_at, phone, customer_id")
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (!order) return null;
  // access check: if phone provided, must match; else require session user
  if (phone) {
    const norm = normalizePhone(phone);
    if (order.phone !== norm) return null;
  } else {
    const user = await getCurrentUser();
    if (!user || (order.customer_id && order.customer_id !== user.id)) return null;
  }
  const { data: items } = await admin
    .from("order_items")
    .select("id, product_name, sku, variant_title, unit_price_minor, qty, line_total_minor")
    .eq("order_id", order.id);
  return { order, items: items ?? [] };
}

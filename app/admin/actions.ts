/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getAdminContext, writeAudit, allowedOrderTransitions } from "@/lib/admin";
import {
  STALE_ORDER_MESSAGE,
  didOrderWriteApply,
  planContactEmailUpdate,
  planHistoricalApproval,
  planNotificationRetry,
  reconcileRequeue,
  type HistoricalApprovalCandidate,
  type RetryCandidate,
} from "@/lib/order-email";
import { tagLiveEventPayload } from "@/lib/mail/origin";
import { writeHistoricalApprovals } from "@/lib/mail/approval";

export type AdminState = { error?: string; message?: string; id?: string } | null;

async function ctx(permission: string) {
  const c = await getAdminContext(permission);
  if (!c) return null;
  return c;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// ---------- Products ----------

const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(120),
  categoryId: z.string().uuid(),
  brandId: z.string().uuid(),
  shortDesc: z.string().trim().max(200).optional().or(z.literal("")),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  howToUse: z.string().trim().max(2000).optional().or(z.literal("")),
  ingredientsText: z.string().trim().max(2000).optional().or(z.literal("")),
  tone: z.string().trim().max(20).optional().or(z.literal("")),
  tag: z.string().trim().max(40).optional().or(z.literal("")),
  sku: z.string().trim().min(2).max(60),
  priceMinor: z.coerce.number().int().min(0),
  compareAtMinor: z.coerce.number().int().min(0).optional().nullable(),
  sizeMl: z.coerce.number().optional().nullable(),
  title: z.string().trim().min(1).max(80),
});

export async function createProductAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };

  const parsed = productSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug") || slugify(String(formData.get("name") ?? "")),
    categoryId: formData.get("categoryId"),
    brandId: formData.get("brandId"),
    shortDesc: formData.get("shortDesc"),
    description: formData.get("description"),
    howToUse: formData.get("howToUse"),
    ingredientsText: formData.get("ingredientsText"),
    tone: formData.get("tone"),
    tag: formData.get("tag"),
    sku: formData.get("sku"),
    priceMinor: formData.get("priceMinor"),
    compareAtMinor: formData.get("compareAtMinor") || null,
    sizeMl: formData.get("sizeMl") || null,
    title: formData.get("title") || formData.get("size") || "Default",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid product." };

  const d = parsed.data;
  // duplicate SKU check
  const { data: existingSku } = await c.admin
    .from("product_variants")
    .select("id")
    .eq("sku", d.sku)
    .maybeSingle();
  if (existingSku) return { error: "SKU already exists." };

  const { data: product, error } = await c.admin
    .from("products")
    .insert({
      slug: d.slug,
      name: d.name,
      category_id: d.categoryId,
      brand_id: d.brandId,
      short_desc: d.shortDesc || "",
      description: d.description || "",
      how_to_use: d.howToUse || "",
      ingredients_text: d.ingredientsText || "",
      status: "draft",
      specs: { tone: d.tone || "sand", tag: d.tag || "" },
    })
    .select("id")
    .single();
  if (error || !product) return { error: error?.message ?? "Could not create product." };

  const { data: variant, error: vErr } = await c.admin
    .from("product_variants")
    .insert({
      product_id: product.id,
      sku: d.sku,
      title: d.title,
      size_ml: d.sizeMl,
      price_minor: d.priceMinor,
      compare_at_minor: d.compareAtMinor,
      is_default: true,
      status: "active",
    })
    .select("id")
    .single();
  if (vErr || !variant) {
    await c.admin.from("products").delete().eq("id", product.id);
    return { error: vErr?.message ?? "Could not create variant." };
  }

  // default warehouse inventory
  const { data: wh } = await c.admin.from("warehouses").select("id").eq("is_default", true).maybeSingle();
  if (wh) {
    await c.admin.from("inventory_levels").insert({
      variant_id: variant.id,
      warehouse_id: wh.id,
      on_hand: 0,
      reserved: 0,
      reorder_point: 5,
    });
  }

  // relations
  await syncProductRelations(c, product.id, formData);

  await writeAudit(c, "product.create", "product", product.id, null, { name: d.name, sku: d.sku });
  revalidatePath("/admin/catalog");
  revalidatePath("/admin");
  return { message: "Product created.", id: product.id };
}

async function syncProductRelations(c: any, productId: string, formData: FormData) {
  const skinIds = formData.getAll("skinTypeIds").map(String);
  const concernIds = formData.getAll("concernIds").map(String);
  const ingredientIds = formData.getAll("ingredientIds").map(String);

  await c.admin.from("product_skin_types").delete().eq("product_id", productId);
  if (skinIds.length) {
    await c.admin.from("product_skin_types").insert(skinIds.map((id) => ({ product_id: productId, skin_type_id: id })));
  }
  await c.admin.from("product_concerns").delete().eq("product_id", productId);
  if (concernIds.length) {
    await c.admin.from("product_concerns").insert(concernIds.map((id) => ({ product_id: productId, concern_id: id })));
  }
  await c.admin.from("product_ingredients").delete().eq("product_id", productId);
  if (ingredientIds.length) {
    await c.admin.from("product_ingredients").insert(
      ingredientIds.map((id, i) => ({ product_id: productId, ingredient_id: id, is_key: true, sort_order: i + 1 })),
    );
  }
}

export async function updateProductAction(productId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };

  const parsed = productSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    categoryId: formData.get("categoryId"),
    brandId: formData.get("brandId"),
    shortDesc: formData.get("shortDesc"),
    description: formData.get("description"),
    howToUse: formData.get("howToUse"),
    ingredientsText: formData.get("ingredientsText"),
    tone: formData.get("tone"),
    tag: formData.get("tag"),
    sku: formData.get("sku"),
    priceMinor: formData.get("priceMinor"),
    compareAtMinor: formData.get("compareAtMinor") || null,
    sizeMl: formData.get("sizeMl") || null,
    title: formData.get("title"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid product." };
  const d = parsed.data;

  // before snapshot
  const { data: before } = await c.admin.from("products").select("*").eq("id", productId).maybeSingle();

  // duplicate SKU check (excluding this product's variants)
  const { data: skuConflict } = await c.admin
    .from("product_variants")
    .select("id, product_id")
    .eq("sku", d.sku)
    .neq("product_id", productId)
    .maybeSingle();
  if (skuConflict) return { error: "SKU already exists on another product." };

  const { error: pErr } = await c.admin
    .from("products")
    .update({
      slug: d.slug,
      name: d.name,
      category_id: d.categoryId,
      brand_id: d.brandId,
      short_desc: d.shortDesc || "",
      description: d.description || "",
      how_to_use: d.howToUse || "",
      ingredients_text: d.ingredientsText || "",
      specs: { tone: d.tone || "sand", tag: d.tag || "" },
      version: (before?.version ?? 1) + 1,
    })
    .eq("id", productId);
  if (pErr) return { error: pErr.message };

  // update default/first variant
  const variantId = String(formData.get("variantId") ?? "");
  if (variantId) {
    const { error: vErr } = await c.admin
      .from("product_variants")
      .update({
        sku: d.sku,
        title: d.title,
        size_ml: d.sizeMl,
        price_minor: d.priceMinor,
        compare_at_minor: d.compareAtMinor,
      })
      .eq("id", variantId)
      .eq("product_id", productId);
    if (vErr) return { error: vErr.message };
  }

  await syncProductRelations(c, productId, formData);

  await writeAudit(c, "product.update", "product", productId, before, { name: d.name, sku: d.sku });
  revalidatePath("/admin/catalog");
  revalidatePath(`/admin/catalog/${productId}`);
  revalidatePath("/shop");
  return { message: "Product updated.", id: productId };
}

export async function setProductStatusAction(productId: string, status: "draft" | "active" | "archived"): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const { data: before } = await c.admin.from("products").select("status, published_at").eq("id", productId).maybeSingle();
  const patch: any = { status, version: (before?.version ?? 1) + 1 };
  if (status === "active") patch.published_at = new Date().toISOString();
  else patch.published_at = null;
  const { error } = await c.admin.from("products").update(patch).eq("id", productId);
  if (error) return { error: error.message };
  await writeAudit(c, `product.status.${status}`, "product", productId, before, { status });
  revalidatePath("/admin/catalog");
  revalidatePath("/admin");
  revalidatePath("/shop");
  return { message: `Product ${status}.` };
}

// ---------- Categories ----------

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().optional(),
});

export async function createCategoryAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const parsed = categorySchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug") || slugify(String(formData.get("name") ?? "")),
    description: formData.get("description"),
    sortOrder: formData.get("sortOrder") || 0,
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid category." };
  const d = parsed.data;
  const { data, error } = await c.admin
    .from("categories")
    .insert({
      name: d.name,
      slug: d.slug,
      description: d.description || null,
      sort_order: d.sortOrder,
      is_active: d.isActive ?? true,
      path: d.slug,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await writeAudit(c, "category.create", "category", data.id, null, { name: d.name });
  revalidatePath("/admin/categories");
  return { message: "Category created.", id: data.id };
}

export async function updateCategoryAction(categoryId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const parsed = categorySchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    description: formData.get("description"),
    sortOrder: formData.get("sortOrder") || 0,
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid category." };
  const d = parsed.data;
  const { data: before } = await c.admin.from("categories").select("*").eq("id", categoryId).maybeSingle();
  const { error } = await c.admin
    .from("categories")
    .update({
      name: d.name,
      slug: d.slug,
      description: d.description || null,
      sort_order: d.sortOrder,
      is_active: d.isActive ?? true,
      path: d.slug,
    })
    .eq("id", categoryId);
  if (error) return { error: error.message };
  await writeAudit(c, "category.update", "category", categoryId, before, { name: d.name });
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
  return { message: "Category updated." };
}

// ---------- Variants ----------

const variantSchema = z.object({
  sku: z.string().trim().min(2).max(60),
  title: z.string().trim().min(1).max(80),
  priceMinor: z.coerce.number().int().min(0),
  compareAtMinor: z.coerce.number().int().min(0).optional().nullable(),
  sizeMl: z.coerce.number().optional().nullable(),
  status: z.enum(["active", "inactive"]).default("active"),
});

export async function createVariantAction(productId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const parsed = variantSchema.safeParse({
    sku: formData.get("sku"),
    title: formData.get("title"),
    priceMinor: formData.get("priceMinor"),
    compareAtMinor: formData.get("compareAtMinor") || null,
    sizeMl: formData.get("sizeMl") || null,
    status: formData.get("status") || "active",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid variant." };
  const d = parsed.data;
  const { data: dup } = await c.admin.from("product_variants").select("id").eq("sku", d.sku).maybeSingle();
  if (dup) return { error: "SKU already exists." };
  const { data: v, error } = await c.admin
    .from("product_variants")
    .insert({
      product_id: productId,
      sku: d.sku,
      title: d.title,
      size_ml: d.sizeMl,
      price_minor: d.priceMinor,
      compare_at_minor: d.compareAtMinor,
      status: d.status,
      is_default: false,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  const { data: wh } = await c.admin.from("warehouses").select("id").eq("is_default", true).maybeSingle();
  if (wh) {
    await c.admin.from("inventory_levels").insert({ variant_id: v.id, warehouse_id: wh.id, on_hand: 0, reserved: 0, reorder_point: 5 });
  }
  await writeAudit(c, "variant.create", "product_variant", v.id, null, { sku: d.sku });
  revalidatePath(`/admin/catalog/${productId}`);
  return { message: "Variant created." };
}

export async function updateVariantAction(variantId: string, productId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const parsed = variantSchema.safeParse({
    sku: formData.get("sku"),
    title: formData.get("title"),
    priceMinor: formData.get("priceMinor"),
    compareAtMinor: formData.get("compareAtMinor") || null,
    sizeMl: formData.get("sizeMl") || null,
    status: formData.get("status") || "active",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid variant." };
  const d = parsed.data;
  const { data: dup } = await c.admin
    .from("product_variants")
    .select("id")
    .eq("sku", d.sku)
    .neq("id", variantId)
    .maybeSingle();
  if (dup) return { error: "SKU already exists." };
  const { data: before } = await c.admin.from("product_variants").select("*").eq("id", variantId).maybeSingle();
  const { error } = await c.admin
    .from("product_variants")
    .update({
      sku: d.sku,
      title: d.title,
      size_ml: d.sizeMl,
      price_minor: d.priceMinor,
      compare_at_minor: d.compareAtMinor,
      status: d.status,
    })
    .eq("id", variantId);
  if (error) return { error: error.message };
  await writeAudit(c, "variant.update", "product_variant", variantId, before, { sku: d.sku });
  revalidatePath(`/admin/catalog/${productId}`);
  return { message: "Variant updated." };
}

export async function deleteVariantAction(variantId: string, productId: string): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const { data: before } = await c.admin.from("product_variants").select("*").eq("id", variantId).maybeSingle();
  const { error } = await c.admin.from("product_variants").delete().eq("id", variantId);
  if (error) return { error: error.message };
  await writeAudit(c, "variant.delete", "product_variant", variantId, before, null);
  revalidatePath(`/admin/catalog/${productId}`);
  return { message: "Variant deleted." };
}

// ---------- Images ----------

export async function addProductImageAction(productId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const storagePath = String(formData.get("storagePath") ?? "").trim();
  const alt = String(formData.get("alt") ?? "").trim();
  if (!storagePath) return { error: "Storage path required." };
  const { error } = await c.admin.from("product_images").insert({
    product_id: productId,
    storage_path: storagePath,
    alt,
    sort_order: 0,
    is_primary: formData.get("isPrimary") === "on",
  });
  if (error) return { error: error.message };
  await writeAudit(c, "product_image.add", "product_image", null, null, { storagePath });
  revalidatePath(`/admin/catalog/${productId}`);
  return { message: "Image added." };
}

export async function removeProductImageAction(imageId: string, productId: string): Promise<AdminState> {
  const c = await ctx("catalogue.write");
  if (!c) return { error: "Not authorized." };
  const { data: before } = await c.admin.from("product_images").select("*").eq("id", imageId).maybeSingle();
  const { error } = await c.admin.from("product_images").delete().eq("id", imageId);
  if (error) return { error: error.message };
  await writeAudit(c, "product_image.remove", "product_image", imageId, before, null);
  revalidatePath(`/admin/catalog/${productId}`);
  return { message: "Image removed." };
}

// ---------- Inventory ----------

export async function adjustStockAction(levelId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("inventory.write");
  if (!c) return { error: "Not authorized." };
  const delta = Number(formData.get("delta"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isInteger(delta) || delta === 0) return { error: "Enter a non-zero integer adjustment." };
  if (!reason) return { error: "Reason is required." };

  const { data: level } = await c.admin
    .from("inventory_levels")
    .select("id, variant_id, warehouse_id, on_hand, reserved, reorder_point")
    .eq("id", levelId)
    .maybeSingle();
  if (!level) return { error: "Inventory level not found." };
  const newOnHand = level.on_hand + delta;
  if (newOnHand < 0) return { error: "Stock cannot go negative." };
  if (newOnHand < level.reserved) return { error: "Stock cannot be below reserved quantity." };

  const { error: uErr } = await c.admin
    .from("inventory_levels")
    .update({ on_hand: newOnHand, version: (level.version ?? 1) + 1 })
    .eq("id", levelId);
  if (uErr) return { error: uErr.message };

  await c.admin.from("inventory_movements").insert({
    variant_id: level.variant_id,
    warehouse_id: level.warehouse_id,
    type: "adjust",
    qty_delta: delta,
    reason,
    ref_type: "admin_adjustment",
    actor_id: c.user.id,
  });

  await writeAudit(c, "inventory.adjust", "inventory_level", levelId, { on_hand: level.on_hand }, { on_hand: newOnHand, reason });
  revalidatePath("/admin/inventory");
  revalidatePath("/admin");
  return { message: "Stock adjusted." };
}

export async function updateReorderPointAction(levelId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("inventory.write");
  if (!c) return { error: "Not authorized." };
  const rp = Number(formData.get("reorderPoint"));
  if (!Number.isInteger(rp) || rp < 0) return { error: "Invalid reorder point." };
  const { error } = await c.admin.from("inventory_levels").update({ reorder_point: rp }).eq("id", levelId);
  if (error) return { error: error.message };
  revalidatePath("/admin/inventory");
  return { message: "Reorder point updated." };
}

// ---------- Orders & fulfilment ----------

async function enqueueOrderEvent(ctx: any, orderId: string, eventType: string, templateKey: string, payload: any, userId: string | null) {
  // Mark the event as created for real delivery. Anything without this marker
  // (including every row written before it existed) is held by the dispatcher
  // until an admin approves that specific event.
  await ctx.admin.from("outbox_events").insert({
    event_type: eventType,
    aggregate_type: "order",
    aggregate_id: orderId,
    payload: tagLiveEventPayload(payload),
  });
  if (userId) {
    await ctx.admin.from("notifications").insert({
      user_id: userId,
      channel: "in_app",
      template_key: templateKey,
      payload: payload ?? {},
      status: "queued",
    });
  }
}

export async function updateOrderStatusAction(orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };
  const toStatus = String(formData.get("toStatus") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!toStatus) return { error: "Status is required." };
  if (toStatus === "cancelled") return { error: "Use the cancel action for cancellations." };

  const { data: before } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!before) return { error: "Order not found." };
  if (!allowedOrderTransitions(before.status).includes(toStatus)) {
    return { error: `Cannot move order from ${before.status} to ${toStatus}.` };
  }

  const patch: any = { status: toStatus, version: (before.version ?? 1) + 1 };
  if (toStatus === "delivered") patch.fulfillment_status = "fulfilled";
  if (toStatus === "shipped") patch.fulfillment_status = "fulfilled";
  if (toStatus === "partially_shipped") patch.fulfillment_status = "partially_fulfilled";
  if (toStatus === "cancelled") patch.fulfillment_status = before.fulfillment_status;

  const { error } = await c.admin.from("orders").update(patch).eq("id", orderId);
  if (error) return { error: error.message };

  await c.admin.from("order_status_history").insert({
    order_id: orderId,
    from_status: before.status,
    to_status: toStatus,
    note: note || `Status changed to ${toStatus}`,
    actor_id: c.user.id,
  });

  await writeAudit(c, "order.status_change", "order", orderId, { status: before.status }, { status: toStatus, note });

  await enqueueOrderEvent(c, orderId, `order.${toStatus}`, `order.${toStatus}`, { order_number: before.order_number, status: toStatus }, before.customer_id);

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/account/orders");
  return { message: `Order ${toStatus}.` };
}

export async function updatePaymentStatusAction(orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };
  const paymentRecordId = String(formData.get("paymentRecordId") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  const providerRef = String(formData.get("providerRef") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!status) return { error: "Payment status is required." };

  const { data: order } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Order not found." };

  let pr = null;
  if (paymentRecordId) {
    const { data } = await c.admin.from("payment_records").select("*").eq("id", paymentRecordId).maybeSingle();
    pr = data;
  } else {
    const { data } = await c.admin.from("payment_records").select("*").eq("order_id", orderId).order("created_at", { ascending: false }).limit(1);
    pr = data?.[0] ?? null;
  }

  if (pr) {
    const { error } = await c.admin
      .from("payment_records")
      .update({
        status,
        provider_ref: providerRef || pr.provider_ref,
        raw: { ...(pr.raw ?? {}), admin_note: note || null, updated_by: c.user.id },
      })
      .eq("id", pr.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await c.admin.from("payment_records").insert({
      order_id: orderId,
      method: "bank_transfer",
      status,
      amount_minor: order.total_minor,
      provider_ref: providerRef || null,
      raw: { admin_note: note || null, created_by: c.user.id, manual: true },
    });
    if (error) return { error: error.message };
  }

  const patch: any = { payment_status: status };
  let autoConfirmed = false;
  if (status === "paid" && order.status === "pending") {
    patch.status = "confirmed";
    autoConfirmed = true;
  }
  if (status === "failed" && order.status === "pending") {
    // keep pending
  }
  const { error: oErr } = await c.admin.from("orders").update({ ...patch, version: (order.version ?? 1) + 1 }).eq("id", orderId);
  if (oErr) return { error: oErr.message };

  await c.admin.from("order_status_history").insert({
    order_id: orderId,
    from_status: order.status,
    to_status: autoConfirmed ? "confirmed" : order.status,
    note: note || `Payment marked ${status}${providerRef ? ` (${providerRef})` : ""}`,
    actor_id: c.user.id,
  });

  await writeAudit(c, "payment.status_update", "order", orderId, { payment_status: order.payment_status }, { payment_status: status, provider_ref: providerRef, note });

  await enqueueOrderEvent(c, orderId, `payment.${status}`, `payment.${status}`, { order_number: order.order_number, payment_status: status, provider_ref: providerRef }, order.customer_id);

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: `Payment marked ${status}.` };
}

export async function createShipmentAction(orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };

  const carrierId = String(formData.get("carrierId") ?? "").trim();
  const trackingNumber = String(formData.get("trackingNumber") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  const { data: order } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Order not found." };

  const { data: items } = await c.admin.from("order_items").select("id, qty").eq("order_id", orderId);
  const { data: shipments } = await c.admin.from("shipments").select("id, items:shipment_items(order_item_id, qty)").eq("order_id", orderId);
  const shippedByItem = new Map<string, number>();
  for (const sh of shipments ?? []) {
    for (const si of sh.items ?? []) shippedByItem.set(si.order_item_id, (shippedByItem.get(si.order_item_id) ?? 0) + (si.qty ?? 0));
  }

  const toShip: { orderItemId: string; qty: number }[] = [];
  for (const it of items ?? []) {
    const raw = formData.get(`qty_${it.id}`);
    const qty = Number(raw ?? 0);
    if (!Number.isInteger(qty) || qty < 0) return { error: "Invalid shipment quantity." };
    if (qty === 0) continue;
    const already = shippedByItem.get(it.id) ?? 0;
    if (qty > (it.qty - already)) return { error: "Shipment quantity exceeds remaining quantity." };
    toShip.push({ orderItemId: it.id, qty });
  }
  if (toShip.length === 0) return { error: "Select at least one item to ship." };

  const preShipped = new Map(shippedByItem);
  for (const s of toShip) preShipped.set(s.orderItemId, (preShipped.get(s.orderItemId) ?? 0) + s.qty);
  const preAllShipped = (items ?? []).every((it: any) => (preShipped.get(it.id) ?? 0) >= it.qty);
  const preNewStatus = preAllShipped ? "shipped" : "partially_shipped";
  if (!allowedOrderTransitions(order.status).includes(preNewStatus) && order.status !== "shipped" && order.status !== "partially_shipped") {
    return { error: `Cannot move order from ${order.status} to ${preNewStatus}.` };
  }

  // update inventory: commit shipped stock
  for (const s of toShip) {
    const { data: item } = await c.admin.from("order_items").select("variant_id").eq("id", s.orderItemId).maybeSingle();
    if (item?.variant_id) {
      const { data: level } = await c.admin.from("inventory_levels").select("id, on_hand, reserved, warehouse_id").eq("variant_id", item.variant_id).maybeSingle();
      if (level) {
        await c.admin.from("inventory_levels").update({
          on_hand: Math.max(0, (level.on_hand ?? 0) - s.qty),
          reserved: Math.max(0, (level.reserved ?? 0) - s.qty),
        }).eq("id", level.id);
        await c.admin.from("inventory_movements").insert({
          variant_id: item.variant_id,
          warehouse_id: level.warehouse_id,
          type: "commit",
          qty_delta: -s.qty,
          reason: "shipment",
          ref_type: "shipment",
          ref_id: orderId,
          actor_id: c.user.id,
        });
      }
    }
  }

  const { data: shipment, error: shErr } = await c.admin
    .from("shipments")
    .insert({
      order_id: orderId,
      carrier_id: carrierId || null,
      status: "label_created",
      tracking_number: trackingNumber || null,
      shipped_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (shErr || !shipment) return { error: shErr?.message ?? "Could not create shipment." };

  await c.admin.from("shipment_items").insert(toShip.map((s) => ({ shipment_id: shipment.id, order_item_id: s.orderItemId, qty: s.qty })));
  await c.admin.from("tracking_events").insert({
    shipment_id: shipment.id,
    status: "label_created",
    description: note || "Shipment created",
    location: null,
    occurred_at: new Date().toISOString(),
  });

  // determine if fully shipped
  const newShippedByItem = new Map(shippedByItem);
  for (const s of toShip) newShippedByItem.set(s.orderItemId, (newShippedByItem.get(s.orderItemId) ?? 0) + s.qty);
  const allShipped = (items ?? []).every((it: any) => (newShippedByItem.get(it.id) ?? 0) >= it.qty);

  const newStatus = allShipped ? "shipped" : "partially_shipped";
  const patch: any = { status: newStatus, fulfillment_status: allShipped ? "fulfilled" : "partially_fulfilled", version: (order.version ?? 1) + 1 };
  if (!allowedOrderTransitions(order.status).includes(newStatus)) {
    // allow if already shipped/partially shipped
    if (order.status !== "shipped" && order.status !== "partially_shipped") {
      return { error: `Cannot move order from ${order.status} to ${newStatus}.` };
    }
    delete patch.status;
  }
  const { error: oErr } = await c.admin.from("orders").update(patch).eq("id", orderId);
  if (oErr) return { error: oErr.message };

  if (patch.status) {
    await c.admin.from("order_status_history").insert({
      order_id: orderId,
      from_status: order.status,
      to_status: patch.status,
      note: note || "Shipment created",
      actor_id: c.user.id,
    });
  }

  await writeAudit(c, "shipment.create", "shipment", shipment.id, null, { trackingNumber, items: toShip });

  await enqueueOrderEvent(c, orderId, "order.shipment_created", "order.shipment_created", { order_number: order.order_number, tracking_number: trackingNumber, fully_shipped: allShipped }, order.customer_id);
  if (allShipped) {
    await enqueueOrderEvent(c, orderId, "order.shipped", "order.shipped", { order_number: order.order_number, tracking_number: trackingNumber }, order.customer_id);
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: allShipped ? "Shipment created; order shipped." : "Partial shipment created." };
}

export async function updateShipmentStatusAction(shipmentId: string, orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };
  const status = String(formData.get("status") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  if (!status) return { error: "Status is required." };

  const { data: shipment } = await c.admin.from("shipments").select("*").eq("id", shipmentId).maybeSingle();
  if (!shipment) return { error: "Shipment not found." };
  const { data: order } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Order not found." };

  const patch: any = { status };
  if (status === "delivered") patch.delivered_at = new Date().toISOString();
  if (status === "picked_up" || status === "in_transit" || status === "out_for_delivery") {
    if (!shipment.shipped_at) patch.shipped_at = new Date().toISOString();
  }
  const { error } = await c.admin.from("shipments").update(patch).eq("id", shipmentId);
  if (error) return { error: error.message };

  await c.admin.from("tracking_events").insert({
    shipment_id: shipmentId,
    status,
    description: note || `Shipment ${status}`,
    location: location || null,
    occurred_at: new Date().toISOString(),
  });

  if (status === "delivered") {
    const { error: oErr } = await c.admin.from("orders").update({ status: "delivered", fulfillment_status: "fulfilled", version: (order.version ?? 1) + 1 }).eq("id", orderId);
    if (oErr) return { error: oErr.message };
    await c.admin.from("order_status_history").insert({
      order_id: orderId,
      from_status: order.status,
      to_status: "delivered",
      note: note || "Shipment delivered",
      actor_id: c.user.id,
    });

    // COD payment becomes paid on delivery
    const { data: payments } = await c.admin.from("payment_records").select("*").eq("order_id", orderId);
    for (const p of payments ?? []) {
      if (p.method === "cod" && p.status !== "paid") {
        await c.admin.from("payment_records").update({ status: "paid", raw: { ...(p.raw ?? {}), paid_on_delivery: true } }).eq("id", p.id);
      }
    }
    if (order.payment_status !== "paid" && (payments ?? []).some((p: any) => p.method === "cod")) {
      await c.admin.from("orders").update({ payment_status: "paid" }).eq("id", orderId);
    }

    await writeAudit(c, "shipment.delivered", "shipment", shipmentId, { status: shipment.status }, { status });
    await enqueueOrderEvent(c, orderId, "order.delivered", "order.delivered", { order_number: order.order_number }, order.customer_id);
  }

  await writeAudit(c, "shipment.status_update", "shipment", shipmentId, { status: shipment.status }, { status, note, location });
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: `Shipment ${status}.` };
}

export async function cancelOrderAction(orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Cancellation reason is required." };

  const { data: order } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Order not found." };
  if (["cancelled", "delivered", "completed", "returned"].includes(order.status)) {
    return { error: "This order cannot be cancelled." };
  }

  const { data: shipments } = await c.admin.from("shipments").select("id").eq("order_id", orderId);
  if ((shipments ?? []).length > 0) {
    return { error: "Cannot cancel an order that has shipments. Use returns instead." };
  }

  const { data: items } = await c.admin.from("order_items").select("id, variant_id, qty").eq("order_id", orderId);
  // restore reserved stock
  for (const it of items ?? []) {
    if (!it.variant_id) continue;
    const { data: level } = await c.admin.from("inventory_levels").select("id, reserved, warehouse_id").eq("variant_id", it.variant_id).maybeSingle();
    if (level) {
      await c.admin.from("inventory_levels").update({ reserved: Math.max(0, (level.reserved ?? 0) - it.qty) }).eq("id", level.id);
      await c.admin.from("inventory_movements").insert({
        variant_id: it.variant_id,
        warehouse_id: level.warehouse_id,
        type: "release",
        qty_delta: -it.qty,
        reason: `order cancelled: ${reason}`,
        ref_type: "order",
        ref_id: orderId,
        actor_id: c.user.id,
      });
    }
  }

  const isPaid = order.payment_status === "paid";
  const patch: any = {
    status: "cancelled",
    version: (order.version ?? 1) + 1,
  };
  if (isPaid) {
    patch.payment_status = "refunded";
    await c.admin.from("refund_records").insert({
      order_id: orderId,
      amount_minor: order.total_minor,
      method: "manual",
      status: "pending",
      provider_ref: null,
    });
  } else {
    patch.payment_status = order.payment_status === "pending" ? "voided" : order.payment_status;
  }

  const { error: oErr } = await c.admin.from("orders").update(patch).eq("id", orderId);
  if (oErr) return { error: oErr.message };

  await c.admin.from("order_status_history").insert({
    order_id: orderId,
    from_status: order.status,
    to_status: "cancelled",
    note: reason,
    actor_id: c.user.id,
  });

  await writeAudit(c, "order.cancel", "order", orderId, { status: order.status, payment_status: order.payment_status }, { status: "cancelled", reason });

  await enqueueOrderEvent(c, orderId, "order.cancelled", "order.cancelled", { order_number: order.order_number, reason }, order.customer_id);

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: "Order cancelled." };
}

export async function createReturnAction(orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("returns.write");
  if (!c) return { error: "Not authorized." };

  const reasonId = String(formData.get("reasonId") ?? "").trim();
  const resolution = String(formData.get("resolution") ?? "refund").trim();
  const note = String(formData.get("note") ?? "").trim();

  const { data: order } = await c.admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Order not found." };

  const { data: items } = await c.admin.from("order_items").select("id, qty").eq("order_id", orderId);
  const returnItems: { orderItemId: string; qty: number }[] = [];
  for (const it of items ?? []) {
    const raw = formData.get(`qty_${it.id}`);
    const qty = Number(raw ?? 0);
    if (!Number.isInteger(qty) || qty < 0) return { error: "Invalid return quantity." };
    if (qty === 0) continue;
    if (qty > it.qty) return { error: "Return quantity exceeds ordered quantity." };
    returnItems.push({ orderItemId: it.id, qty });
  }
  if (returnItems.length === 0) return { error: "Select at least one item to return." };

  const { count } = await c.admin.from("returns").select("id", { count: "exact", head: true });
  const rma = `RMA-${100001 + (count ?? 0)}`;

  const { data: ret, error: rErr } = await c.admin
    .from("returns")
    .insert({
      rma_number: rma,
      order_id: orderId,
      customer_id: order.customer_id,
      status: "requested",
      reason_id: reasonId || null,
      note: note || null,
    })
    .select("id")
    .single();
  if (rErr || !ret) return { error: rErr?.message ?? "Could not create return." };

  await c.admin.from("return_items").insert(
    returnItems.map((ri) => ({
      return_id: ret.id,
      order_item_id: ri.orderItemId,
      qty: ri.qty,
      resolution,
    })),
  );

  await c.admin.from("order_status_history").insert({
    order_id: orderId,
    from_status: order.status,
    to_status: order.status,
    note: `Return ${rma} requested`,
    actor_id: c.user.id,
  });

  await writeAudit(c, "return.create", "return", ret.id, null, { rma, items: returnItems, reasonId, resolution });

  await enqueueOrderEvent(c, orderId, "order.return_requested", "order.return_requested", { order_number: order.order_number, rma_number: rma }, order.customer_id);

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: `Return ${rma} created.` };
}

export async function updateReturnStatusAction(returnId: string, orderId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const c = await ctx("returns.write");
  if (!c) return { error: "Not authorized." };
  const status = String(formData.get("status") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!status) return { error: "Status is required." };

  const { data: ret } = await c.admin.from("returns").select("*").eq("id", returnId).maybeSingle();
  if (!ret) return { error: "Return not found." };

  const allowed: Record<string, string[]> = {
    requested: ["approved", "rejected"],
    approved: ["label_issued", "rejected"],
    label_issued: ["in_transit"],
    in_transit: ["received"],
    received: ["inspected"],
    inspected: ["refund_pending", "exchanged", "closed"],
    refund_pending: ["refunded"],
    refunded: ["closed"],
    exchanged: ["closed"],
    rejected: ["closed"],
    closed: [],
  };
  if (!(allowed[ret.status] ?? []).includes(status)) {
    return { error: `Cannot move return from ${ret.status} to ${status}.` };
  }

  const { error } = await c.admin.from("returns").update({ status, note: note || ret.note }).eq("id", returnId);
  if (error) return { error: error.message };

  // restock on first receipt/inspection
  if ((status === "received" || status === "inspected") && !["received", "inspected", "refund_pending", "refunded", "exchanged", "closed"].includes(ret.status)) {
    const { data: returnItems } = await c.admin.from("return_items").select("order_item_id, qty").eq("return_id", returnId);
    for (const ri of returnItems ?? []) {
      const { data: oi } = await c.admin.from("order_items").select("variant_id").eq("id", ri.order_item_id).maybeSingle();
      if (!oi?.variant_id) continue;
      const { data: level } = await c.admin.from("inventory_levels").select("id, on_hand, warehouse_id").eq("variant_id", oi.variant_id).maybeSingle();
      if (level) {
        await c.admin.from("inventory_levels").update({ on_hand: (level.on_hand ?? 0) + ri.qty }).eq("id", level.id);
        await c.admin.from("inventory_movements").insert({
          variant_id: oi.variant_id,
          warehouse_id: level.warehouse_id,
          type: "return_restock",
          qty_delta: ri.qty,
          reason: `return ${ret.rma_number}`,
          ref_type: "return",
          ref_id: returnId,
          actor_id: c.user.id,
        });
      }
    }
  }

  // refund record on refunded
  if (status === "refunded") {
    const { data: existingRefund } = await c.admin.from("refund_records").select("id").eq("return_id", returnId).maybeSingle();
    if (!existingRefund) {
      const { data: ris } = await c.admin.from("return_items").select("qty, order_item:order_items(unit_price_minor)").eq("return_id", returnId);
      const amount = (ris ?? []).reduce((s: number, ri: any) => s + (ri.qty ?? 0) * Number(ri.order_item?.unit_price_minor ?? 0), 0);
      await c.admin.from("refund_records").insert({
        return_id: returnId,
        order_id: orderId,
        amount_minor: amount,
        method: "manual",
        status: "processed",
        processed_at: new Date().toISOString(),
      });
    }
    // update order payment status if fully refunded? keep simple: partially_refunded
    const { data: order } = await c.admin.from("orders").select("payment_status, total_minor").eq("id", orderId).maybeSingle();
    if (order && order.payment_status === "paid") {
      await c.admin.from("orders").update({ payment_status: "partially_refunded" }).eq("id", orderId);
    }
  }

  if (status === "refunded" || status === "closed") {
    const { data: order } = await c.admin.from("orders").select("fulfillment_status").eq("id", orderId).maybeSingle();
    if (order && status === "refunded") {
      await c.admin.from("orders").update({ fulfillment_status: "returned" }).eq("id", orderId);
    }
  }

  await writeAudit(c, "return.status_update", "return", returnId, { status: ret.status }, { status, note });

  const { data: order } = await c.admin.from("orders").select("order_number, customer_id").eq("id", orderId).maybeSingle();
  await enqueueOrderEvent(c, orderId, `return.${status}`, `return.${status}`, { order_number: order?.order_number, rma_number: ret.rma_number, status }, order?.customer_id ?? null);

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return { message: `Return ${status}.` };
}

// ---------- Order contact email & notification retry ----------

/**
 * Add or correct `orders.email` using an address the customer supplied.
 *
 * Only that column (and the optimistic `version`) is written; items, totals,
 * shipping address and history are untouched. Every change is audit-logged
 * with the previous value and the stated reason. No email is sent here.
 */
export async function updateOrderContactEmailAction(
  orderId: string,
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };

  const { data: order } = await c.admin
    .from("orders")
    .select("id, order_number, email, version")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };

  const plan = planContactEmailUpdate({
    currentEmail: order.email ?? null,
    submittedEmail: String(formData.get("email") ?? ""),
    reason: String(formData.get("reason") ?? ""),
    customerConfirmed: formData.get("customerConfirmed") === "on",
  });
  if (!plan.ok) return { error: plan.error };

  // Optimistic concurrency: only write when the row is still the version we
  // read, so two admins cannot silently overwrite each other's address. The
  // `version` filter also makes the audit `before` value the one we replaced.
  const expectedVersion = Number(order.version ?? 1);
  const { data: updatedRows, error } = await c.admin
    .from("orders")
    .update({ email: plan.email, version: expectedVersion + 1 })
    .eq("id", orderId)
    .eq("version", expectedVersion)
    .select("id");
  if (error) return { error: error.message };
  if (!didOrderWriteApply(updatedRows)) return { error: STALE_ORDER_MESSAGE };

  // No email is queued or sent here: this action never inserts an outbox row,
  // and a parked event only becomes dispatchable through the retry action.
  const audited = await writeAudit(
    c,
    plan.action,
    "order",
    orderId,
    { email: plan.previousEmail, version: expectedVersion },
    {
      email: plan.email,
      version: expectedVersion + 1,
      supplied_by_customer: true,
      note: String(formData.get("reason") ?? "").trim(),
    },
  );

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  if (!audited) {
    return {
      error:
        "The email was saved, but the audit entry could not be recorded. Report this so the change can be logged manually.",
    };
  }
  return { message: "Contact email saved. Nothing was sent." };
}

/**
 * Requeue selected `failed` outbox events for this order after its email has
 * been corrected and verified. The rows go back to `pending` with a fresh
 * attempt budget; the next cron dispatch sends them. Nothing is sent inline.
 */
export async function retryOrderNotificationsAction(
  orderId: string,
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };

  const { data: order } = await c.admin
    .from("orders")
    .select("id, order_number, email")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };

  const selectedEventIds = formData
    .getAll("eventId")
    .map((value) => String(value))
    .filter(Boolean)
    .slice(0, 50);

  let candidates: RetryCandidate[] = [];
  if (selectedEventIds.length > 0) {
    const { data } = await c.admin
      .from("outbox_events")
      .select("id, status, aggregate_id")
      .in("id", selectedEventIds);
    candidates = (data ?? []).map((row: any) => ({
      id: row.id as string,
      status: String(row.status),
      aggregateId: (row.aggregate_id as string | null) ?? null,
    }));
  }

  // Status alone is not enough: an event marked failed after a transient error
  // can still have a `sent` delivery row (for example a retry that succeeded but
  // whose bookkeeping failed). Refuse to requeue those. If the check itself
  // fails, fail closed and requeue nothing.
  let deliveredEventIds: string[] = [];
  if (candidates.length > 0) {
    const candidateIds = candidates.map((candidate) => candidate.id);
    const { data: deliveries, error: deliveryError } = await c.admin
      .from("notifications")
      .select("id, payload")
      .eq("channel", "email")
      .eq("status", "sent")
      .filter("payload->>outbox_event_id", "in", `(${candidateIds.join(",")})`);
    if (deliveryError) {
      return { error: "Could not check which events were already emailed. Nothing was requeued." };
    }
    deliveredEventIds = (deliveries ?? [])
      .map((delivery: any) => delivery?.payload?.outbox_event_id)
      .filter((value: unknown): value is string => typeof value === "string");
  }

  const plan = planNotificationRetry({
    orderId,
    orderEmail: order.email ?? null,
    selectedEventIds,
    candidates,
    deliveredEventIds,
    reason: String(formData.get("reason") ?? ""),
    customerConfirmed: formData.get("customerConfirmed") === "on",
  });
  if (!plan.ok) return { error: plan.error };

  // `status = 'failed'` in the filter makes the requeue atomic: a concurrent
  // admin or a dispatcher claim that already moved the row matches nothing, and
  // the returned ids are the only ones audited as requeued.
  const { data: updatedRows, error } = await c.admin
    .from("outbox_events")
    .update({
      status: "pending",
      attempts: 0,
      available_at: new Date().toISOString(),
      dispatched_at: null,
      locked_at: null,
      locked_by: null,
      last_error: null,
    })
    .in("id", plan.eventIds)
    .eq("status", "failed")
    .select("id");
  if (error) return { error: error.message };

  const { requeued, skipped } = reconcileRequeue(
    plan.eventIds,
    (updatedRows ?? []).map((row: any) => String(row.id)),
  );
  if (requeued.length === 0) {
    return { error: "Nothing was requeued: those events changed first. Reload the order and try again." };
  }

  const audited = await writeAudit(
    c,
    "order.notifications.retry",
    "order",
    orderId,
    { requeued_count: 0 },
    {
      requeued,
      requeued_count: requeued.length,
      skipped_count: skipped.length,
      email: order.email ?? null,
      note: String(formData.get("reason") ?? "").trim(),
    },
  );

  revalidatePath(`/admin/orders/${orderId}`);
  const suffix = skipped.length > 0 ? ` ${skipped.length} had already changed and were left alone.` : "";
  if (!audited) {
    return {
      error: `Requeued ${requeued.length} event(s), but the audit entry could not be recorded. Report this so the retry can be logged manually.${suffix}`,
    };
  }
  return {
    message: `Requeued ${requeued.length} notification event(s) for the next dispatcher run. No email was sent now.${suffix}`,
  };
}

/**
 * Approve specific historical outbox events for dispatch.
 *
 * Events queued before real delivery was enabled carry no live marker, so the
 * dispatcher holds them even when the order has a valid address. Approving writes
 * an approval record into that one event's payload and an audit row. Nothing is
 * sent, no status changes, and no neighbouring event is touched: a `pending`
 * event becomes eligible for the next dispatcher run, while an event already
 * parked as `failed` also has to be requeued above.
 */
export async function approveHistoricalEventDispatchAction(
  orderId: string,
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const c = await ctx("orders.write");
  if (!c) return { error: "Not authorized." };

  const selectedEventIds = Array.from(
    new Set(
      formData
        .getAll("eventId")
        .map((value) => String(value))
        .filter(Boolean),
    ),
  ).slice(0, 50);
  if (selectedEventIds.length === 0) return { error: "Select at least one historical event to approve." };

  // Scoped to this order in SQL as well as in the planner: an id from another
  // order simply is not a candidate.
  const { data: rows, error } = await c.admin
    .from("outbox_events")
    .select("id, status, aggregate_id, payload")
    .eq("aggregate_type", "order")
    .eq("aggregate_id", orderId)
    .in("id", selectedEventIds);
  if (error) return { error: "Could not read the selected events. Nothing was approved." };

  const candidateIds = (rows ?? []).map((row: any) => String(row.id));

  // An event with a successful delivery is refused here as well as filtered out
  // of the form. If the check cannot be read, approve nothing.
  let deliveredEventIds: string[] = [];
  if (candidateIds.length > 0) {
    const { data: deliveries, error: deliveryError } = await c.admin
      .from("notifications")
      .select("id, payload")
      .eq("channel", "email")
      .eq("status", "sent")
      .filter("payload->>outbox_event_id", "in", `(${candidateIds.join(",")})`);
    if (deliveryError) {
      return { error: "Could not check which events were already emailed. Nothing was approved." };
    }
    deliveredEventIds = (deliveries ?? [])
      .map((delivery: any) => delivery?.payload?.outbox_event_id)
      .filter((value: unknown): value is string => typeof value === "string");
  }

  const candidates: HistoricalApprovalCandidate[] = (rows ?? []).map((row: any) => ({
    id: String(row.id),
    status: String(row.status),
    aggregateId: (row.aggregate_id as string | null) ?? null,
    payload: row.payload,
    delivered: deliveredEventIds.includes(String(row.id)),
  }));

  // The planner is the server-side authority on immutability: it refuses the
  // whole request if any selected event already carries an approval record, so
  // hiding approved rows in the form is only a convenience, never the rule.
  const requestedAt = new Date();
  const plan = planHistoricalApproval({
    orderId,
    selectedEventIds,
    candidates,
    reason: String(formData.get("reason") ?? ""),
    adminConfirmed: formData.get("adminConfirmed") === "on",
    approvedBy: String(c.user?.id ?? ""),
    now: requestedAt,
  });
  if (!plan.ok) return { error: plan.error };

  // The write is one atomic database statement. It re-checks order scope,
  // status, claim, live marker, delivery and "no approval recorded yet" in the
  // same UPDATE that writes, and returns only the ids it approved. If another
  // admin approved the same event a moment earlier, this matches no row, so
  // exactly one approval wins and the original record is never replaced.
  const write = await writeHistoricalApprovals(c.admin, {
    orderId,
    eventIds: plan.approvals.map((item) => item.id),
    approvedBy: String(c.user?.id ?? ""),
    reason: plan.reason,
    now: requestedAt,
  });
  if (!write.ok) return { error: write.error };

  const { approved, skipped } = write;

  if (approved.length === 0) {
    return {
      error:
        "Nothing was approved: those events were already approved, claimed or changed first. Reload the order and try again.",
    };
  }

  const audited = await writeAudit(
    c,
    "order.notifications.approve_historical",
    "order",
    orderId,
    { approved_count: 0 },
    {
      approved,
      approved_count: approved.length,
      skipped_count: skipped.length,
      note: plan.reason,
    },
  );

  revalidatePath(`/admin/orders/${orderId}`);
  const suffix = skipped.length > 0 ? ` ${skipped.length} had already changed and were left alone.` : "";
  const nextStep =
    "Nothing was sent now: approved pending events go out on the next dispatcher run, and an approved event that is already failed also needs requeueing above.";
  if (!audited) {
    return {
      error: `Approved ${approved.length} historical event(s), but the audit entry could not be recorded. Report this so the approval can be logged manually.${suffix}`,
    };
  }
  return { message: `Approved ${approved.length} historical event(s) for dispatch. ${nextStep}${suffix}` };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { fetchPublishedProducts } from "@/lib/catalog";
import type { Product } from "@/lib/products";

export async function getCurrentAccountUser() {
  return getCurrentUser();
}

export async function getAccountProfile() {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { user, profile: null };
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, phone, status, locale")
    .eq("id", user.id)
    .maybeSingle();
  return { user, profile };
}

export async function listAddresses() {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from("addresses")
    .select("id, label, recipient_name, phone, line1, line2, area, district, division, postcode, is_default, created_at")
    .is("deleted_at", null)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function listOrders(page = 1, pageSize = 10, status?: string) {
  const user = await getCurrentUser();
  if (!user) return { orders: [], total: 0 };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { orders: [], total: 0 };
  let q = supabase
    .from("orders")
    .select("id, order_number, status, payment_status, fulfillment_status, total_minor, shipping_minor, placed_at", { count: "exact" })
    .eq("customer_id", user.id)
    .order("placed_at", { ascending: false });
  if (status && status !== "all") q = q.eq("status", status);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, count } = await q.range(from, to);
  return { orders: data ?? [], total: count ?? 0 };
}

export async function getOrderById(id: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data: order } = await supabase
    .from("orders")
    .select("id, order_number, status, payment_status, fulfillment_status, currency, subtotal_minor, discount_minor, shipping_minor, vat_minor, total_minor, shipping_address, phone, email, notes, placed_at")
    .eq("id", id)
    .eq("customer_id", user.id)
    .maybeSingle();
  if (!order) return null;
  const { data: items } = await supabase
    .from("order_items")
    .select("id, product_name, sku, variant_title, unit_price_minor, qty, line_total_minor")
    .eq("order_id", order.id);
  const { data: history } = await supabase
    .from("order_status_history")
    .select("id, from_status, to_status, note, created_at")
    .eq("order_id", order.id)
    .order("created_at", { ascending: true });
  const { data: payments } = await supabase
    .from("payment_records")
    .select("id, method, status, amount_minor, provider_ref, created_at")
    .eq("order_id", order.id);
  return { order, items: items ?? [], history: history ?? [], payments: payments ?? [] };
}

export async function getWishlistProductIds() {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data } = await supabase.from("wishlist_items").select("product_id");
  return (data ?? []).map((r: any) => r.product_id as string);
}

export async function getWishlistProducts(): Promise<Product[]> {
  const ids = await getWishlistProductIds();
  if (ids.length === 0) return [];
  const products = await fetchPublishedProducts();
  const set = new Set(ids);
  return products.filter((p) => set.has(p.id));
}

export async function countOrders() {
  const user = await getCurrentUser();
  if (!user) return 0;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return 0;
  const { count } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", user.id);
  return count ?? 0;
}

export async function countWishlist() {
  const ids = await getWishlistProductIds();
  return ids.length;
}

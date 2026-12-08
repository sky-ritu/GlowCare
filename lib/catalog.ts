/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Product, Tone } from "@/lib/products";

const DESIGN: Record<string, { tone: Tone; tag: string }> = {
  "cloud-milk-cleanser": { tone: "sand", tag: "Best seller" },
  "dewdrop-hydrating-toner": { tone: "blue", tag: "New" },
  "daily-balance-serum": { tone: "green", tag: "Bestseller" },
  "ceramide-comfort-cream": { tone: "pink", tag: "Staff pick" },
  "mineral-veil-spf-30": { tone: "sand", tag: "Daily essential" },
  "soft-reset-exfoliating-serum": { tone: "lav", tag: "Trending" },
  "petal-water-essence": { tone: "pink", tag: "New" },
  "cloudlight-gel-cream": { tone: "blue", tag: "Lightweight" },
  "bright-morning-c-serum": { tone: "sand", tag: "Glow pick" },
  "calm-water-gel-cleanser": { tone: "green", tag: "Gentle" },
  "silk-veil-eye-cream": { tone: "lav", tag: "Editor pick" },
  "sunday-cloud-mask": { tone: "pink", tag: "Ritual favorite" },
};

const CATEGORY_KEY: Record<string, string> = {
  cleanser: "Cleanser",
  toner: "Toner",
  serum: "Serum",
  moisturizer: "Moisturizer",
  sunscreen: "Sunscreen",
  exfoliator: "Exfoliator",
  "eye-care": "Eye Care",
  "face-mask": "Face Mask",
};

export async function loadCatalog(client: any, adminClient: any): Promise<Product[]> {
  if (!client) return [];

  const stockMap = new Map<string, number>();
  if (adminClient) {
    const { data } = await adminClient
      .from("inventory_levels")
      .select("variant_id, on_hand, reserved");
    for (const r of data ?? []) {
      const cur = stockMap.get(r.variant_id) ?? 0;
      stockMap.set(r.variant_id, cur + (r.on_hand ?? 0) - (r.reserved ?? 0));
    }
  }

  const { data: products, error } = await client
    .from("products")
    .select(
      "id, slug, name, short_desc, description, status, rating_avg, rating_count, deleted_at, created_at, " +
        "category:categories!inner(slug, name), " +
        "brand:brands!inner(name), " +
        "variants:product_variants(id, title, size_ml, price_minor, is_default, status)"
    )
    .eq("status", "active")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  if (error || !products) return [];

  const ids = products.map((p: any) => p.id);

  const [skinRes, concernRes, ingRes] = await Promise.all([
    client
      .from("product_skin_types")
      .select("product_id, skin_type:skin_types(name)")
      .in("product_id", ids),
    client
      .from("product_concerns")
      .select("product_id, concern:skin_concerns(name)")
      .in("product_id", ids),
    client
      .from("product_ingredients")
      .select("product_id, ingredient:ingredients(name), sort_order")
      .in("product_id", ids),
  ]);

  const skinByProduct = new Map<string, string[]>();
  for (const r of skinRes.data ?? []) {
    const name = r.skin_type?.name;
    if (!name) continue;
    const arr = skinByProduct.get(r.product_id) ?? [];
    arr.push(name);
    skinByProduct.set(r.product_id, arr);
  }

  const concernByProduct = new Map<string, string[]>();
  for (const r of concernRes.data ?? []) {
    const name = r.concern?.name;
    if (!name) continue;
    const arr = concernByProduct.get(r.product_id) ?? [];
    arr.push(name);
    concernByProduct.set(r.product_id, arr);
  }

  const ingByProduct = new Map<string, string[]>();
  for (const r of (ingRes.data ?? []).sort(
    (a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  )) {
    const name = r.ingredient?.name;
    if (!name) continue;
    const arr = ingByProduct.get(r.product_id) ?? [];
    arr.push(name);
    ingByProduct.set(r.product_id, arr);
  }

  const out: Product[] = [];
  for (const p of products) {
    const variants = (p.variants ?? []).filter((v: any) => v.status === "active");
    const v = variants.find((x: any) => x.is_default) ?? variants[0];
    if (!v) continue;

    const design = {
      tone: ((p.specs?.tone as Tone) ?? DESIGN[p.slug]?.tone ?? "sand") as Tone,
      tag: (p.specs?.tag as string) ?? DESIGN[p.slug]?.tag ?? "",
    };
    const categoryKey = CATEGORY_KEY[p.category?.slug] ?? p.category?.name ?? "";

    out.push({
      id: p.id,
      slug: p.slug,
      brand: p.brand?.name ?? "GlowCare",
      name: p.name,
      category: categoryKey,
      priceMinor: Number(v.price_minor),
      rating: Number(p.rating_avg ?? 0),
      reviews: Number(p.rating_count ?? 0),
      skin: skinByProduct.get(p.id) ?? [],
      concerns: concernByProduct.get(p.id) ?? [],
      ingredients: ingByProduct.get(p.id) ?? [],
      description: p.description ?? p.short_desc ?? "",
      size: v.title ?? (v.size_ml ? `${v.size_ml} ml` : ""),
      tone: design.tone,
      tag: design.tag,
      stock: stockMap.get(v.id) ?? 0,
    });
  }
  return out;
}

export async function fetchPublishedProducts(): Promise<Product[]> {
  const supabase = await createSupabaseServerClient();
  let admin: any = null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    const { createClient } = await import("@supabase/supabase-js");
    admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return loadCatalog(supabase, admin);
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const list = await fetchPublishedProducts();
  return list.find((p) => p.slug === slug) ?? null;
}

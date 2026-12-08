"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminContext, writeAudit } from "@/lib/admin";

export type SettingsState = { error?: string; message?: string };

const settingsSchema = z.object({
  storeName: z.string().trim().min(1).max(120),
  contactEmail: z.string().trim().email().or(z.literal("")).optional(),
  contactPhone: z.string().trim().max(30).optional(),
  currency: z.string().trim().length(3),
  locale: z.string().trim().min(2).max(10),
  announcement: z.string().trim().max(500).optional(),
  freeShippingThreshold: z.string().trim().optional(),
  vatEnabled: z.string().optional(),
  vatRate: z.string().trim().optional(),
  returnsWindowDays: z.string().trim().optional(),
  returnsCustomerPaysShipping: z.string().optional(),
  paymentMode: z.enum(["auto_paid", "manual", "random"]),
});

function numberOrNull(value: string | undefined) {
  if (!value || value.trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export async function updateSettingsAction(formData: FormData): Promise<void> {
  const c = await getAdminContext("settings.write");
  if (!c) throw new Error("Not authorized.");

  const parsed = settingsSchema.safeParse({
    storeName: formData.get("storeName"),
    contactEmail: formData.get("contactEmail"),
    contactPhone: formData.get("contactPhone"),
    currency: formData.get("currency"),
    locale: formData.get("locale"),
    announcement: formData.get("announcement"),
    freeShippingThreshold: formData.get("freeShippingThreshold"),
    vatEnabled: formData.get("vatEnabled"),
    vatRate: formData.get("vatRate"),
    returnsWindowDays: formData.get("returnsWindowDays"),
    returnsCustomerPaysShipping: formData.get("returnsCustomerPaysShipping"),
    paymentMode: formData.get("paymentMode"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid settings.");

  const { data: before } = await c.admin.from("settings").select("key, value").in("key", [
    "store.name", "store.contact_email", "store.contact_phone", "store.currency", "store.locale",
    "store.announcement", "shipping.free_shipping_threshold_minor", "vat.enabled", "vat.rate",
    "returns.window_days", "returns.customer_pays_shipping", "payments.simulated_mode",
  ]);

  const entries = [
    { key: "store.name", value: JSON.stringify(parsed.data.storeName), description: "Store name", is_public: true },
    { key: "store.contact_email", value: JSON.stringify(parsed.data.contactEmail ?? ""), description: "Store contact email", is_public: true },
    { key: "store.contact_phone", value: JSON.stringify(parsed.data.contactPhone ?? ""), description: "Store contact phone", is_public: true },
    { key: "store.currency", value: JSON.stringify(parsed.data.currency), description: "Storefront currency", is_public: true },
    { key: "store.locale", value: JSON.stringify(parsed.data.locale), description: "Content locale", is_public: true },
    { key: "store.announcement", value: JSON.stringify(parsed.data.announcement ?? ""), description: "Homepage announcement", is_public: true },
    { key: "shipping.free_shipping_threshold_minor", value: JSON.stringify(numberOrNull(parsed.data.freeShippingThreshold)), description: "Free-shipping threshold in poisha", is_public: false },
    { key: "vat.enabled", value: JSON.stringify(parsed.data.vatEnabled === "on"), description: "VAT disabled until verified", is_public: false },
    { key: "vat.rate", value: JSON.stringify(numberOrNull(parsed.data.vatRate)), description: "VAT percentage", is_public: false },
    { key: "returns.window_days", value: JSON.stringify(numberOrNull(parsed.data.returnsWindowDays)), description: "Return window in days", is_public: false },
    { key: "returns.customer_pays_shipping", value: JSON.stringify(parsed.data.returnsCustomerPaysShipping === "on"), description: "Customer pays return shipping", is_public: false },
    { key: "payments.simulated_mode", value: JSON.stringify(parsed.data.paymentMode), description: "Simulated payment mode", is_public: false },
  ];

  for (const entry of entries) {
    const { error } = await c.admin.from("settings").upsert({
      key: entry.key,
      value: JSON.parse(entry.value),
      description: entry.description,
      is_public: entry.is_public,
      updated_by: c.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" });
    if (error) throw new Error(error.message);
  }

  await writeAudit(c, "settings.update", "settings", null, before ?? [], entries);
  revalidatePath("/admin/settings");

}

const shippingMethodSchema = z.object({
  baseMinor: z.string().trim(),
  etaText: z.string().trim().max(120).optional(),
  isActive: z.string().optional(),
});

export async function updateShippingMethodAction(methodId: string, formData: FormData): Promise<void> {
  const c = await getAdminContext("settings.write");
  if (!c) throw new Error("Not authorized.");

  const parsed = shippingMethodSchema.safeParse({
    baseMinor: formData.get("baseMinor"),
    etaMin: formData.get("etaMin"),
    etaMax: formData.get("etaMax"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) throw new Error("Invalid shipping method.");

  const base = Number(parsed.data.baseMinor);
  if (!Number.isFinite(base) || base < 0) {
    throw new Error("Invalid shipping values.");
  }

  const { data: before } = await c.admin.from("shipping_methods").select("*").eq("id", methodId).maybeSingle();
  const { error } = await c.admin.from("shipping_methods").update({
    base_rate_minor: base,
    eta_text: parsed.data.etaText || null,
    is_active: parsed.data.isActive === "on",
    updated_at: new Date().toISOString(),
  }).eq("id", methodId);
  if (error) throw new Error(error.message);

  await writeAudit(c, "shipping_method.update", "shipping_method", methodId, before, { base, etaText: parsed.data.etaText, isActive: parsed.data.isActive === "on" });
  revalidatePath("/admin/settings");

}
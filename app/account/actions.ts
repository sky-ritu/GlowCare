/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export type AccountState = { error?: string; message?: string } | null;

const DIVISIONS = [
  "Dhaka", "Chattogram", "Rajshahi", "Khulna", "Barishal", "Sylhet", "Rangpur", "Mymensingh",
] as const;

const addressSchema = z.object({
  label: z.string().trim().max(20).optional().or(z.literal("")),
  recipientName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(24),
  division: z.enum(DIVISIONS),
  district: z.string().trim().min(2).max(60),
  area: z.string().trim().max(80).optional().or(z.literal("")),
  line1: z.string().trim().min(10).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  postcode: z.string().trim().max(10).optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

function firstIssue(error: z.ZodError): AccountState {
  return { error: error.issues[0]?.message ?? "Check the form and try again." };
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("880")) return `+${digits}`;
  if (digits.startsWith("0")) return `+88${digits}`;
  if (digits.startsWith("1")) return `+880${digits}`;
  return raw.trim();
}

export async function updateProfileAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Accounts are not connected." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to continue." };

  const parsed = z
    .object({
      fullName: z.string().trim().min(1).max(120),
      phone: z.string().trim().max(24).optional().or(z.literal("")),
    })
    .safeParse({ fullName: formData.get("fullName"), phone: formData.get("phone") });
  if (!parsed.success) return firstIssue(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Accounts are not connected." };

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone || null })
    .eq("id", user.id);
  if (error) return { error: "Could not update profile." };

  revalidatePath("/account");
  revalidatePath("/account/profile");
  return { message: "Profile updated." };
}

export async function addAddressAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Accounts are not connected." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to continue." };

  const parsed = addressSchema.safeParse({
    label: formData.get("label"),
    recipientName: formData.get("recipientName"),
    phone: formData.get("phone"),
    division: formData.get("division"),
    district: formData.get("district"),
    area: formData.get("area"),
    line1: formData.get("line1"),
    line2: formData.get("line2"),
    postcode: formData.get("postcode"),
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) return firstIssue(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Accounts are not connected." };

  const phone = normalizePhone(parsed.data.phone);

  // If setting default, unset others first.
  if (parsed.data.isDefault) {
    await supabase.from("addresses").update({ is_default: false }).eq("user_id", user.id);
  }

  const { error } = await supabase.from("addresses").insert({
    user_id: user.id,
    label: parsed.data.label || "Home",
    recipient_name: parsed.data.recipientName,
    phone,
    line1: parsed.data.line1,
    line2: parsed.data.line2 || null,
    area: parsed.data.area || null,
    district: parsed.data.district,
    division: parsed.data.division,
    postcode: parsed.data.postcode || null,
    is_default: parsed.data.isDefault ?? false,
  });
  if (error) return { error: "Could not save address." };

  revalidatePath("/account/addresses");
  return { message: "Address saved." };
}

export async function updateAddressAction(id: string, _prev: AccountState, formData: FormData): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Accounts are not connected." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to continue." };

  const parsed = addressSchema.safeParse({
    label: formData.get("label"),
    recipientName: formData.get("recipientName"),
    phone: formData.get("phone"),
    division: formData.get("division"),
    district: formData.get("district"),
    area: formData.get("area"),
    line1: formData.get("line1"),
    line2: formData.get("line2"),
    postcode: formData.get("postcode"),
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) return firstIssue(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Accounts are not connected." };

  const phone = normalizePhone(parsed.data.phone);

  if (parsed.data.isDefault) {
    await supabase.from("addresses").update({ is_default: false }).eq("user_id", user.id);
  }

  const { error } = await supabase
    .from("addresses")
    .update({
      label: parsed.data.label || "Home",
      recipient_name: parsed.data.recipientName,
      phone,
      line1: parsed.data.line1,
      line2: parsed.data.line2 || null,
      area: parsed.data.area || null,
      district: parsed.data.district,
      division: parsed.data.division,
      postcode: parsed.data.postcode || null,
      is_default: parsed.data.isDefault ?? false,
    })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: "Could not update address." };

  revalidatePath("/account/addresses");
  return { message: "Address updated." };
}

export async function deleteAddressAction(id: string): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Accounts are not connected." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to continue." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Accounts are not connected." };

  const { error } = await supabase
    .from("addresses")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: "Could not delete address." };

  revalidatePath("/account/addresses");
  return { message: "Address removed." };
}

export async function setDefaultAddressAction(id: string): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Accounts are not connected." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to continue." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Accounts are not connected." };

  await supabase.from("addresses").update({ is_default: false }).eq("user_id", user.id);
  const { error } = await supabase.from("addresses").update({ is_default: true }).eq("id", id).eq("user_id", user.id);
  if (error) return { error: "Could not set default." };
  revalidatePath("/account/addresses");
  return { message: "Default address updated." };
}

export async function toggleWishlistAction(productId: string): Promise<{ ok: boolean; wished: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, wished: false, error: "Accounts not connected." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, wished: false, error: "Sign in to save wishlist." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, wished: false, error: "Accounts not connected." };

  const { data: existing } = await supabase
    .from("wishlist_items")
    .select("user_id")
    .eq("user_id", user.id)
    .eq("product_id", productId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase.from("wishlist_items").delete().eq("user_id", user.id).eq("product_id", productId);
    if (error) return { ok: false, wished: true, error: "Could not update wishlist." };
    revalidatePath("/account/wishlist");
    return { ok: true, wished: false };
  }
  const { error } = await supabase.from("wishlist_items").insert({ user_id: user.id, product_id: productId });
  if (error) return { ok: false, wished: false, error: "Could not update wishlist." };
  revalidatePath("/account/wishlist");
  return { ok: true, wished: true };
}

export async function getWishlistIdsAction(): Promise<string[]> {
  if (!isSupabaseConfigured()) return [];
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data } = await supabase.from("wishlist_items").select("product_id");
  return (data ?? []).map((r: any) => r.product_id as string);
}

export async function mergeWishlistAction(productIds: string[]): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const user = await getCurrentUser();
  if (!user || productIds.length === 0) return;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  for (const pid of productIds) {
    await supabase.from("wishlist_items").upsert({ user_id: user.id, product_id: pid }, { onConflict: "user_id,product_id" });
  }
  revalidatePath("/account/wishlist");
}

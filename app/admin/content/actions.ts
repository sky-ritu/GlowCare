/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminContext, writeAudit } from "@/lib/admin";

export type ContentState = { error?: string; message?: string };

const pageSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  slug: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  bodyMd: z.string().max(20000),
  status: z.enum(["draft", "published", "archived"]),
  seoTitle: z.string().trim().max(200).optional(),
  seoDescription: z.string().trim().max(500).optional(),
});

export async function saveCmsPageAction(formData: FormData): Promise<void> {
  const c = await getAdminContext("content.write");
  if (!c) {
    throw new Error("Not authorized.");
  }

  const parsed = pageSchema.safeParse({
    id: formData.get("id"),
    slug: formData.get("slug"),
    title: formData.get("title"),
    bodyMd: formData.get("bodyMd"),
    status: formData.get("status"),
    seoTitle: formData.get("seoTitle"),
    seoDescription: formData.get("seoDescription"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid page.");

  const id = parsed.data.id || undefined;
  const publishedAt = parsed.data.status === "published" ? new Date().toISOString() : null;
  const payload = {
    slug: parsed.data.slug,
    title: parsed.data.title,
    body_md: parsed.data.bodyMd,
    status: parsed.data.status,
    seo_title: parsed.data.seoTitle || null,
    seo_description: parsed.data.seoDescription || null,
    published_at: publishedAt,
    updated_at: new Date().toISOString(),
  };

  let before: any = null;
  if (id) {
    const { data } = await c.admin.from("cms_pages").select("*").eq("id", id).maybeSingle();
    before = data;
    const { error } = await c.admin.from("cms_pages").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await c.admin.from("cms_pages").insert(payload);
    if (error) throw new Error(error.message);
  }

  await writeAudit(c, id ? "cms_page.update" : "cms_page.create", "cms_page", id ?? null, before, payload);
  revalidatePath("/admin/content");

}

const bannerSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(1).max(200),
  linkUrl: z.string().trim().max(500).optional(),
  placement: z.string().trim().min(1).max(80),
  sortOrder: z.string().trim(),
  isActive: z.string().optional(),
});

export async function saveBannerAction(formData: FormData): Promise<void> {
  const c = await getAdminContext("content.write");
  if (!c) throw new Error("Not authorized.");

  const parsed = bannerSchema.safeParse({
    id: formData.get("id"),
    title: formData.get("title"),
    linkUrl: formData.get("linkUrl"),
    placement: formData.get("placement"),
    sortOrder: formData.get("sortOrder"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid banner.");

  const id = parsed.data.id || undefined;
  const payload = {
    title: parsed.data.title,
    link_url: parsed.data.linkUrl || null,
    placement: parsed.data.placement,
    sort_order: Number(parsed.data.sortOrder || "0"),
    is_active: parsed.data.isActive === "on",
    updated_at: new Date().toISOString(),
  };

  let before: any = null;
  if (id) {
    const { data } = await c.admin.from("banners").select("*").eq("id", id).maybeSingle();
    before = data;
    const { error } = await c.admin.from("banners").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await c.admin.from("banners").insert(payload);
    if (error) throw new Error(error.message);
  }

  await writeAudit(c, id ? "banner.update" : "banner.create", "banner", id ?? null, before, payload);
  revalidatePath("/admin/content");

}

const faqSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  question: z.string().trim().min(1).max(500),
  answerMd: z.string().max(10000),
  category: z.string().trim().max(80).optional(),
  sortOrder: z.string().trim(),
  isActive: z.string().optional(),
});

export async function saveFaqAction(formData: FormData): Promise<void> {
  const c = await getAdminContext("content.write");
  if (!c) throw new Error("Not authorized.");

  const parsed = faqSchema.safeParse({
    id: formData.get("id"),
    question: formData.get("question"),
    answerMd: formData.get("answerMd"),
    category: formData.get("category"),
    sortOrder: formData.get("sortOrder"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid FAQ.");

  const id = parsed.data.id || undefined;
  const payload = {
    question: parsed.data.question,
    answer_md: parsed.data.answerMd,
    category: parsed.data.category || null,
    sort_order: Number(parsed.data.sortOrder || "0"),
    is_active: parsed.data.isActive === "on",
    updated_at: new Date().toISOString(),
  };

  let before: any = null;
  if (id) {
    const { data } = await c.admin.from("faqs").select("*").eq("id", id).maybeSingle();
    before = data;
    const { error } = await c.admin.from("faqs").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await c.admin.from("faqs").insert(payload);
    if (error) throw new Error(error.message);
  }

  await writeAudit(c, id ? "faq.update" : "faq.create", "faq", id ?? null, before, payload);
  revalidatePath("/admin/content");

}
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAdminContext } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { randomUUID } from "node:crypto";

import { ALLOWED_UPLOAD_TYPES, validateUploadInput } from "@/lib/uploads";

const MAX_BYTES = 5 * 1024 * 1024;

const bodySchema = z.object({
  productId: z.string().uuid(),
  fileName: z.string().min(1).max(120),
  contentType: z.string(),
  size: z.number().int().positive().max(MAX_BYTES),
});

export async function POST(request: NextRequest) {
  const ctx = await getAdminContext("catalogue.write");
  if (!ctx) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Storage not configured." }, { status: 503 });

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
  }
  const { productId, fileName, contentType, size } = parsed.data;
  const uploadCheck = validateUploadInput({ contentType, fileName, size });
  if (!uploadCheck.ok) {
    return NextResponse.json({ error: uploadCheck.reason }, { status: uploadCheck.status });
  }

  // Verify the product exists and is not deleted.
  const { data: product } = await admin
    .from("products")
    .select("id")
    .eq("id", productId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const bucket = "product-images";
  const { data: buckets } = await admin.storage.listBuckets();
  if (!buckets?.some((b) => b.name === bucket)) {
    // Enforce the same limits at the storage layer as the signing route, so a
    // signed URL cannot be used to upload another type or a larger file.
    await admin.storage.createBucket(bucket, {
      public: true,
      fileSizeLimit: MAX_BYTES,
      allowedMimeTypes: Array.from(ALLOWED_UPLOAD_TYPES),
    });
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${productId}/${randomUUID()}-${safeName}`;
  const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? "Could not sign upload." }, { status: 500 });
  }

  return NextResponse.json({ signedUrl: data.signedUrl, path, token: data.token });
}
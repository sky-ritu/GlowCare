import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function checkRateLimit(
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; count: number }> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { allowed: true, count: 0 };

  const now = new Date();
  const windowStart = new Date(
    Math.floor(now.getTime() / (windowSeconds * 1000)) * (windowSeconds * 1000),
  );

  const { data, error } = await admin.rpc("bump_rate_limit", {
    p_bucket: bucket,
    p_window_start: windowStart.toISOString(),
  });

  if (error || typeof data !== "number") {
    // Fail open on limiter errors to avoid blocking legitimate traffic.
    return { allowed: true, count: 0 };
  }

  return { allowed: data <= limit, count: data };
}
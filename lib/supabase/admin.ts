import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * Service client (secret key or legacy service_role key). Bypasses RLS, so it
 * must only be used after an explicit permission check and never in client
 * components or NEXT_PUBLIC_* variables. Returns null when unconfigured.
 */
export function createSupabaseAdminClient() {
  const env = getSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env || !serviceKey) return null;

  return createClient(env.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

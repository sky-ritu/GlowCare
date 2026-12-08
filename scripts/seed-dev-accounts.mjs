#!/usr/bin/env node
/**
 * Creates the fixed development accounts from Requirements §14 and attaches the
 * enabled staff roles. Uses the Auth admin API (service role), never raw SQL
 * against auth.users.
 *
 * Refuses to run in production, and requires DEV_SEED_ALLOW=true.
 *   DEV_SEED_ALLOW=true node scripts/seed-dev-accounts.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (!process.env[key]) process.env[key] = raw.replace(/^["']|["']$/g, "");
  }
}

loadEnvLocal();

if (process.env.NODE_ENV === "production") {
  console.error("Refused: dev accounts are never seeded in production.");
  process.exit(1);
}
if (process.env.DEV_SEED_ALLOW !== "true") {
  console.error("Refused: set DEV_SEED_ALLOW=true to seed development accounts.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  process.exit(1);
}

const PASSWORD = "GlowcareDemo!2026"; // dev/staging only — documented in supabase/README.md
const ACCOUNTS = [
  { email: "customer@glowcare.test", fullName: "Nusrat Jahan", role: null, staff: null },
  { email: "admin@glowcare.test", fullName: "GlowCare Admin", role: "super_admin", staff: "Store owner" },
  { email: "catalog@glowcare.test", fullName: "Catalogue Manager", role: "catalog_manager", staff: "Catalog manager" },
  { email: "support@glowcare.test", fullName: "Support Agent", role: "support_agent", staff: "Support agent" },
];

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: list, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listError) {
  console.error("Could not list users:", listError.message);
  process.exit(1);
}

const byEmail = new Map((list?.users ?? []).map((user) => [user.email, user]));
const created = [];

for (const account of ACCOUNTS) {
  let user = byEmail.get(account.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: account.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    });
    if (error) {
      console.error(`Failed to create ${account.email}:`, error.message);
      process.exit(1);
    }
    user = data.user;
  }
  created.push(account.email);

  const { error: profileError } = await admin
    .from("profiles")
    .update({ full_name: account.fullName })
    .eq("id", user.id);
  if (profileError) console.warn(`Profile update skipped for ${account.email}: ${profileError.message}`);

  if (account.role) {
    const { error: staffError } = await admin
      .from("staff_profiles")
      .upsert({ user_id: user.id, display_name: account.fullName, job_title: account.staff, status: "active" });
    if (staffError) {
      console.error(`Staff profile failed for ${account.email}:`, staffError.message);
      process.exit(1);
    }

    const { data: role, error: roleError } = await admin
      .from("roles")
      .select("id")
      .eq("key", account.role)
      .single();
    if (roleError || !role) {
      console.error(`Role ${account.role} not found — run the seed migration first.`);
      process.exit(1);
    }

    const { error: assignError } = await admin
      .from("user_roles")
      .upsert({ user_id: user.id, role_id: role.id }, { onConflict: "user_id,role_id" });
    if (assignError) {
      console.error(`Role assignment failed for ${account.email}:`, assignError.message);
      process.exit(1);
    }
  }
}

console.log("Dev accounts ready:");
for (const email of created) console.log(`  ${email}  (password: ${PASSWORD})`);

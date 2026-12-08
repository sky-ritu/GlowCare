#!/usr/bin/env node
/**
 * Hosted verification for the Phase 2 exit criteria:
 * real Supabase Auth sign-in for two accounts, cross-account isolation through
 * PostgREST/RLS, and staff-table denial for customers.
 *
 * Requires .env.local with the project URL, anon key and service-role key, and
 * DEV_SEED_ALLOW=true. Creates two temporary users and removes them afterwards.
 *
 *   DEV_SEED_ALLOW=true node scripts/verify-hosted-rls.mjs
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
  console.error("Refused: run this against a development project, never production.");
  process.exit(1);
}
if (process.env.DEV_SEED_ALLOW !== "true") {
  console.error("Refused: set DEV_SEED_ALLOW=true to run the hosted verification.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !serviceKey) {
  console.error("Missing Supabase environment variables in .env.local.");
  process.exit(1);
}

const stamp = Date.now().toString(36);
const PASSWORD = "GlowcareRls!2026";
const accountA = { email: `rls-a-${stamp}@glowcare.test`, name: "RLS Ayesha" };
const accountB = { email: `rls-b-${stamp}@glowcare.test`, name: "RLS Bashir" };

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const checks = [];
let failures = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  checks.push({ ok, name, actual, expected });
};

function clientFor() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

const { data: product, error: productError } = await admin
  .from("products")
  .select("id, slug")
  .eq("slug", "cloud-milk-cleanser")
  .single();
if (productError || !product) {
  console.error("Catalogue not seeded — run the seed migration first:", productError?.message);
  process.exit(1);
}

const created = [];
async function makeUser(account) {
  const { data, error } = await admin.auth.admin.createUser({
    email: account.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: account.name },
  });
  if (error) throw new Error(`createUser ${account.email}: ${error.message}`);
  created.push(data.user.id);
  return data.user.id;
}

const idA = await makeUser(accountA);
const idB = await makeUser(accountB);

const signIn = async (account) => {
  const client = clientFor();
  const { data, error } = await client.auth.signInWithPassword({ email: account.email, password: PASSWORD });
  if (error) throw new Error(`signIn ${account.email}: ${error.message}`);
  return { client, user: data.user };
};

const a = await signIn(accountA);
const b = await signIn(accountB);
check("real auth: A signed in", Boolean(a.user), true);
check("real auth: B signed in with a different id", a.user.id !== b.user.id, true);

check("A sees 12 active products as an authenticated user", (await a.client.from("products").select("id", { count: "exact" })).count, 12);

const { error: wishInsertError } = await a.client.from("wishlist_items").insert({ user_id: a.user.id, product_id: product.id });
check("A can insert own wishlist item", wishInsertError, null);

const aWish = await a.client.from("wishlist_items").select("product_id");
const bWish = await b.client.from("wishlist_items").select("product_id");
check("A reads own wishlist", aWish.data?.length ?? 0, 1);
check("B cannot read A's wishlist", bWish.data?.length ?? 0, 0);

const { error: addressError } = await a.client.from("addresses").insert({
  user_id: a.user.id,
  recipient_name: "RLS Ayesha",
  phone: "+8801700000011",
  line1: "12 Road 5",
  district: "Dhaka",
  division: "Dhaka",
});
check("A can insert own address", addressError, null);
const bAddresses = await b.client.from("addresses").select("id");
check("B cannot read A's address", bAddresses.data?.length ?? 0, 0);

const aProfiles = await a.client.from("profiles").select("id");
const bProfiles = await b.client.from("profiles").select("id");
check("A profile query returns only A", aProfiles.data?.map((r) => r.id), [a.user.id]);
check("B profile query returns only B", bProfiles.data?.map((r) => r.id), [b.user.id]);

const aOrders = await admin.from("orders").insert({
  order_number: `GC-RLS-${stamp}`,
  customer_id: idA,
  phone: "+8801700000011",
  status: "confirmed",
  placed_at: new Date().toISOString(),
}).select("id").single();
check("service role can insert an order", aOrders.error, null);

const seenByA = await a.client.from("orders").select("order_number");
const seenByB = await b.client.from("orders").select("order_number");
check("A sees own order", seenByA.data?.map((r) => r.order_number), [`GC-RLS-${stamp}`]);
check("B sees none of A's orders", seenByB.data?.length ?? 0, 0);

const settings = await a.client.from("settings").select("key");
check("customer sees only public settings", settings.data?.map((r) => r.key).sort(), ["store.country", "store.currency", "store.locale"]);

const staffTable = await a.client.from("roles").select("key");
check("customer denied staff roles table", Boolean(staffTable.error), true);

const auditTable = await a.client.from("audit_logs").select("id");
check("customer denied audit_logs", Boolean(auditTable.error), true);

const forged = await a.client.from("profiles").insert({ id: idB, full_name: "Mallory" });
check("customer cannot insert another profile", Boolean(forged.error), true);

const aWishB = await a.client.from("wishlist_items").insert({ user_id: idB, product_id: product.id });
check("A cannot write B's wishlist", Boolean(aWishB.error), true);

// Cleanup (cascade removes profiles, wishlists, addresses, orders)
for (const id of created) await admin.auth.admin.deleteUser(id);

console.log(JSON.stringify({ project: url, failures, checks }, null, 2));
process.exit(failures === 0 ? 0 : 1);

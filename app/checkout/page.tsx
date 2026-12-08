import CheckoutClient from "@/components/CheckoutClient";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata = { title: "Checkout — GlowCare" };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const user = await getCurrentUser();
  return <CheckoutClient accountEmail={user?.email ?? null} />;
}

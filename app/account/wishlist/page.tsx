/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { getWishlistProducts } from "@/lib/account";
import AccountWishlistClient from "@/components/AccountWishlistClient";

export const metadata = { title: "Wishlist — GlowCare" };
export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/wishlist");

  const products = await getWishlistProducts();
  return (
    <div className="auth-wrap" style={{ maxWidth: 900 }}>
      <div className="routine-form">
        <span className="eyebrow">Wishlist</span>
        <h1>Saved products.</h1>
        <AccountWishlistClient products={products as any} />
      </div>
    </div>
  );
}

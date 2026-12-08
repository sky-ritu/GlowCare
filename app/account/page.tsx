/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { getAccountProfile, countOrders, getWishlistProductIds } from "@/lib/account";
import { formatBDT } from "@/lib/format";

export const metadata = { title: "Your account — GlowCare" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account");

  const { profile } = (await getAccountProfile()) ?? { profile: null };
  const ordersCount = await countOrders();
  const wishlistCount = (await getWishlistProductIds()).length;

  return (
    <div className="auth-wrap" style={{ maxWidth: 920 }}>
      <div className="routine-form">
        <span className="eyebrow">Your GlowCare</span>
        <h1>Hello{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</h1>
        <p>Manage your orders, addresses, wishlist and profile.</p>

        {!configured || !user ? (
          <p>Accounts are not connected yet.</p>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginTop: 18 }}>
              <div className="account-facts" style={{ padding: 12 }}>
                <dt>Orders</dt>
                <dd>{ordersCount}</dd>
              </div>
              <div className="account-facts" style={{ padding: 12 }}>
                <dt>Wishlist</dt>
                <dd>{wishlistCount}</dd>
              </div>
              <div className="account-facts" style={{ padding: 12 }}>
                <dt>Email</dt>
                <dd style={{ fontSize: 12 }}>{user.email ?? "—"}</dd>
              </div>
              <div className="account-facts" style={{ padding: 12 }}>
                <dt>Phone</dt>
                <dd style={{ fontSize: 12 }}>{profile?.phone ?? "Not added"}</dd>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
              <Link className="btn" href="/account/orders">My orders</Link>
              <Link className="btn ghost" href="/account/addresses">Addresses</Link>
              <Link className="btn ghost" href="/account/wishlist">Wishlist</Link>
              <Link className="btn ghost" href="/account/profile">Profile</Link>
              <Link className="btn ghost" href="/account/preferences">Settings</Link>
            </div>

            <div style={{ marginTop: 24 }}>
              <h3>Recent orders</h3>
              <RecentOrders />
            </div>

            <form action={signOut} style={{ marginTop: 24 }}>
              <button className="btn ghost" type="submit">Sign out</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

async function RecentOrders() {
  const { listOrders } = await import("@/lib/account");
  const { orders } = await listOrders(1, 5);
  if (orders.length === 0) {
    return <p style={{ color: "var(--muted)", fontSize: 13 }}>No orders yet.</p>;
  }
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
      {orders.map((o: any) => (
        <Link key={o.id} href={`/account/orders/${o.id}`} style={{ display: "flex", justifyContent: "space-between", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", textDecoration: "none", color: "inherit" }}>
          <span>{o.order_number}</span>
          <span style={{ color: "var(--muted)" }}>{o.status} · {formatBDT(Number(o.total_minor))}</span>
        </Link>
      ))}
    </div>
  );
}

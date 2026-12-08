import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAdminContext, getAdminDashboard, hasPermission } from "@/lib/admin";

export const metadata = { title: "Admin — GlowCare" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const configured = isSupabaseConfigured();
  const ctx = configured ? await getAdminContext() : null;

  if (configured && !ctx) {
    // not signed in or not staff
    const { getCurrentUser } = await import("@/lib/supabase/server");
    const user = configured ? await getCurrentUser() : null;
    if (configured && !user) redirect("/login?next=/admin");
  }

  const dashboard = ctx && hasPermission(ctx, "catalogue.read") ? await getAdminDashboard() : null;

  return (
    <div className="auth-wrap">
      <div className="routine-form">
        <span className="eyebrow">Staff</span>
        <h1>GlowCare admin.</h1>

        {!configured ? (
          <SetupNotice />
        ) : !ctx ? (
          <>
            <p className="notice" role="alert" style={{ color: "#b91c1c" }}>
              Your account does not have admin access.
            </p>
            <Link className="btn ghost" href="/account" style={{ marginTop: 14 }}>
              Back to your account
            </Link>
          </>
        ) : (
          <>
            <p>
              Signed in as <strong>{ctx.staff.display_name || ctx.user?.email}</strong> —{" "}
              {ctx.roles.join(", ")}.
            </p>

            {dashboard ? (
              <dl className="account-facts" style={{ marginTop: 12 }}>
                <div><dt>Products</dt><dd>{dashboard.productCounts.total} ({dashboard.productCounts.active} active, {dashboard.productCounts.draft} draft, {dashboard.productCounts.archived} archived)</dd></div>
                <div><dt>Categories</dt><dd>{dashboard.categoryCount}</dd></div>
                <div><dt>Inventory rows</dt><dd>{dashboard.inventoryRows}</dd></div>
                <div><dt>Low stock</dt><dd>{dashboard.lowStock}</dd></div>
                <div><dt>Stock movements</dt><dd>{dashboard.movementCount}</dd></div>
                <div><dt>Orders</dt><dd>{dashboard.orderCount}</dd></div>
                <div><dt>Revenue (poisha)</dt><dd>{dashboard.revenueMinor}</dd></div>
                <div><dt>AOV (poisha)</dt><dd>{dashboard.aovMinor}</dd></div>
                <div><dt>Pending returns</dt><dd>{dashboard.pendingReturns}</dd></div>
                <div><dt>Open tickets</dt><dd>{dashboard.openTickets}</dd></div>
              </dl>
            ) : null}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
              {hasPermission(ctx, "catalogue.read") ? (
                <Link className="btn" href="/admin/catalog">Catalogue</Link>
              ) : null}
              {hasPermission(ctx, "catalogue.write") ? (
                <Link className="btn ghost" href="/admin/catalog/new">New product</Link>
              ) : null}
              {hasPermission(ctx, "catalogue.read") ? (
                <Link className="btn ghost" href="/admin/categories">Categories</Link>
              ) : null}
              {hasPermission(ctx, "catalogue.read") ? (
                <Link className="btn ghost" href="/admin/inventory">Inventory</Link>
              ) : null}
              {hasPermission(ctx, "orders.read") ? (
                <Link className="btn ghost" href="/admin/orders">Orders</Link>
              ) : null}
              {hasPermission(ctx, "content.write") ? (
                <Link className="btn ghost" href="/admin/content">Content</Link>
              ) : null}
              {hasPermission(ctx, "reports.read") ? (
                <Link className="btn ghost" href="/admin/reports">Reports</Link>
              ) : null}
              {hasPermission(ctx, "settings.write") ? (
                <Link className="btn ghost" href="/admin/settings">Settings</Link>
              ) : null}
            </div>

            <form action={signOut} style={{ marginTop: 18 }}>
              <button className="btn" type="submit">Sign out</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

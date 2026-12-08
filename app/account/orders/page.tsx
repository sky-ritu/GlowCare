/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { listOrders } from "@/lib/account";
import { formatBDT } from "@/lib/format";

export const metadata = { title: "My orders — GlowCare" };
export const dynamic = "force-dynamic";

const STATUSES = ["all", "pending", "confirmed", "processing", "shipped", "delivered", "completed", "cancelled"];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/orders");

  const { page: pageParam, status } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? "1"));
  const pageSize = 10;
  const { orders, total } = await listOrders(page, pageSize, status ?? "all");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="auth-wrap" style={{ maxWidth: 900 }}>
      <div className="routine-form">
        <span className="eyebrow">My orders</span>
        <h1>Order history.</h1>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {STATUSES.map((s) => (
            <Link
              key={s}
              href={`/account/orders?page=1&status=${s}`}
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: (status ?? "all") === s ? "var(--sage-dark)" : "transparent",
                color: (status ?? "all") === s ? "#fff" : "inherit",
                textDecoration: "none",
                fontSize: 12,
              }}
            >
              {s}
            </Link>
          ))}
        </div>

        {orders.length === 0 ? (
          <p style={{ color: "var(--muted)", marginTop: 16 }}>No orders found.</p>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
            {orders.map((o: any) => (
              <Link key={o.id} href={`/account/orders/${o.id}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", border: "1px solid var(--line)", borderRadius: 12, padding: "12px 14px", textDecoration: "none", color: "inherit" }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{o.order_number}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    {new Date(o.placed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {o.status} · {o.payment_status}
                  </div>
                </div>
                <div style={{ fontWeight: 600 }}>{formatBDT(Number(o.total_minor))}</div>
              </Link>
            ))}
          </div>
        )}

        {totalPages > 1 ? (
          <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 18 }}>
            {page > 1 ? <Link className="btn ghost small" href={`/account/orders?page=${page - 1}&status=${status ?? "all"}`}>Previous</Link> : null}
            <span style={{ alignSelf: "center", fontSize: 13 }}>Page {page} of {totalPages}</span>
            {page < totalPages ? <Link className="btn ghost small" href={`/account/orders?page=${page + 1}&status=${status ?? "all"}`}>Next</Link> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

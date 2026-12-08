/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext, listAdminOrders } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; paymentStatus?: string; paymentMethod?: string; contactEmail?: string; dateFrom?: string; dateTo?: string; sort?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await getAdminContext("orders.read");
  if (!ctx) redirect("/admin");

  const page = Number(sp.page ?? 1);
  const pageSize = 20;
  const { orders, total } = await listAdminOrders({
    q: sp.q,
    status: sp.status ?? "all",
    paymentStatus: sp.paymentStatus ?? "all",
    paymentMethod: sp.paymentMethod ?? "all",
    contactEmail: sp.contactEmail === "missing" || sp.contactEmail === "present" ? sp.contactEmail : "all",
    dateFrom: sp.dateFrom,
    dateTo: sp.dateTo,
    sort: sp.sort ?? "newest",
    page,
    pageSize,
  });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const qp = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (sp.q) p.set("q", sp.q);
    if (sp.status) p.set("status", sp.status);
    if (sp.paymentStatus) p.set("paymentStatus", sp.paymentStatus);
    if (sp.paymentMethod) p.set("paymentMethod", sp.paymentMethod);
    if (sp.contactEmail) p.set("contactEmail", sp.contactEmail);
    if (sp.dateFrom) p.set("dateFrom", sp.dateFrom);
    if (sp.dateTo) p.set("dateTo", sp.dateTo);
    if (sp.sort) p.set("sort", sp.sort);
    p.set("page", String(page));
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/admin/orders?${p.toString()}`;
  };

  return (
    <div className="auth-wrap" style={{ maxWidth: 1200 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Orders.</h1>
        <p>{total} orders.</p>

        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search order #, email, phone" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <select name="status" defaultValue={sp.status ?? "all"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="all">All statuses</option>
            {["pending", "confirmed", "processing", "partially_shipped", "shipped", "delivered", "completed", "cancelled", "on_hold", "returned"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select name="paymentStatus" defaultValue={sp.paymentStatus ?? "all"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="all">All payment statuses</option>
            {["unpaid", "pending", "authorized", "paid", "failed", "partially_refunded", "refunded", "voided"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select name="paymentMethod" defaultValue={sp.paymentMethod ?? "all"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="all">All methods</option>
            {["cod", "bkash", "nagad", "card", "bank_transfer"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select name="contactEmail" defaultValue={sp.contactEmail ?? "all"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="all">All order emails</option>
            <option value="missing">Missing order email</option>
            <option value="present">Has order email</option>
          </select>
          <input name="dateFrom" type="date" defaultValue={sp.dateFrom ?? ""} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <input name="dateTo" type="date" defaultValue={sp.dateTo ?? ""} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <select name="sort" defaultValue={sp.sort ?? "newest"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="total">Highest total</option>
            <option value="status">Status</option>
          </select>
          <button className="btn" type="submit">Filter</button>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </form>

        <div style={{ marginTop: 16, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                <th style={{ padding: 8 }}>Order</th>
                <th style={{ padding: 8 }}>Customer</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>Payment</th>
                <th style={{ padding: 8 }}>Method</th>
                <th style={{ padding: 8 }}>Total</th>
                <th style={{ padding: 8 }}>Placed</th>
                <th style={{ padding: 8 }}></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o: any) => {
                const primaryPayment = (o.payments ?? [])[0];
                return (
                  <tr key={o.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 8 }}>{o.order_number}</td>
                    <td style={{ padding: 8 }}>{o.customer?.full_name ?? o.email ?? o.phone ?? "—"}</td>
                    <td style={{ padding: 8 }}>{o.status}</td>
                    <td style={{ padding: 8 }}>{o.payment_status}</td>
                    <td style={{ padding: 8 }}>{primaryPayment?.method ?? "—"}</td>
                    <td style={{ padding: 8 }}>{o.currency} {o.total_minor}</td>
                    <td style={{ padding: 8 }}>{o.placed_at ? new Date(o.placed_at).toLocaleString() : "—"}</td>
                    <td style={{ padding: 8 }}>
                      <Link href={`/admin/orders/${o.id}`}>View</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {page > 1 ? (
            <Link className="btn ghost small" href={qp({ page: String(page - 1) })}>Prev</Link>
          ) : null}
          <span style={{ fontSize: 12, alignSelf: "center" }}>Page {page} / {totalPages}</span>
          {page < totalPages ? (
            <Link className="btn ghost small" href={qp({ page: String(page + 1) })}>Next</Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

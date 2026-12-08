/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext, getAdminReports } from "@/lib/admin";

export const dynamic = "force-dynamic";

const inputStyle = { padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await getAdminContext("reports.read");
  if (!ctx) redirect("/admin");

  const from = sp.from ?? "";
  const to = sp.to ?? "";
  const report = await getAdminReports(ctx, from || undefined, to || undefined);

  const csvUrl = `/api/admin/reports/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Reports.</h1>
        <p>Sales, products, inventory, orders, payments, returns, and refunds.</p>

        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <input type="date" name="from" defaultValue={from} style={inputStyle} />
          <input type="date" name="to" defaultValue={to} style={inputStyle} />
          <button className="btn" type="submit">Apply range</button>
          <a className="btn ghost" href={csvUrl}>Export sales CSV</a>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </form>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginTop: 16 }}>
          <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <p style={{ fontSize: 12, color: "var(--muted)" }}>Total orders</p>
            <p style={{ fontSize: 22, fontWeight: 700 }}>{report.totalOrders}</p>
          </div>
          <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <p style={{ fontSize: 12, color: "var(--muted)" }}>Revenue (poisha)</p>
            <p style={{ fontSize: 22, fontWeight: 700 }}>{report.revenueMinor}</p>
          </div>
          <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <p style={{ fontSize: 12, color: "var(--muted)" }}>AOV (poisha)</p>
            <p style={{ fontSize: 22, fontWeight: 700 }}>{report.aovMinor}</p>
          </div>
          <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <p style={{ fontSize: 12, color: "var(--muted)" }}>Refunded (poisha)</p>
            <p style={{ fontSize: 22, fontWeight: 700 }}>{report.returns.refundedAmount}</p>
          </div>
        </div>

        <h2 style={{ marginTop: 24 }}>Sales by day</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}><th style={{ padding: 8 }}>Date</th><th style={{ padding: 8 }}>Orders</th><th style={{ padding: 8 }}>Revenue (poisha)</th></tr></thead>
            <tbody>
              {report.salesByDay.map((r: any) => (
                <tr key={r.day} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: 8 }}>{r.day}</td>
                  <td style={{ padding: 8 }}>{r.orders}</td>
                  <td style={{ padding: 8 }}>{r.revenue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginTop: 24 }}>Product performance</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}><th style={{ padding: 8 }}>Product</th><th style={{ padding: 8 }}>Qty</th><th style={{ padding: 8 }}>Revenue (poisha)</th></tr></thead>
            <tbody>
              {report.productPerformance.map((r: any, i: number) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: 8 }}>{r.name}</td>
                  <td style={{ padding: 8 }}>{r.qty}</td>
                  <td style={{ padding: 8 }}>{r.revenue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginTop: 24 }}>Order status summary</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8 }}>Count</th></tr></thead>
            <tbody>
              {report.statusCounts.map((r: any) => (
                <tr key={r.status} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: 8 }}>{r.status}</td>
                  <td style={{ padding: 8 }}>{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginTop: 24 }}>Payment summary</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}><th style={{ padding: 8 }}>Payment status</th><th style={{ padding: 8 }}>Count</th></tr></thead>
            <tbody>
              {report.paymentCounts.map((r: any) => (
                <tr key={r.status} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: 8 }}>{r.status}</td>
                  <td style={{ padding: 8 }}>{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginTop: 24 }}>Low stock</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}><th style={{ padding: 8 }}>Product</th><th style={{ padding: 8 }}>SKU</th><th style={{ padding: 8 }}>On hand</th><th style={{ padding: 8 }}>Reserved</th><th style={{ padding: 8 }}>Reorder</th></tr></thead>
            <tbody>
              {report.lowStock.map((r: any, i: number) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: 8 }}>{r.variant?.product?.name ?? ""}</td>
                  <td style={{ padding: 8 }}>{r.variant?.sku ?? ""}</td>
                  <td style={{ padding: 8 }}>{r.on_hand}</td>
                  <td style={{ padding: 8 }}>{r.reserved}</td>
                  <td style={{ padding: 8 }}>{r.reorder_point}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginTop: 24 }}>Returns</h2>
        <p>Total: {report.returns.total} · Refunded: {report.returns.refundedAmount} poisha</p>
        <ul>
          {report.returns.byStatus.map((r: any) => (
            <li key={r.status}>{r.status}: {r.count}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
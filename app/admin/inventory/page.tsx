/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext, listInventoryAdmin } from "@/lib/admin";
import { adjustStockAction, updateReorderPointAction } from "@/app/admin/actions";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) redirect("/admin");

  const { rows } = await listInventoryAdmin();

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Inventory.</h1>

        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                <th style={{ padding: 8 }}>Product</th>
                <th style={{ padding: 8 }}>Variant/SKU</th>
                <th style={{ padding: 8 }}>Warehouse</th>
                <th style={{ padding: 8 }}>On hand</th>
                <th style={{ padding: 8 }}>Reserved</th>
                <th style={{ padding: 8 }}>Available</th>
                <th style={{ padding: 8 }}>Reorder</th>
                <th style={{ padding: 8 }}>Adjust</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => {
                const available = (r.on_hand ?? 0) - (r.reserved ?? 0);
                const low = available <= (r.reorder_point ?? 0);
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 8 }}>{r.variant?.product?.name ?? ""}</td>
                    <td style={{ padding: 8 }}>{r.variant?.title} / {r.variant?.sku}</td>
                    <td style={{ padding: 8 }}>{r.warehouse?.name ?? ""}</td>
                    <td style={{ padding: 8, color: low ? "#b91c1c" : "inherit" }}>{r.on_hand}</td>
                    <td style={{ padding: 8 }}>{r.reserved}</td>
                    <td style={{ padding: 8 }}>{available}</td>
                    <td style={{ padding: 8 }}>
                      <form action={async (fd) => { "use server"; await updateReorderPointAction(r.id, null, fd); }} style={{ display: "flex", gap: 4 }}>
                        <input name="reorderPoint" type="number" defaultValue={r.reorder_point} style={{ width: 70, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />
                        <button type="submit" className="btn ghost small">Set</button>
                      </form>
                    </td>
                    <td style={{ padding: 8 }}>
                      <form action={async (fd) => { "use server"; await adjustStockAction(r.id, null, fd); }} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                        <input name="delta" type="number" placeholder="+/-" required style={{ width: 70, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />
                        <input name="reason" placeholder="Reason" required style={{ width: 120, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />
                        <button type="submit" className="btn small">Apply</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 12 }}>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </div>
      </div>
    </div>
  );
}

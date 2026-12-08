/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { getOrderById } from "@/lib/account";
import { formatBDT } from "@/lib/format";

export const metadata = { title: "Order details — GlowCare" };
export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/orders");

  const { id } = await params;
  const result = await getOrderById(id);
  if (!result) notFound();

  const { order, items, history, payments } = result;
  const address = order.shipping_address as any;

  return (
    <div className="auth-wrap" style={{ maxWidth: 820 }}>
      <div className="routine-form">
        <span className="eyebrow">Order details</span>
        <h1>{order.order_number}</h1>
        <p>Status: <strong>{order.status}</strong> · Payment: <strong>{order.payment_status}</strong> · Fulfilment: <strong>{order.fulfillment_status}</strong></p>

        <div className="account-facts" style={{ marginTop: 16 }}>
          <div><dt>Subtotal</dt><dd>{formatBDT(Number(order.subtotal_minor))}</dd></div>
          <div><dt>Shipping</dt><dd>{formatBDT(Number(order.shipping_minor))}</dd></div>
          <div><dt>Total</dt><dd>{formatBDT(Number(order.total_minor))}</dd></div>
          <div><dt>Placed</dt><dd>{new Date(order.placed_at).toLocaleString("en-GB")}</dd></div>
        </div>

        <h3 style={{ marginTop: 20 }}>Items</h3>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {items.map((it: any) => (
            <div key={it.id} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
              <span>{it.product_name} {it.variant_title ? `— ${it.variant_title}` : ""} × {it.qty}</span>
              <span>{formatBDT(Number(it.line_total_minor))}</span>
            </div>
          ))}
        </div>

        {address ? (
          <div style={{ marginTop: 20 }}>
            <h3>Shipping to</h3>
            <p style={{ fontSize: 13, color: "var(--muted)" }}>
              {address.recipient_name}<br />
              {address.line1}{address.line2 ? `, ${address.line2}` : ""}<br />
              {address.district}, {address.division}{address.postcode ? ` ${address.postcode}` : ""}<br />
              {address.phone}
            </p>
          </div>
        ) : null}

        {payments.length > 0 ? (
          <div style={{ marginTop: 20 }}>
            <h3>Payments</h3>
            <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
              {payments.map((p: any) => (
                <div key={p.id} style={{ fontSize: 13 }}>
                  {p.method} · {p.status} · {formatBDT(Number(p.amount_minor))} {p.provider_ref ? `· ${p.provider_ref}` : ""}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {history.length > 0 ? (
          <div style={{ marginTop: 20 }}>
            <h3>Status timeline</h3>
            <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
              {history.map((h: any) => (
                <div key={h.id} style={{ fontSize: 13, color: "var(--muted)" }}>
                  {h.from_status ?? "—"} → {h.to_status} · {new Date(h.created_at).toLocaleString("en-GB")} {h.note ? `· ${h.note}` : ""}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ marginTop: 24 }}>
          <Link href="/account/orders" className="btn ghost">Back to orders</Link>
        </div>
      </div>
    </div>
  );
}

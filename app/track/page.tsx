/* eslint-disable @typescript-eslint/no-explicit-any */
import { getOrderForConfirmation } from "@/lib/checkout";
import { formatBDT } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ number?: string; phone?: string }>;
}) {
  const { number, phone } = await searchParams;

  if (!number || !phone) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <span className="eyebrow">Track order</span>
          <h1>Track your order.</h1>
          <p>Enter your order number and phone number.</p>
          <form method="get" action="/track" style={{ marginTop: 16, display: "grid", gap: 12 }}>
            <label>Order number</label>
            <input name="number" required placeholder="GC-100001" />
            <label>Phone</label>
            <input name="phone" required placeholder="01XXXXXXXXX" />
            <button type="submit" className="btn">
              Track
            </button>
          </form>
        </div>
      </div>
    );
  }

  const result = await getOrderForConfirmation(number, phone);
  if (!result) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <span className="eyebrow">Track order</span>
          <h1>Order not found.</h1>
          <p>Check your order number and phone number.</p>
          <a href="/track" className="btn" style={{ marginTop: 16 }}>
            Try again
          </a>
        </div>
      </div>
    );
  }

  const { order, items } = result;
  return (
    <div className="auth-wrap" style={{ maxWidth: 760 }}>
      <div className="routine-form">
        <span className="eyebrow">Track order</span>
        <h1>{order.order_number}</h1>
        <div className="account-facts" style={{ marginTop: 16 }}>
          <div>
            <dt>Status</dt>
            <dd>{order.status}</dd>
          </div>
          <div>
            <dt>Payment</dt>
            <dd>{order.payment_status}</dd>
          </div>
          <div>
            <dt>Fulfillment</dt>
            <dd>{order.fulfillment_status}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{formatBDT(Number(order.total_minor))}</dd>
          </div>
        </div>
        <h3 style={{ marginTop: 20 }}>Items</h3>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {items.map((it: any) => (
            <div key={it.id} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
              <span>
                {it.product_name} × {it.qty}
              </span>
              <span>{formatBDT(Number(it.line_total_minor))}</span>
            </div>
          ))}
        </div>
        <a href="/track" className="btn ghost" style={{ marginTop: 16 }}>
          Track another
        </a>
      </div>
    </div>
  );
}

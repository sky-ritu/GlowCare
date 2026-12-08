/* eslint-disable @typescript-eslint/no-explicit-any */
import { getOrderForConfirmation } from "@/lib/checkout";
import { formatBDT } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ phone?: string }>;
}) {
  const { number } = await params;
  const { phone } = await searchParams;
  const result = await getOrderForConfirmation(number, phone);

  if (!result) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <span className="eyebrow">Order</span>
          <h1>Order not found.</h1>
          <p>Check your order number and phone number.</p>
          <a href="/track" className="btn" style={{ marginTop: 16 }}>
            Track an order
          </a>
        </div>
      </div>
    );
  }

  const { order, items } = result;
  const address = order.shipping_address as any;

  return (
    <div className="auth-wrap" style={{ maxWidth: 760 }}>
      <div className="routine-form">
        <span className="eyebrow">Order confirmed</span>
        <h1>Thank you.</h1>
        <p>Your order {order.order_number} has been placed.</p>

        <div className="account-facts" style={{ marginTop: 16 }}>
          <div>
            <dt>Order number</dt>
            <dd>{order.order_number}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{order.status}</dd>
          </div>
          <div>
            <dt>Payment</dt>
            <dd>{order.payment_status}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{formatBDT(Number(order.total_minor))}</dd>
          </div>
          <div>
            <dt>Shipping</dt>
            <dd>{formatBDT(Number(order.shipping_minor))}</dd>
          </div>
        </div>

        <h3 style={{ marginTop: 20 }}>Items</h3>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {items.map((it: any) => (
            <div key={it.id} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
              <span>
                {it.product_name} {it.variant_title ? `— ${it.variant_title}` : ""} × {it.qty}
              </span>
              <span>{formatBDT(Number(it.line_total_minor))}</span>
            </div>
          ))}
        </div>

        {address ? (
          <div style={{ marginTop: 20 }}>
            <h3>Shipping to</h3>
            <p style={{ fontSize: 13, color: "var(--muted)" }}>
              {address.recipient_name}
              <br />
              {address.line1}
              {address.line2 ? `, ${address.line2}` : ""}
              <br />
              {address.district}, {address.division}
              {address.postcode ? ` ${address.postcode}` : ""}
              <br />
              {address.phone}
            </p>
          </div>
        ) : null}

        <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
          <a href="/shop" className="btn">
            Continue shopping
          </a>
          <a href="/track" className="btn ghost">
            Track order
          </a>
        </div>
      </div>
    </div>
  );
}

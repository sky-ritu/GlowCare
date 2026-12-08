/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getAdminOrder,
  listCarriersAdmin,
  listReturnReasonsAdmin,
  allowedOrderTransitions,
  hasPermission,
} from "@/lib/admin";
import {
  updateOrderStatusAction,
  updatePaymentStatusAction,
  createShipmentAction,
  updateShipmentStatusAction,
  cancelOrderAction,
  createReturnAction,
  updateReturnStatusAction,
} from "@/app/admin/actions";
import {
  OrderContactEmailForm,
  OrderHistoricalApprovalForm,
  OrderNotificationRetryForm,
  type OrderNotificationEvent,
} from "@/components/AdminOrderEmailForms";
import { isLiveDispatchEvent, readDispatchApproval } from "@/lib/mail/origin";

export const dynamic = "force-dynamic";

const inputStyle = { width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getAdminOrder(id);
  if (!result.ctx) redirect("/admin");
  if (!result.order) redirect("/admin/orders");

  const { order, items, history, payments, shipments, returns, outboxEvents, emailDeliveries, ctx } = result;
  const carriers = await listCarriersAdmin();
  const returnReasons = await listReturnReasonsAdmin();
  const canWrite = hasPermission(ctx, "orders.write");
  const canReturns = hasPermission(ctx, "returns.write");

  const deliveredByEvent = new Map<string, string | null>();
  for (const delivery of (emailDeliveries ?? []) as any[]) {
    const eventId = delivery?.payload?.outbox_event_id;
    if (typeof eventId === "string" && delivery.status === "sent") {
      deliveredByEvent.set(eventId, delivery.sent_at ?? null);
    }
  }
  const notificationEvents: OrderNotificationEvent[] = ((outboxEvents ?? []) as any[]).map((event) => ({
    id: event.id,
    eventType: event.event_type,
    status: event.status,
    attempts: Number(event.attempts ?? 0),
    maxAttempts: Number(event.max_attempts ?? 5),
    lastError: event.last_error ?? null,
    deliveredAt: deliveredByEvent.get(event.id) ?? null,
    // Historical = queued before real delivery was enabled, so the dispatcher
    // holds it until this specific event is approved.
    historical: !isLiveDispatchEvent(event.payload),
    approvedAt: readDispatchApproval(event.payload)?.at ?? null,
  }));
  const failedNotificationCount = notificationEvents.filter((event) => event.status === "failed" && !event.deliveredAt).length;
  const unapprovedHistoricalCount = notificationEvents.filter(
    (event) => event.historical && !event.approvedAt && !event.deliveredAt,
  ).length;

  // shipped by item
  const shippedByItem = new Map<string, number>();
  for (const sh of shipments) {
    for (const si of sh.items ?? []) shippedByItem.set(si.order_item_id, (shippedByItem.get(si.order_item_id) ?? 0) + (si.qty ?? 0));
  }

  const nextStatuses = allowedOrderTransitions(order.status);
  const cancellable = !["cancelled", "delivered", "completed", "returned"].includes(order.status) && (shipments ?? []).length === 0;

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Order {order.order_number}.</h1>
        <p>Status: {order.status} · Payment: {order.payment_status} · Fulfilment: {order.fulfillment_status}</p>

        <div style={{ display: "grid", gap: 16, marginTop: 16 }}>
          {/* Customer */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Customer</h3>
            <p>{order.customer?.full_name ?? "—"}</p>
            <p>Order email: {order.email ? order.email : <strong style={{ color: "#b45309" }}>none on file</strong>}</p>
            <p>Account email: {order.customer?.email ?? "—"}</p>
            <p>{order.customer?.phone ?? order.phone ?? "—"}</p>
            {!order.email ? (
              <p style={{ fontSize: 12, color: "#b45309" }}>
                Order emails for this order will fail until a customer-supplied address is saved below.
              </p>
            ) : null}
          </section>

          {/* Order email and notification retry */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Order email &amp; notification retries</h3>
            <p style={{ fontSize: 13, color: "var(--muted)" }}>
              Use this only for an address the customer has given you, and only after verifying it. Address changes are
              audit-logged with the previous value; nothing here sends mail.
            </p>
            {canWrite ? (
              <>
                <OrderContactEmailForm orderId={id} email={order.email ?? null} />
                {unapprovedHistoricalCount > 0 ? (
                  <p style={{ fontSize: 12, color: "#b45309" }}>
                    {unapprovedHistoricalCount} event(s) for this order were queued before real email delivery was enabled.
                    They stay held until you approve each one, regardless of the order email.
                  </p>
                ) : null}
                <OrderHistoricalApprovalForm orderId={id} events={notificationEvents} />
                <h4 style={{ marginTop: 16 }}>Failed email events ({failedNotificationCount})</h4>
                <OrderNotificationRetryForm orderId={id} email={order.email ?? null} events={notificationEvents} />
              </>
            ) : (
              <p style={{ fontSize: 13 }}>Your role cannot change order contact details.</p>
            )}
          </section>

          {/* Items */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Items</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: 6 }}>Product</th>
                  <th style={{ padding: 6 }}>SKU</th>
                  <th style={{ padding: 6 }}>Qty</th>
                  <th style={{ padding: 6 }}>Unit</th>
                  <th style={{ padding: 6 }}>Shipped</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it: any) => (
                  <tr key={it.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 6 }}>{it.product_name}</td>
                    <td style={{ padding: 6 }}>{it.sku}</td>
                    <td style={{ padding: 6 }}>{it.qty}</td>
                    <td style={{ padding: 6 }}>{order.currency} {it.unit_price_minor}</td>
                    <td style={{ padding: 6 }}>{shippedByItem.get(it.id) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginTop: 8 }}>Subtotal: {order.currency} {order.subtotal_minor} · Shipping: {order.currency} {order.shipping_minor} · Discount: {order.currency} {order.discount_minor} · Total: {order.currency} {order.total_minor}</p>
          </section>

          {/* Shipping address */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Shipping address</h3>
            <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{JSON.stringify(order.shipping_address ?? {}, null, 2)}</pre>
          </section>

          {/* Payment */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Payment</h3>
            {payments.map((p: any) => (
              <div key={p.id} style={{ borderBottom: "1px solid var(--line)", padding: "6px 0" }}>
                <p>{p.method} · {p.status} · {order.currency} {p.amount_minor}</p>
                <p style={{ fontSize: 12 }}>Ref: {p.provider_ref ?? "—"} · {p.created_at ? new Date(p.created_at).toLocaleString() : ""}</p>
                {p.raw?.admin_note ? <p style={{ fontSize: 12 }}>Note: {p.raw.admin_note}</p> : null}
              </div>
            ))}
            {canWrite ? (
              <form action={async (fd) => { "use server"; await updatePaymentStatusAction(id, null, fd); }} style={{ display: "grid", gap: 6, marginTop: 8 }}>
                <input type="hidden" name="paymentRecordId" value={payments?.[0]?.id ?? ""} />
                <select name="status" defaultValue={order.payment_status} style={inputStyle}>
                  {["unpaid", "pending", "authorized", "paid", "failed", "partially_refunded", "refunded", "voided"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <input name="providerRef" placeholder="Payment reference" defaultValue={payments?.[0]?.provider_ref ?? ""} style={inputStyle} />
                <input name="note" placeholder="Admin note" style={inputStyle} />
                <button type="submit" className="btn small">Update payment</button>
              </form>
            ) : null}
          </section>

          {/* Status workflow */}
          {canWrite ? (
            <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
              <h3>Status workflow</h3>
              <form action={async (fd) => { "use server"; await updateOrderStatusAction(id, null, fd); }} style={{ display: "grid", gap: 6 }}>
                <select name="toStatus" defaultValue="" style={inputStyle}>
                  <option value="">Select next status</option>
                  {nextStatuses.filter((s) => s !== "cancelled").map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <input name="note" placeholder="Reason / note" style={inputStyle} />
                <button type="submit" className="btn small">Apply status</button>
              </form>
            </section>
          ) : null}

          {/* Cancel */}
          {canWrite && cancellable ? (
            <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
              <h3>Cancel order</h3>
              <form action={async (fd) => { "use server"; await cancelOrderAction(id, null, fd); }} style={{ display: "grid", gap: 6 }}>
                <textarea name="reason" placeholder="Cancellation reason" required style={{ ...inputStyle, minHeight: 60 }} />
                <button type="submit" className="btn small">Cancel order</button>
              </form>
            </section>
          ) : null}

          {/* Shipments */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Shipments</h3>
            {shipments.map((sh: any) => (
              <div key={sh.id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 8, marginBottom: 8 }}>
                <p>Shipment {sh.id.slice(0, 8)} · {sh.status} · Carrier: {sh.carrier?.name ?? "—"} · Tracking: {sh.tracking_number ?? "—"}</p>
                {sh.tracking_number && sh.carrier?.tracking_url_template ? (
                  <p style={{ fontSize: 12 }}>
                    <a href={sh.carrier.tracking_url_template.replace("{tracking_number}", sh.tracking_number)} target="_blank" rel="noreferrer">Track</a>
                  </p>
                ) : null}
                <p style={{ fontSize: 12 }}>Items: {(sh.items ?? []).map((si: any) => `${si.order_item?.product_name ?? si.order_item_id} x${si.qty}`).join(", ")}</p>
                {canWrite ? (
                  <form action={async (fd) => { "use server"; await updateShipmentStatusAction(sh.id, id, null, fd); }} style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                    <select key={sh.status} name="status" defaultValue={sh.status} style={inputStyle}>
                      {["label_created", "picked_up", "in_transit", "out_for_delivery", "delivered", "returned_to_sender", "lost"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <input name="location" placeholder="Location" style={inputStyle} />
                    <input name="note" placeholder="Note" style={inputStyle} />
                    <button type="submit" className="btn ghost small">Update shipment</button>
                  </form>
                ) : null}
              </div>
            ))}

            {canWrite ? (
              <form action={async (fd) => { "use server"; await createShipmentAction(id, null, fd); }} style={{ display: "grid", gap: 6, marginTop: 8, border: "1px dashed var(--line)", padding: 8, borderRadius: 8 }}>
                <h4>Create shipment</h4>
                <select name="carrierId" style={inputStyle}>
                  <option value="">No carrier</option>
                  {carriers.map((c: any) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input name="trackingNumber" placeholder="Tracking number" style={inputStyle} />
                <input name="note" placeholder="Note" style={inputStyle} />
                <div>
                  {items.map((it: any) => {
                    const remaining = it.qty - (shippedByItem.get(it.id) ?? 0);
                    return (
                      <label key={it.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                        <span>{it.product_name} (remaining {remaining})</span>
                        <input name={`qty_${it.id}`} type="number" min={0} max={remaining} defaultValue={remaining > 0 ? remaining : 0} style={{ width: 70, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />
                      </label>
                    );
                  })}
                </div>
                <button type="submit" className="btn small">Create shipment</button>
              </form>
            ) : null}
          </section>

          {/* Returns */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Returns</h3>
            {returns.map((r: any) => (
              <div key={r.id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 8, marginBottom: 8 }}>
                <p>{r.rma_number} · {r.status} · {r.reason?.label ?? "—"}</p>
                <p style={{ fontSize: 12 }}>Items: {(r.items ?? []).map((ri: any) => `${ri.order_item?.product_name ?? ri.order_item_id} x${ri.qty}`).join(", ")}</p>
                {canReturns ? (
                  <form action={async (fd) => { "use server"; await updateReturnStatusAction(r.id, id, null, fd); }} style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                    <select key={r.status} name="status" defaultValue={r.status} style={inputStyle}>
                      {Object.keys({
                        requested: 1, approved: 1, label_issued: 1, in_transit: 1, received: 1, inspected: 1, refund_pending: 1, refunded: 1, exchanged: 1, rejected: 1, closed: 1,
                      }).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <input name="note" placeholder="Note" style={inputStyle} />
                    <button type="submit" className="btn ghost small">Update return</button>
                  </form>
                ) : null}
              </div>
            ))}

            {canReturns ? (
              <form action={async (fd) => { "use server"; await createReturnAction(id, null, fd); }} style={{ display: "grid", gap: 6, marginTop: 8, border: "1px dashed var(--line)", padding: 8, borderRadius: 8 }}>
                <h4>Create return</h4>
                <select name="reasonId" style={inputStyle}>
                  <option value="">No reason</option>
                  {returnReasons.map((r: any) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
                <select name="resolution" style={inputStyle}>
                  <option value="refund">Refund</option>
                  <option value="exchange">Exchange</option>
                  <option value="store_credit">Store credit</option>
                </select>
                <input name="note" placeholder="Note" style={inputStyle} />
                <div>
                  {items.map((it: any) => (
                    <label key={it.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                      <span>{it.product_name} (ordered {it.qty})</span>
                      <input name={`qty_${it.id}`} type="number" min={0} max={it.qty} defaultValue={0} style={{ width: 70, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />
                    </label>
                  ))}
                </div>
                <button type="submit" className="btn small">Create return</button>
              </form>
            ) : null}
          </section>

          {/* Timeline */}
          <section style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12 }}>
            <h3>Status timeline</h3>
            <ul style={{ listStyle: "none", padding: 0 }}>
              {history.map((h: any) => (
                <li key={h.id} style={{ padding: "4px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
                  {h.from_status ?? "—"} → {h.to_status} · {h.created_at ? new Date(h.created_at).toLocaleString() : ""} {h.note ? `· ${h.note}` : ""}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div style={{ marginTop: 12 }}>
          <Link className="btn ghost" href="/admin/orders">Back to orders</Link>
          <Link className="btn ghost" href="/admin" style={{ marginLeft: 8 }}>Dashboard</Link>
        </div>
      </div>
    </div>
  );
}

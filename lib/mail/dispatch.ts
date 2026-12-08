/* eslint-disable @typescript-eslint/no-explicit-any */
import { describeEvent } from "./events";
import { maskEmail, resolveRecipient } from "./recipients";
import {
  buildIdempotencyKey,
  describeDispatchFailure,
  describeHoldReason,
  planDispatch,
} from "./policy";
import { planHistoricalDispatch } from "./origin";
import { renderNotificationEmail } from "./templates";
import type { MailConfig } from "./config";
import type { EmailContext, EmailLineItem, EmailRefund, EmailReturn, EmailShipment, MailProvider } from "./types";

/**
 * Turns one claimed outbox event into at most one customer email.
 *
 * All database access goes through `DeliveryDataSource` so the decision logic
 * (duplicate guard, recipient resolution, failure classification) can be tested
 * without Postgres.
 */

export type OutboxEventRow = {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string | null;
  payload: any;
  attempts?: number;
  max_attempts?: number;
};

export type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string | null;
  email: string | null;
  status: string;
  payment_status: string;
  currency: string;
  subtotal_minor: number;
  shipping_minor: number;
  discount_minor: number | null;
  vat_minor: number | null;
  total_minor: number;
  placed_at: string | null;
  shipping_address: any;
};

export type ItemRow = {
  product_name: string;
  variant_title: string | null;
  sku: string | null;
  qty: number;
  unit_price_minor: number;
  line_total_minor: number;
};

export type ShipmentRow = {
  tracking_number: string | null;
  status: string | null;
  carrier_name: string | null;
  tracking_url_template: string | null;
};

export type ReturnRow = {
  id: string;
  rma_number: string;
  status: string;
  note: string | null;
  resolution: string | null;
};

export type RefundRow = {
  amount_minor: number;
  status: string;
  method: string | null;
};

export type DeliveryRecord = {
  userId: string | null;
  templateKey: string;
  status: "sent" | "failed";
  provider: string;
  providerId: string | null;
  subject: string;
  recipient: string;
  outboxEventId: string;
  eventType: string;
  error: string | null;
};

export type DeliveryDataSource = {
  getOrder(orderId: string): Promise<OrderRow | null>;
  getItems(orderId: string): Promise<ItemRow[]>;
  getShipment(orderId: string, trackingNumber: string | null): Promise<ShipmentRow | null>;
  getReturn(orderId: string, rmaNumber: string | null): Promise<ReturnRow | null>;
  getRefund(orderId: string, returnId: string | null): Promise<RefundRow | null>;
  getAccountEmail(userId: string | null): Promise<string | null>;
  hasDeliveredEmail(outboxEventId: string): Promise<boolean>;
  recordDelivery(record: DeliveryRecord): Promise<void>;
};

export type DeliveryOutcome = {
  action: "sent" | "skipped" | "failed" | "held";
  reason?: string;
  error?: string;
  retryable: boolean;
  providerId?: string | null;
};

export async function deliverOutboxEvent(input: {
  event: OutboxEventRow;
  source: DeliveryDataSource;
  provider: MailProvider;
  config: MailConfig;
  /** Park events with no resolvable recipient instead of failing them. */
  holdUnresolvedRecipients?: boolean;
}): Promise<DeliveryOutcome> {
  const { event, source, provider, config } = input;
  const descriptor = describeEvent(event.event_type);
  if (!descriptor) {
    return { action: "skipped", reason: "no_template", retryable: false };
  }

  if (!event.aggregate_id) {
    return { action: "failed", error: "Outbox event has no aggregate id.", retryable: false };
  }

  // Already-delivered events drain first: a delivered historical row must not be
  // parked again as if it still owed a send.
  const duplicateAlreadySent = await source.hasDeliveredEmail(event.id);
  if (duplicateAlreadySent) {
    return { action: "skipped", reason: "already_sent", retryable: false };
  }

  // Age gate, decided before any recipient is resolved: a row without the live
  // marker may only be sent after an admin approved that exact event, and the
  // order's address (or account address) has no bearing on eligibility.
  const historicalGate = planHistoricalDispatch(event.payload);

  const order = await source.getOrder(event.aggregate_id);
  if (!order) {
    return {
      action: "failed",
      error: `Order ${event.aggregate_id} referenced by the outbox event was not found.`,
      retryable: false,
    };
  }

  const accountEmail = order.email ? null : await source.getAccountEmail(order.customer_id);
  const recipient = resolveRecipient({
    orderEmail: order.email,
    accountEmail,
    customerName: order.shipping_address?.recipient_name ?? null,
  });

  const plan = planDispatch({
    hasTemplate: true,
    duplicateAlreadySent,
    recipientEmail: recipient?.email ?? null,
    isProduction: config.isProduction,
    allowlist: config.devAllowlist,
    holdUnresolvedRecipients: input.holdUnresolvedRecipients ?? false,
    historicalUnapproved: !historicalGate.allowed,
  });

  if (plan.action === "skip") {
    return { action: "skipped", reason: plan.reason, retryable: false };
  }
  if (plan.action === "hold") {
    const holdReason = plan.reason === "historical_unapproved" ? "historical_unapproved" : "missing_recipient";
    // Nothing was sent and nothing was attempted against a provider.
    return {
      action: "held",
      reason: holdReason,
      error: describeHoldReason(holdReason),
      retryable: false,
    };
  }
  if (plan.action === "fail" || !recipient) {
    return {
      action: "failed",
      error: describeDispatchFailure(plan.reason ?? "missing_recipient"),
      retryable: false,
    };
  }

  const [items, shipment, returnInfo, refund] = await Promise.all([
    source.getItems(order.id),
    source.getShipment(order.id, asString(event.payload?.tracking_number)),
    source.getReturn(order.id, asString(event.payload?.rma_number)),
    needsRefund(event.event_type)
      ? source.getRefund(order.id, null)
      : Promise.resolve(null),
  ]);

  const context: EmailContext = {
    eventType: event.event_type,
    order: {
      number: order.order_number,
      status: order.status,
      paymentStatus: order.payment_status,
      currency: order.currency,
      subtotalMinor: Number(order.subtotal_minor ?? 0),
      shippingMinor: Number(order.shipping_minor ?? 0),
      discountMinor: order.discount_minor === null ? undefined : Number(order.discount_minor),
      vatMinor: order.vat_minor === null ? undefined : Number(order.vat_minor),
      totalMinor: Number(order.total_minor ?? 0),
      placedAt: order.placed_at,
      customerName: order.shipping_address?.recipient_name ?? null,
    },
    items: items.map(
      (item): EmailLineItem => ({
        name: item.product_name,
        variantTitle: item.variant_title,
        sku: item.sku,
        qty: Number(item.qty ?? 1),
        unitPriceMinor: Number(item.unit_price_minor ?? 0),
        lineTotalMinor: Number(item.line_total_minor ?? 0),
      }),
    ),
    shipment: toEmailShipment(shipment),
    returnInfo: toEmailReturn(returnInfo, event.payload),
    refund: toEmailRefund(refund),
    recipientName: recipient.name,
    supportEmail: config.supportEmail,
    siteUrl: config.siteUrl,
    note: asString(event.payload?.reason) ?? asString(returnInfo?.note),
  };

  const rendered = renderNotificationEmail(context);
  const result = await provider.send({
    to: recipient.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    replyTo: config.replyTo ?? undefined,
    idempotencyKey: buildIdempotencyKey(event.id),
    tags: { event_type: event.event_type },
  });

  await source.recordDelivery({
    userId: order.customer_id,
    templateKey: descriptor.templateKey,
    status: result.ok ? "sent" : "failed",
    provider: provider.name,
    providerId: result.ok ? result.id : null,
    subject: rendered.subject,
    recipient: maskEmail(recipient.email),
    outboxEventId: event.id,
    eventType: event.event_type,
    error: result.ok ? null : result.error,
  });

  if (!result.ok) {
    return {
      action: "failed",
      error: result.error,
      retryable: result.retryable,
      providerId: null,
    };
  }

  return { action: "sent", retryable: false, providerId: result.id };
}

function needsRefund(eventType: string): boolean {
  return eventType === "payment.refunded" || eventType === "return.refunded" || eventType === "return.refund_pending";
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function toEmailShipment(row: ShipmentRow | null): EmailShipment | null {
  if (!row) return null;
  const trackingUrl =
    row.tracking_url_template && row.tracking_number
      ? row.tracking_url_template.replace("{tracking_number}", encodeURIComponent(row.tracking_number))
      : null;
  return {
    trackingNumber: row.tracking_number,
    trackingUrl,
    carrierName: row.carrier_name,
    status: row.status,
  };
}

function toEmailReturn(row: ReturnRow | null, payload: any): EmailReturn | null {
  if (!row) {
    const rma = asString(payload?.rma_number);
    if (!rma) return null;
    return { rmaNumber: rma, status: asString(payload?.status) ?? "updated", resolution: null, reason: null };
  }
  return {
    rmaNumber: row.rma_number,
    status: row.status,
    resolution: row.resolution,
    reason: row.note,
  };
}

function toEmailRefund(row: RefundRow | null): EmailRefund | null {
  if (!row) return null;
  return { amountMinor: Number(row.amount_minor ?? 0), status: row.status, method: row.method };
}

/**
 * Supabase-backed source. Every query is a read except `recordDelivery`, which
 * appends the email delivery log to `notifications`.
 */
export function createSupabaseDeliverySource(admin: any): DeliveryDataSource {
  return {
    async getOrder(orderId) {
      const { data } = await admin
        .from("orders")
        .select(
          "id, order_number, customer_id, email, status, payment_status, currency, subtotal_minor, shipping_minor, discount_minor, vat_minor, total_minor, placed_at, shipping_address",
        )
        .eq("id", orderId)
        .maybeSingle();
      return (data as OrderRow | null) ?? null;
    },

    async getItems(orderId) {
      const { data } = await admin
        .from("order_items")
        .select("product_name, variant_title, sku, qty, unit_price_minor, line_total_minor")
        .eq("order_id", orderId);
      return (data as ItemRow[] | null) ?? [];
    },

    async getShipment(orderId, trackingNumber) {
      let query = admin
        .from("shipments")
        .select("tracking_number, status, carrier:carriers(name, tracking_url_template)")
        .eq("order_id", orderId);
      query = trackingNumber ? query.eq("tracking_number", trackingNumber) : query;
      const { data } = await query.order("created_at", { ascending: false }).limit(1);
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) return null;
      const carrier = Array.isArray(row.carrier) ? row.carrier[0] : row.carrier;
      return {
        tracking_number: row.tracking_number ?? null,
        status: row.status ?? null,
        carrier_name: carrier?.name ?? null,
        tracking_url_template: carrier?.tracking_url_template ?? null,
      };
    },

    async getReturn(orderId, rmaNumber) {
      let query = admin
        .from("returns")
        .select("id, rma_number, status, note")
        .eq("order_id", orderId);
      query = rmaNumber ? query.eq("rma_number", rmaNumber) : query;
      const { data } = await query.order("created_at", { ascending: false }).limit(1);
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) return null;

      const { data: items } = await admin
        .from("return_items")
        .select("resolution")
        .eq("return_id", row.id)
        .limit(1);
      const resolution = Array.isArray(items) ? (items[0]?.resolution ?? null) : null;

      return {
        id: row.id as string,
        rma_number: row.rma_number as string,
        status: row.status as string,
        note: (row.note as string | null) ?? null,
        resolution,
      };
    },

    async getRefund(orderId, returnId) {
      let query = admin
        .from("refund_records")
        .select("amount_minor, status, method")
        .eq("order_id", orderId);
      if (returnId) query = query.eq("return_id", returnId);
      const { data } = await query.order("created_at", { ascending: false }).limit(1);
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) return null;
      return {
        amount_minor: Number(row.amount_minor ?? 0),
        status: String(row.status ?? "pending"),
        method: (row.method as string | null) ?? null,
      };
    },

    async getAccountEmail(userId) {
      if (!userId) return null;
      try {
        const { data } = await admin.auth.admin.getUserById(userId);
        return data?.user?.email ?? null;
      } catch {
        return null;
      }
    },

    async hasDeliveredEmail(outboxEventId) {
      try {
        const { data } = await admin
          .from("notifications")
          .select("id")
          .eq("channel", "email")
          .eq("status", "sent")
          .contains("payload", { outbox_event_id: outboxEventId })
          .limit(1);
        return Array.isArray(data) && data.length > 0;
      } catch {
        // If the guard cannot be read, the provider idempotency key still applies.
        return false;
      }
    },

    async recordDelivery(record) {
      try {
        await admin.from("notifications").insert({
          user_id: record.userId,
          channel: "email",
          template_key: record.templateKey,
          payload: {
            outbox_event_id: record.outboxEventId,
            event_type: record.eventType,
            recipient: record.recipient,
            provider: record.provider,
            provider_id: record.providerId,
            subject: record.subject,
            error: record.error,
          },
          status: record.status,
          sent_at: record.status === "sent" ? new Date().toISOString() : null,
        });
      } catch {
        // Delivery logging must never fail a successful send.
      }
    },
  };
}

import type { MailCategory } from "./types";

/**
 * Every outbox `event_type` that produces a customer email.
 *
 * The list mirrors what the application actually enqueues:
 *  - checkout: order.placed
 *  - admin order status changes: order.<status>
 *  - admin payment status changes: payment.<status>
 *  - shipment creation/delivery: order.shipment_created / order.shipped / order.delivered
 *  - returns: order.return_requested and return.<status>
 *
 * Any event type absent here is intentionally not emailed: the dispatcher marks
 * it dispatched with a `no_template` note rather than inventing content.
 */
export const MAIL_EVENT_TYPES = [
  "order.placed",
  "order.confirmed",
  "order.processing",
  "order.on_hold",
  "order.partially_shipped",
  "order.shipped",
  "order.delivered",
  "order.completed",
  "order.cancelled",
  "order.shipment_created",
  "payment.paid",
  "payment.authorized",
  "payment.failed",
  "payment.refunded",
  "payment.voided",
  "order.return_requested",
  "return.approved",
  "return.rejected",
  "return.label_issued",
  "return.in_transit",
  "return.received",
  "return.inspected",
  "return.refund_pending",
  "return.refunded",
  "return.exchanged",
  "return.closed",
] as const;

export type MailEventType = (typeof MAIL_EVENT_TYPES)[number];

export type EventDescriptor = {
  /** Key stored on the `notifications` row. */
  templateKey: MailEventType;
  category: MailCategory;
};

const EVENT_CATEGORIES: Record<MailEventType, MailCategory> = {
  "order.placed": "order",
  "order.confirmed": "order",
  "order.processing": "order",
  "order.on_hold": "order",
  "order.partially_shipped": "shipment",
  "order.shipped": "shipment",
  "order.delivered": "delivery",
  "order.completed": "delivery",
  "order.cancelled": "cancellation",
  "order.shipment_created": "shipment",
  "payment.paid": "payment",
  "payment.authorized": "payment",
  "payment.failed": "payment",
  "payment.refunded": "refund",
  "payment.voided": "payment",
  "order.return_requested": "return",
  "return.approved": "return",
  "return.rejected": "return",
  "return.label_issued": "shipment",
  "return.in_transit": "shipment",
  "return.received": "return",
  "return.inspected": "return",
  "return.refund_pending": "refund",
  "return.refunded": "refund",
  "return.exchanged": "return",
  "return.closed": "return",
};

export function describeEvent(eventType: string): EventDescriptor | null {
  if (!(MAIL_EVENT_TYPES as readonly string[]).includes(eventType)) return null;
  return {
    templateKey: eventType as MailEventType,
    category: EVENT_CATEGORIES[eventType as MailEventType],
  };
}

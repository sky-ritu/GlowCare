/**
 * Shared types for the transactional email system.
 *
 * Nothing here touches the network or the database, so these modules stay safe
 * to import from tests and from the cron route alike.
 */

export type MailCategory =
  | "order"
  | "payment"
  | "shipment"
  | "delivery"
  | "cancellation"
  | "return"
  | "refund";

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Sent to the provider so a retried request cannot deliver twice. */
  idempotencyKey?: string;
  tags?: Record<string, string>;
};

export type MailSendResult =
  | { ok: true; id: string | null }
  | { ok: false; error: string; retryable: boolean; status?: number };

export interface MailProvider {
  /** Stable name for logs and delivery records (e.g. "resend", "log"). */
  readonly name: string;
  send(message: MailMessage): Promise<MailSendResult>;
}

export type EmailLineItem = {
  name: string;
  variantTitle?: string | null;
  sku?: string | null;
  qty: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
};

export type EmailOrder = {
  number: string;
  status: string;
  paymentStatus: string;
  currency: string;
  subtotalMinor: number;
  shippingMinor: number;
  discountMinor?: number;
  vatMinor?: number;
  totalMinor: number;
  placedAt?: string | null;
  customerName?: string | null;
};

export type EmailShipment = {
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  carrierName?: string | null;
  status?: string | null;
};

export type EmailReturn = {
  rmaNumber: string;
  status: string;
  resolution?: string | null;
  reason?: string | null;
};

export type EmailRefund = {
  amountMinor: number;
  status: string;
  method?: string | null;
};

export type EmailContext = {
  eventType: string;
  order: EmailOrder;
  items: EmailLineItem[];
  shipment?: EmailShipment | null;
  returnInfo?: EmailReturn | null;
  refund?: EmailRefund | null;
  recipientName?: string | null;
  /** Human note from the triggering event (cancellation reason, return note). */
  note?: string | null;
  supportEmail: string;
  siteUrl: string;
};

export type RenderedEmail = {
  subject: string;
  preheader: string;
  html: string;
  text: string;
};

import { formatBDT } from "@/lib/format";
import { describeEvent } from "./events";
import {
  formatEmailDate,
  formatEmailMoney,
  renderCallout,
  renderCard,
  renderItems,
  renderShell,
  renderTotals,
} from "./render";
import type { EmailContext, RenderedEmail } from "./types";

/**
 * Content for each customer-facing event. Every string is plain text; the
 * renderer escapes it, so product names or notes containing markup stay inert.
 */

type Callout = { title: string; body: string; tone?: "neutral" | "negative" | "positive" };

type TemplateContent = {
  subject: string;
  preheader: string;
  badge: string;
  badgeTone: "positive" | "neutral" | "negative";
  heading: string;
  intro: string;
  callouts: Callout[];
  ctaLabel: string;
  footerNote?: string;
};

function firstName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0];
}

function orderDate(ctx: EmailContext): string | null {
  return formatEmailDate(ctx.order.placedAt ?? null);
}

function trackUrl(ctx: EmailContext): string {
  return `${ctx.siteUrl}/track?number=${encodeURIComponent(ctx.order.number)}`;
}

function trackingCallout(ctx: EmailContext): Callout | null {
  const shipment = ctx.shipment;
  if (!shipment) return null;
  const parts: string[] = [];
  if (shipment.carrierName) parts.push(`Carrier: ${shipment.carrierName}.`);
  if (shipment.trackingNumber) parts.push(`Tracking number: ${shipment.trackingNumber}.`);
  if (parts.length === 0) return null;
  return {
    title: "Delivery details",
    body: `${parts.join(" ")}${shipment.trackingUrl ? ` Track it here: ${shipment.trackingUrl}` : ""}`,
    tone: "neutral",
  };
}

function returnDetails(ctx: EmailContext): string[] {
  if (!ctx.returnInfo) return [];
  const rows = [`RMA ${ctx.returnInfo.rmaNumber}`];
  if (ctx.returnInfo.resolution) rows.push(`Resolution: ${ctx.returnInfo.resolution}`);
  return rows;
}

function contentFor(ctx: EmailContext): TemplateContent {
  const n = ctx.order.number;
  const hello = firstName(ctx.recipientName ?? ctx.order.customerName);
  const greeting = hello ? `Hi ${hello},` : "Hello,";
  const tracking = trackingCallout(ctx);
  const callouts: Callout[] = [];
  if (tracking) callouts.push(tracking);

  const withGreeting = (line: string) => `${greeting} ${line}`;

  switch (ctx.eventType) {
    case "order.placed":
      callouts.push({
        title: "What happens next",
        body: "We will email you again as soon as your parcel is on its way. You can track this order any time with your order number and phone number.",
      });
      return {
        subject: `Order ${n} received — thank you`,
        preheader: `We have your order ${n} and are getting it ready.`,
        badge: "Order received",
        badgeTone: "positive",
        heading: "Thank you for your order.",
        intro: withGreeting(`we have received order ${n} and our team is preparing it now.`),
        callouts,
        ctaLabel: "Track your order",
      };

    case "order.confirmed":
      return {
        subject: `Order ${n} is confirmed`,
        preheader: `Order ${n} is confirmed and being prepared.`,
        badge: "Confirmed",
        badgeTone: "positive",
        heading: "Your order is confirmed.",
        intro: withGreeting(`order ${n} is confirmed. We will let you know the moment it ships.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "order.processing":
      return {
        subject: `We are preparing order ${n}`,
        preheader: `Order ${n} is being packed.`,
        badge: "Processing",
        badgeTone: "neutral",
        heading: "Your order is being prepared.",
        intro: withGreeting(`order ${n} is being packed by our team.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "order.on_hold": {
      callouts.push({
        title: "We are checking something",
        body: ctx.note
          ? `Order updates are paused while our team reviews a detail: ${ctx.note}`
          : "Order updates are paused while our team reviews a detail. We will contact you if we need anything from you.",
      });
      return {
        subject: `Order ${n} is on hold`,
        preheader: `We are reviewing a detail on order ${n}.`,
        badge: "On hold",
        badgeTone: "neutral",
        heading: "Your order is temporarily on hold.",
        intro: withGreeting(`order ${n} is on hold while we check a detail.`),
        callouts,
        ctaLabel: "View your order",
      };
    }

    case "order.shipment_created":
      return {
        subject: `A shipping label is ready for order ${n}`,
        preheader: `Order ${n} has been handed to the courier.`,
        badge: "Label created",
        badgeTone: "neutral",
        heading: "Your parcel is ready to travel.",
        intro: withGreeting(`a shipping label has been created for order ${n}.`),
        callouts,
        ctaLabel: "Track your order",
      };

    case "order.partially_shipped":
      return {
        subject: `Part of order ${n} has shipped`,
        preheader: `Some items from order ${n} are on their way.`,
        badge: "Partially shipped",
        badgeTone: "neutral",
        heading: "Part of your order is on its way.",
        intro: withGreeting(`some items from order ${n} have shipped. The remaining items will follow.`),
        callouts,
        ctaLabel: "Track your order",
      };

    case "order.shipped":
      return {
        subject: `Order ${n} is on its way`,
        preheader: `Order ${n} has shipped.`,
        badge: "Shipped",
        badgeTone: "positive",
        heading: "Your order has shipped.",
        intro: withGreeting(`order ${n} is on its way to you.`),
        callouts,
        ctaLabel: "Track your order",
      };

    case "order.delivered":
      callouts.push({
        title: "How did we do?",
        body: "We would love to hear how your products are working out. Reply to this email with any questions.",
        tone: "positive",
      });
      return {
        subject: `Order ${n} has been delivered`,
        preheader: `Order ${n} was delivered.`,
        badge: "Delivered",
        badgeTone: "positive",
        heading: "Your order has been delivered.",
        intro: withGreeting(`order ${n} has been delivered. We hope you love it.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "order.completed":
      return {
        subject: `Order ${n} is complete`,
        preheader: `Order ${n} is now complete.`,
        badge: "Complete",
        badgeTone: "positive",
        heading: "Your order is complete.",
        intro: withGreeting(`order ${n} is now complete. Thank you for shopping with GlowCare.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "order.cancelled": {
      callouts.push({
        title: "What happens next",
        body: `${
          ctx.note ? `Reason: ${ctx.note}. ` : ""
        }Any payment captured for this order will be returned to your original payment method. Reserved stock has been released.`,
        tone: "negative",
      });
      return {
        subject: `Order ${n} has been cancelled`,
        preheader: `Order ${n} was cancelled.`,
        badge: "Cancelled",
        badgeTone: "negative",
        heading: "Your order was cancelled.",
        intro: withGreeting(`order ${n} has been cancelled.`),
        callouts,
        ctaLabel: "View your order",
      };
    }

    case "payment.paid":
      callouts.push({
        title: "Payment received",
        body: `We have received ${formatEmailMoney(ctx.order.totalMinor)} for order ${n}.`,
        tone: "positive",
      });
      return {
        subject: `Payment received for order ${n}`,
        preheader: `We have received payment for order ${n}.`,
        badge: "Paid",
        badgeTone: "positive",
        heading: "Payment received.",
        intro: withGreeting(`payment for order ${n} has been received.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "payment.authorized":
      callouts.push({
        title: "Payment authorised",
        body: "Your payment is authorised and will be captured when the order is confirmed.",
      });
      return {
        subject: `Payment authorised for order ${n}`,
        preheader: `Payment for order ${n} is authorised.`,
        badge: "Authorised",
        badgeTone: "neutral",
        heading: "Payment authorised.",
        intro: withGreeting(`payment for order ${n} has been authorised.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "payment.failed":
      callouts.push({
        title: "Payment did not go through",
        body: "No money has been taken. You can try again with a different method, or reply to this email and we will help.",
        tone: "negative",
      });
      return {
        subject: `Payment for order ${n} did not go through`,
        preheader: `We could not take payment for order ${n}.`,
        badge: "Payment failed",
        badgeTone: "negative",
        heading: "We could not take payment.",
        intro: withGreeting(`the payment for order ${n} was not completed.`),
        callouts,
        ctaLabel: "Review your order",
      };

    case "payment.refunded":
    case "return.refunded": {
      const amount = ctx.refund ? formatEmailMoney(ctx.refund.amountMinor) : null;
      callouts.push({
        title: amount ? `Refund issued: ${amount}` : "Refund issued",
        body: "Refunds usually appear on your statement within 5–10 business days, depending on your bank.",
        tone: "positive",
      });
      return {
        subject: ctx.returnInfo
          ? `Refund issued for return ${ctx.returnInfo.rmaNumber}`
          : `Refund issued for order ${n}`,
        preheader: amount ? `${amount} has been refunded.` : "Your refund has been issued.",
        badge: "Refunded",
        badgeTone: "positive",
        heading: "Your refund has been issued.",
        intro: withGreeting(
          ctx.returnInfo
            ? `your refund for return ${ctx.returnInfo.rmaNumber} has been issued.`
            : `your refund for order ${n} has been issued.`,
        ),
        callouts,
        ctaLabel: "View your order",
      };
    }

    case "payment.voided":
      callouts.push({
        title: "Payment voided",
        body: "Any authorisation hold on your card has been released by GlowCare.",
      });
      return {
        subject: `Payment voided for order ${n}`,
        preheader: `The payment for order ${n} was voided.`,
        badge: "Payment voided",
        badgeTone: "neutral",
        heading: "Payment voided.",
        intro: withGreeting(`the payment for order ${n} has been voided.`),
        callouts,
        ctaLabel: "View your order",
      };

    case "order.return_requested":
      callouts.push({
        title: "Return request received",
        body: "Our team will review your request and email you with the next steps. Keep the items and packaging until then.",
      });
      return {
        subject: ctx.returnInfo ? `Return ${ctx.returnInfo.rmaNumber} requested` : `Return requested for order ${n}`,
        preheader: "We have received your return request.",
        badge: "Return requested",
        badgeTone: "neutral",
        heading: "We have your return request.",
        intro: withGreeting(
          ctx.returnInfo
            ? `we have received your return request ${ctx.returnInfo.rmaNumber} for order ${n}.`
            : `we have received your return request for order ${n}.`,
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.approved":
      callouts.push({
        title: "Return approved",
        body: "We will send your return label and collection details shortly.",
        tone: "positive",
      });
      return {
        subject: `Return ${ctx.returnInfo?.rmaNumber ?? n} approved`,
        preheader: "Your return has been approved.",
        badge: "Approved",
        badgeTone: "positive",
        heading: "Your return is approved.",
        intro: withGreeting(
          ctx.returnInfo ? `return ${ctx.returnInfo.rmaNumber} has been approved.` : `your return has been approved.`,
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.rejected":
      callouts.push({
        title: "Return not approved",
        body: "Reply to this email if you would like us to review the decision or explain the policy that applied.",
        tone: "negative",
      });
      return {
        subject: `Return ${ctx.returnInfo?.rmaNumber ?? n} was not approved`,
        preheader: "Your return request was not approved.",
        badge: "Not approved",
        badgeTone: "negative",
        heading: "We could not approve this return.",
        intro: withGreeting(
          ctx.returnInfo ? `return ${ctx.returnInfo.rmaNumber} was not approved.` : "your return was not approved.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.label_issued":
      callouts.push({
        title: "Return label ready",
        body: "Pack the items securely and hand the parcel to the courier with the label attached.",
      });
      return {
        subject: `Your return label for ${ctx.returnInfo?.rmaNumber ?? n} is ready`,
        preheader: "Your return label is ready to use.",
        badge: "Label issued",
        badgeTone: "neutral",
        heading: "Your return label is ready.",
        intro: withGreeting(
          ctx.returnInfo ? `the label for return ${ctx.returnInfo.rmaNumber} is ready.` : "your return label is ready.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.in_transit":
      callouts.push({
        title: "On its way back",
        body: "We will email you as soon as your parcel reaches our returns desk.",
      });
      return {
        subject: `Return ${ctx.returnInfo?.rmaNumber ?? n} is on its way back`,
        preheader: "Your return parcel is in transit.",
        badge: "In transit",
        badgeTone: "neutral",
        heading: "Your return is on its way back.",
        intro: withGreeting(
          ctx.returnInfo ? `return ${ctx.returnInfo.rmaNumber} is in transit to us.` : "your return is in transit to us.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.received":
      callouts.push({
        title: "Parcel received",
        body: "Our team will inspect the items and email you with the outcome.",
      });
      return {
        subject: `We received return ${ctx.returnInfo?.rmaNumber ?? n}`,
        preheader: "Your return parcel has arrived.",
        badge: "Received",
        badgeTone: "positive",
        heading: "We have your return parcel.",
        intro: withGreeting(
          ctx.returnInfo ? `we received return ${ctx.returnInfo.rmaNumber}.` : "we received your return parcel.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.inspected":
      callouts.push({
        title: "Inspection complete",
        body: "We have finished checking the returned items and will confirm your refund or exchange next.",
      });
      return {
        subject: `Return ${ctx.returnInfo?.rmaNumber ?? n} has been inspected`,
        preheader: "Your returned items have been inspected.",
        badge: "Inspected",
        badgeTone: "neutral",
        heading: "Your return has been inspected.",
        intro: withGreeting(
          ctx.returnInfo ? `return ${ctx.returnInfo.rmaNumber} has been inspected.` : "your return has been inspected.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.refund_pending":
      callouts.push({
        title: "Refund in progress",
        body: "Your refund has been approved and is being processed. We will confirm once it has been issued.",
      });
      return {
        subject: `Refund for return ${ctx.returnInfo?.rmaNumber ?? n} is being processed`,
        preheader: "Your refund is being processed.",
        badge: "Refund pending",
        badgeTone: "neutral",
        heading: "Your refund is being processed.",
        intro: withGreeting(
          ctx.returnInfo
            ? `the refund for return ${ctx.returnInfo.rmaNumber} is being processed.`
            : "your refund is being processed.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.exchanged":
      callouts.push({
        title: "Exchange arranged",
        body: "We are preparing your replacement items and will email tracking details when they ship.",
        tone: "positive",
      });
      return {
        subject: `Exchange arranged for ${ctx.returnInfo?.rmaNumber ?? n}`,
        preheader: "Your exchange is being prepared.",
        badge: "Exchange",
        badgeTone: "positive",
        heading: "Your exchange is arranged.",
        intro: withGreeting(
          ctx.returnInfo ? `the exchange for return ${ctx.returnInfo.rmaNumber} is being prepared.` : "your exchange is being prepared.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    case "return.closed":
      return {
        subject: `Return ${ctx.returnInfo?.rmaNumber ?? n} is closed`,
        preheader: "Your return has been closed.",
        badge: "Closed",
        badgeTone: "neutral",
        heading: "Your return is closed.",
        intro: withGreeting(
          ctx.returnInfo ? `return ${ctx.returnInfo.rmaNumber} is now closed.` : "your return is now closed.",
        ),
        callouts,
        ctaLabel: "View your order",
      };

    default:
      return {
        subject: `Update on order ${n}`,
        preheader: `There is an update on order ${n}.`,
        badge: "Order update",
        badgeTone: "neutral",
        heading: "There is an update on your order.",
        intro: withGreeting(`order ${n} has been updated.`),
        callouts,
        ctaLabel: "View your order",
      };
  }
}

export function renderNotificationEmail(ctx: EmailContext): RenderedEmail {
  const content = contentFor(ctx);
  const descriptor = describeEvent(ctx.eventType);
  if (!descriptor) {
    throw new Error(`No email template for event type "${ctx.eventType}".`);
  }

  const date = orderDate(ctx);
  const details: { label: string; value: string }[] = [{ label: "Order", value: ctx.order.number }];
  if (date) details.push({ label: "Placed", value: date });
  details.push({ label: "Order status", value: ctx.order.status.replace(/_/g, " ") });
  details.push({ label: "Payment", value: ctx.order.paymentStatus.replace(/_/g, " ") });
  const rma = returnDetails(ctx);
  if (rma.length > 0) details.push({ label: "Return", value: rma.join(" · ") });

  const sections = [
    renderCard("Order details", details),
    renderItems(ctx.items),
    renderTotals(ctx.order),
    ...content.callouts.map((callout) => renderCallout(callout)),
  ];

  const html = renderShell({
    title: content.subject,
    preheader: content.preheader,
    badge: content.badge,
    badgeTone: content.badgeTone,
    heading: content.heading,
    intro: content.intro,
    sections,
    cta: { label: content.ctaLabel, href: trackUrl(ctx) },
    footerNote: content.footerNote ?? null,
    supportEmail: ctx.supportEmail,
    siteUrl: ctx.siteUrl,
  });

  return {
    subject: content.subject,
    preheader: content.preheader,
    html,
    text: renderText(ctx, content, details),
  };
}

function renderText(
  ctx: EmailContext,
  content: TemplateContent,
  details: { label: string; value: string }[],
): string {
  const lines: string[] = [content.heading, "", content.intro, ""];

  for (const detail of details) lines.push(`${detail.label}: ${detail.value}`);
  lines.push("");

  if (ctx.items.length > 0) {
    lines.push("YOUR ITEMS");
    for (const item of ctx.items) {
      const meta = [item.variantTitle, item.sku].filter(Boolean).join(" · ");
      lines.push(
        `- ${item.qty} × ${item.name}${meta ? ` (${meta})` : ""} — ${formatEmailMoney(item.lineTotalMinor)}`,
      );
    }
    lines.push("");
    lines.push(`Subtotal: ${formatBDT(ctx.order.subtotalMinor)}`);
    lines.push(`Shipping: ${formatBDT(ctx.order.shippingMinor)}`);
    if (ctx.order.discountMinor && ctx.order.discountMinor > 0) {
      lines.push(`Discount: -${formatBDT(ctx.order.discountMinor)}`);
    }
    if (ctx.order.vatMinor && ctx.order.vatMinor > 0) lines.push(`VAT: ${formatBDT(ctx.order.vatMinor)}`);
    lines.push(`Total: ${formatBDT(ctx.order.totalMinor)}`);
    lines.push("");
  }

  for (const callout of content.callouts) {
    lines.push(`${callout.title}: ${callout.body}`, "");
  }

  lines.push(`${content.ctaLabel}: ${trackUrl(ctx)}`, "");
  lines.push(`Questions? Write to ${ctx.supportEmail}.`);
  lines.push("You are receiving this because you placed an order or opened a return with GlowCare.");
  lines.push(`GlowCare · ${ctx.siteUrl}`);

  return lines.join("\n");
}

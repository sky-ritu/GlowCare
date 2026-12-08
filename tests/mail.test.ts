import { describe, it, expect, vi } from "vitest";

import { describeEvent, MAIL_EVENT_TYPES } from "@/lib/mail/events";
import {
  isRecipientAllowed,
  isValidEmail,
  maskEmail,
  resolveRecipient,
} from "@/lib/mail/recipients";
import {
  buildIdempotencyKey,
  describeDispatchFailure,
  planDispatch,
} from "@/lib/mail/policy";
import { renderNotificationEmail } from "@/lib/mail/templates";
import { ResendMailProvider } from "@/lib/mail/providers/resend";
import {
  deliverOutboxEvent,
  type DeliveryDataSource,
  type DeliveryRecord,
  type OutboxEventRow,
} from "@/lib/mail/dispatch";
import { tagLiveEventPayload } from "@/lib/mail/origin";
import { backoffSeconds, planRetry } from "@/lib/outbox";
import { getMailConfig, type MailConfig } from "@/lib/mail/config";
import type { EmailContext, MailMessage, MailProvider } from "@/lib/mail/types";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";

const baseContext: EmailContext = {
  eventType: "order.placed",
  order: {
    number: "GC-100001",
    status: "confirmed",
    paymentStatus: "paid",
    currency: "BDT",
    subtotalMinor: 240000,
    shippingMinor: 6000,
    discountMinor: 0,
    vatMinor: 0,
    totalMinor: 246000,
    placedAt: "2026-12-01T10:00:00.000Z",
    customerName: "Ayesha Rahman",
  },
  items: [
    {
      name: "Bright Morning C Serum",
      variantTitle: "30 ml",
      sku: "GC-SER-30",
      qty: 2,
      unitPriceMinor: 120000,
      lineTotalMinor: 240000,
    },
  ],
  recipientName: "Ayesha Rahman",
  supportEmail: "support@glowcare.test",
  siteUrl: "https://glowcare.test",
};

const baseConfig: MailConfig = {
  provider: "resend",
  apiKey: "re_test_key",
  from: "GlowCare <orders@glowcare.test>",
  replyTo: null,
  supportEmail: "support@glowcare.test",
  siteUrl: "https://glowcare.test",
  devAllowlist: [],
  isProduction: true,
  holdMissingRecipients: true,
  misconfigured: null,
};

const orderRow = {
  id: ORDER_ID,
  order_number: "GC-100001",
  customer_id: null,
  email: "ayesha@example.com",
  status: "confirmed",
  payment_status: "paid",
  currency: "BDT",
  subtotal_minor: 240000,
  shipping_minor: 6000,
  discount_minor: 0,
  vat_minor: 0,
  total_minor: 246000,
  placed_at: "2026-12-01T10:00:00.000Z",
  shipping_address: { recipient_name: "Ayesha Rahman" },
};

const itemRows = [
  {
    product_name: "Bright Morning C Serum",
    variant_title: "30 ml",
    sku: "GC-SER-30",
    qty: 2,
    unit_price_minor: 120000,
    line_total_minor: 240000,
  },
];

function makeEvent(overrides: Partial<OutboxEventRow> = {}): OutboxEventRow {
  return {
    id: EVENT_ID,
    event_type: "order.placed",
    aggregate_type: "order",
    aggregate_id: ORDER_ID,
    // Events this code creates carry the live marker; anything else is held.
    payload: tagLiveEventPayload({ order_number: "GC-100001" }),
    attempts: 1,
    max_attempts: 5,
    ...overrides,
  };
}

function makeSource(overrides: Partial<DeliveryDataSource> = {}) {
  const records: DeliveryRecord[] = [];
  const source: DeliveryDataSource = {
    getOrder: async () => orderRow,
    getItems: async () => itemRows,
    getShipment: async () => null,
    getReturn: async () => null,
    getRefund: async () => null,
    getAccountEmail: async () => null,
    hasDeliveredEmail: async () => false,
    recordDelivery: async (record) => {
      records.push(record);
    },
    ...overrides,
  };
  return { source, records };
}

function makeProvider(result: Awaited<ReturnType<MailProvider["send"]>> = { ok: true, id: "msg_123" }) {
  const sent: MailMessage[] = [];
  const provider: MailProvider = {
    name: "fake",
    send: async (message) => {
      sent.push(message);
      return result;
    },
  };
  return { provider, sent };
}

describe("recipient resolution", () => {
  it("uses the order email first", () => {
    expect(resolveRecipient({ orderEmail: "order@example.com", accountEmail: "account@example.com" })?.email).toBe(
      "order@example.com",
    );
  });

  it("falls back to the account email", () => {
    expect(resolveRecipient({ orderEmail: null, accountEmail: "account@example.com" })?.email).toBe(
      "account@example.com",
    );
  });

  it("normalises whitespace and case for comparisons", () => {
    const resolved = resolveRecipient({ orderEmail: "  Ayesha@Example.COM " });
    expect(resolved?.email).toBe("Ayesha@Example.COM");
    expect(resolved?.normalisedEmail).toBe("ayesha@example.com");
  });

  it("never invents an address when both sources are missing or invalid", () => {
    expect(resolveRecipient({})).toBeNull();
    expect(resolveRecipient({ orderEmail: "", accountEmail: "not-an-email" })).toBeNull();
    expect(resolveRecipient({ orderEmail: "a@b" })).toBeNull();
  });

  it("rejects addresses with spaces or missing domains", () => {
    expect(isValidEmail("a b@example.com")).toBe(false);
    expect(isValidEmail("a@example")).toBe(false);
    expect(isValidEmail("a@example.com")).toBe(true);
  });

  it("masks addresses for logs", () => {
    expect(maskEmail("ayesha@example.com")).toBe("a***a@example.com");
    expect(maskEmail("ab@example.com")).toBe("a*@example.com");
    expect(maskEmail("nonsense")).toBe("***");
  });

  it("only allows non-production recipients on the allowlist", () => {
    expect(isRecipientAllowed("real@customer.com", { isProduction: true, allowlist: [] })).toBe(true);
    expect(isRecipientAllowed("real@customer.com", { isProduction: false, allowlist: [] })).toBe(false);
    expect(
      isRecipientAllowed("real@customer.com", { isProduction: false, allowlist: ["real@customer.com"] }),
    ).toBe(true);
    expect(isRecipientAllowed("qa@glowcare.test", { isProduction: false, allowlist: ["@glowcare.test"] })).toBe(
      true,
    );
    expect(isRecipientAllowed("someone@gmail.com", { isProduction: false, allowlist: ["@glowcare.test"] })).toBe(
      false,
    );
  });
});

describe("event mapping", () => {
  it("maps every event the app enqueues", () => {
    for (const type of MAIL_EVENT_TYPES) {
      const descriptor = describeEvent(type);
      expect(descriptor, type).not.toBeNull();
      expect(descriptor?.templateKey).toBe(type);
    }
  });

  it("classifies categories used for reporting", () => {
    expect(describeEvent("order.cancelled")?.category).toBe("cancellation");
    expect(describeEvent("order.delivered")?.category).toBe("delivery");
    expect(describeEvent("payment.paid")?.category).toBe("payment");
    expect(describeEvent("return.refunded")?.category).toBe("refund");
  });

  it("returns null for events that should not be emailed", () => {
    expect(describeEvent("order.unknown_status")).toBeNull();
    expect(describeEvent("customer.signup")).toBeNull();
  });
});

describe("templates", () => {
  it("renders every supported event without throwing", () => {
    for (const type of MAIL_EVENT_TYPES) {
      const email = renderNotificationEmail({ ...baseContext, eventType: type });
      expect(email.subject.length, type).toBeGreaterThan(4);
      expect(email.html, type).toContain("<!doctype html>");
      expect(email.text, type).toContain("GC-100001");
      expect(email.html, type).not.toContain("undefined");
      expect(email.text, type).not.toContain("undefined");
    }
  });

  it("includes the items, totals and tracking link for an order email", () => {
    const email = renderNotificationEmail(baseContext);
    expect(email.html).toContain("Bright Morning C Serum");
    expect(email.html).toContain("30 ml");
    expect(email.html).toContain("৳2,400");
    expect(email.text).toContain("2 × Bright Morning C Serum (30 ml · GC-SER-30)");
    expect(email.text).toContain("https://glowcare.test/track?number=GC-100001");
    expect(email.html).toContain("width:600px");
    expect(email.html).toContain("@media (max-width: 600px)");
    expect(email.html).toContain("GlowCare");
  });

  it("escapes customer-controlled values", () => {
    const email = renderNotificationEmail({
      ...baseContext,
      recipientName: '<script>alert("x")</script>',
      items: [
        {
          name: 'Serum <img src=x onerror="alert(1)">',
          variantTitle: null,
          sku: "GC-1",
          qty: 1,
          unitPriceMinor: 1000,
          lineTotalMinor: 1000,
        },
      ],
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.text).toContain('<img src=x onerror="alert(1)">'); // plain text carries no markup risk
  });

  it("shows refund amounts and return RMA numbers", () => {
    const email = renderNotificationEmail({
      ...baseContext,
      eventType: "return.refunded",
      returnInfo: { rmaNumber: "RMA-9001", status: "refunded", resolution: "refund" },
      refund: { amountMinor: 120000, status: "processed", method: "bkash" },
    });
    expect(email.subject).toContain("RMA-9001");
    expect(email.html).toContain("RMA-9001");
    expect(email.html).toContain("৳1,200");
    expect(email.text).toContain("৳1,200");
  });

  it("uses tracking details for shipment events", () => {
    const email = renderNotificationEmail({
      ...baseContext,
      eventType: "order.shipped",
      shipment: {
        trackingNumber: "SF-777",
        carrierName: "Steadfast",
        trackingUrl: "https://steadfast.com.bd/tracking/SF-777",
      },
    });
    expect(email.html).toContain("SF-777");
    expect(email.html).toContain("Steadfast");
  });

  it("includes the cancellation reason when supplied", () => {
    const email = renderNotificationEmail({
      ...baseContext,
      eventType: "order.cancelled",
      note: "Requested by customer",
    });
    expect(email.text).toContain("Requested by customer");
  });
});

describe("dispatch policy", () => {
  const base = { hasTemplate: true, duplicateAlreadySent: false, recipientEmail: "a@example.com", isProduction: true, allowlist: [] };

  it("sends when everything is in order", () => {
    expect(planDispatch(base)).toEqual({ action: "send" });
  });

  it("skips unknown events and duplicates", () => {
    expect(planDispatch({ ...base, hasTemplate: false }).reason).toBe("no_template");
    expect(planDispatch({ ...base, duplicateAlreadySent: true }).reason).toBe("already_sent");
  });

  it("fails permanently without a recipient or outside the dev allowlist", () => {
    expect(planDispatch({ ...base, recipientEmail: null }).reason).toBe("missing_recipient");
    expect(planDispatch({ ...base, isProduction: false }).reason).toBe("dev_recipient_blocked");
  });

  it("builds a stable per-event idempotency key", () => {
    expect(buildIdempotencyKey(EVENT_ID)).toBe(`glowcare-outbox-${EVENT_ID}`);
    expect(buildIdempotencyKey(EVENT_ID)).toBe(buildIdempotencyKey(EVENT_ID));
    expect(buildIdempotencyKey("other")).not.toBe(buildIdempotencyKey(EVENT_ID));
  });

  it("explains each failure reason", () => {
    expect(describeDispatchFailure("missing_recipient")).toMatch(/No customer email/);
    expect(describeDispatchFailure("dev_recipient_blocked")).toMatch(/EMAIL_DEV_ALLOWLIST/);
  });
});

describe("resend provider", () => {
  const message: MailMessage = {
    to: "ayesha@example.com",
    subject: "Order GC-100001 received",
    html: "<p>Hello</p>",
    text: "Hello",
    idempotencyKey: `glowcare-outbox-${EVENT_ID}`,
  };

  function providerWith(response: Response | Error) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (response instanceof Error) throw response;
      return response;
    }) as unknown as typeof fetch;
    return { provider: new ResendMailProvider({ apiKey: "re_test", from: "GlowCare <orders@glowcare.test>", fetchImpl }), calls };
  }

  it("posts to Resend with auth, idempotency and both bodies", async () => {
    const { provider, calls } = providerWith(new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    const result = await provider.send(message);
    expect(result).toEqual({ ok: true, id: "msg_1" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe(message.idempotencyKey);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.to).toEqual(["ayesha@example.com"]);
    expect(body.html).toBe("<p>Hello</p>");
    expect(body.text).toBe("Hello");
    expect(body.from).toContain("orders@glowcare.test");
  });

  it("retries rate limits and server errors", async () => {
    for (const status of [429, 500, 503]) {
      const { provider } = providerWith(new Response(JSON.stringify({ message: "busy" }), { status }));
      const result = await provider.send(message);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.retryable).toBe(true);
      expect(result.ok === false && result.error).toContain(String(status));
    }
  });

  it("fails permanently on a rejected request", async () => {
    const { provider } = providerWith(new Response(JSON.stringify({ message: "invalid from" }), { status: 422 }));
    const result = await provider.send(message);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.retryable).toBe(false);
  });

  it("treats network and timeout errors as retryable", async () => {
    const network = providerWith(new Error("ECONNRESET"));
    const networkResult = await network.provider.send(message);
    expect(networkResult.ok === false && networkResult.retryable).toBe(true);

    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    const timeout = providerWith(abort);
    const timeoutResult = await timeout.provider.send(message);
    expect(timeoutResult.ok === false && timeoutResult.retryable).toBe(true);
    expect(timeoutResult.ok === false && timeoutResult.error).toMatch(/timed out/);
  });

  it("refuses to construct without credentials or a from address", () => {
    expect(() => new ResendMailProvider({ apiKey: "", from: "a@b.co" })).toThrow();
    expect(() => new ResendMailProvider({ apiKey: "re_x", from: "" })).toThrow();
  });
});

describe("outbox delivery", () => {
  it("sends one email with a per-event idempotency key and logs it", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();
    const outcome = await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });

    expect(outcome.action).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("ayesha@example.com");
    expect(sent[0].idempotencyKey).toBe(`glowcare-outbox-${EVENT_ID}`);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: "sent", outboxEventId: EVENT_ID, eventType: "order.placed" });
    expect(records[0].recipient).not.toBe("ayesha@example.com"); // masked in the log
  });

  it("does not send again when a delivery was already recorded", async () => {
    const { source } = makeSource({ hasDeliveredEmail: async () => true });
    const { provider, sent } = makeProvider();
    const outcome = await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });
    expect(outcome).toMatchObject({ action: "skipped", reason: "already_sent" });
    expect(sent).toHaveLength(0);
  });

  it("never emails without a usable recipient", async () => {
    const { source, records } = makeSource({ getOrder: async () => ({ ...orderRow, email: null, customer_id: null }) });
    const { provider, sent } = makeProvider();
    const outcome = await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });
    expect(outcome.action).toBe("failed");
    expect(outcome.retryable).toBe(false);
    expect(outcome.error).toMatch(/No customer email/);
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("falls back to the account email", async () => {
    const { source } = makeSource({
      getOrder: async () => ({ ...orderRow, email: null, customer_id: "user-1" }),
      getAccountEmail: async () => "account@example.com",
    });
    const { provider, sent } = makeProvider();
    await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });
    expect(sent[0].to).toBe("account@example.com");
  });

  it("blocks real recipients outside production", async () => {
    const { source } = makeSource();
    const { provider, sent } = makeProvider();
    const outcome = await deliverOutboxEvent({
      event: makeEvent(),
      source,
      provider,
      config: { ...baseConfig, isProduction: false, devAllowlist: [] },
    });
    expect(outcome).toMatchObject({ action: "failed", retryable: false });
    expect(outcome.error).toMatch(/EMAIL_DEV_ALLOWLIST/);
    expect(sent).toHaveLength(0);
  });

  it("allows an allowlisted dev recipient", async () => {
    const { source } = makeSource();
    const { provider, sent } = makeProvider();
    await deliverOutboxEvent({
      event: makeEvent(),
      source,
      provider,
      config: { ...baseConfig, isProduction: false, devAllowlist: ["@example.com"] },
    });
    expect(sent).toHaveLength(1);
  });

  it("skips events with no template instead of inventing an email", async () => {
    const { source } = makeSource();
    const { provider, sent } = makeProvider();
    const outcome = await deliverOutboxEvent({
      event: makeEvent({ event_type: "customer.signup" }),
      source,
      provider,
      config: baseConfig,
    });
    expect(outcome).toMatchObject({ action: "skipped", reason: "no_template" });
    expect(sent).toHaveLength(0);
  });

  it("fails when the referenced order is gone", async () => {
    const { source } = makeSource({ getOrder: async () => null });
    const { provider } = makeProvider();
    const outcome = await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });
    expect(outcome).toMatchObject({ action: "failed", retryable: false });
  });

  it("propagates retryable provider failures and logs the attempt", async () => {
    const { source, records } = makeSource();
    const { provider } = makeProvider({ ok: false, error: "Resend rejected the email (503)", retryable: true, status: 503 });
    const outcome = await deliverOutboxEvent({ event: makeEvent(), source, provider, config: baseConfig });
    expect(outcome).toMatchObject({ action: "failed", retryable: true });
    expect(records[0]).toMatchObject({ status: "failed" });
    expect(records[0].error).toContain("503");
  });

  it("renders shipment details from the related shipment", async () => {
    const { source } = makeSource({
      getShipment: async () => ({
        tracking_number: "SF-777",
        status: "in_transit",
        carrier_name: "Steadfast",
        tracking_url_template: "https://steadfast.com.bd/tracking/{tracking_number}",
      }),
    });
    const { provider, sent } = makeProvider();
    await deliverOutboxEvent({
      event: makeEvent({ event_type: "order.shipped", payload: tagLiveEventPayload({ tracking_number: "SF-777" }) }),
      source,
      provider,
      config: baseConfig,
    });
    expect(sent[0].html).toContain("SF-777");
    expect(sent[0].html).toContain("https://steadfast.com.bd/tracking/SF-777");
  });
});

describe("retry planning", () => {
  it("retries transient failures with backoff until the attempt cap", () => {
    expect(planRetry(1, 5, true)).toEqual({ status: "pending", delaySeconds: backoffSeconds(1) });
    expect(planRetry(4, 5, true).status).toBe("pending");
    expect(planRetry(5, 5, true).status).toBe("failed");
  });

  it("never retries permanent failures", () => {
    expect(planRetry(1, 5, false)).toEqual({ status: "failed", delaySeconds: 0 });
  });

  it("keeps delays bounded", () => {
    expect(planRetry(30, 40, true).delaySeconds).toBeLessThanOrEqual(3600);
  });
});

describe("mail configuration", () => {
  const snapshot = { ...process.env };

  function withEnv(vars: Record<string, string | undefined>) {
    const next = { ...snapshot };
    for (const [key, value] of Object.entries(vars)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    process.env = next;
    return getMailConfig();
  }

  it("defaults to the log provider", () => {
    const config = withEnv({ EMAIL_PROVIDER: undefined, RESEND_API_KEY: undefined });
    expect(config.provider).toBe("log");
    expect(config.misconfigured).toBeNull();
  });

  it("fails closed when Resend is selected without credentials", () => {
    const config = withEnv({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: undefined, EMAIL_FROM: undefined });
    expect(config.misconfigured).toMatch(/RESEND_API_KEY/);
  });

  it("requires EMAIL_FROM for Resend", () => {
    const config = withEnv({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_x", EMAIL_FROM: undefined });
    expect(config.misconfigured).toMatch(/EMAIL_FROM/);
  });

  it("reports an unknown provider instead of silently using log", () => {
    const config = withEnv({ EMAIL_PROVIDER: "sendgrid" });
    expect(config.misconfigured).toMatch(/Unknown EMAIL_PROVIDER/);
  });

  it("parses the dev allowlist", () => {
    const config = withEnv({ EMAIL_DEV_ALLOWLIST: "qa@glowcare.test, @example.com" });
    expect(config.devAllowlist).toEqual(["qa@glowcare.test", "@example.com"]);
  });

  process.env = snapshot;
});

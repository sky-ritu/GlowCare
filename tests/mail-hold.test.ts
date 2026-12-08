import { describe, it, expect } from "vitest";

import {
  HOLD_LAST_ERROR_PREFIX,
  describeHoldReason,
  planDispatch,
} from "@/lib/mail/policy";
import {
  deliverOutboxEvent,
  type DeliveryDataSource,
  type DeliveryRecord,
  type OutboxEventRow,
} from "@/lib/mail/dispatch";
import { getMailConfig, type MailConfig } from "@/lib/mail/config";
import type { MailMessage, MailProvider } from "@/lib/mail/types";
import { tagLiveEventPayload } from "@/lib/mail/origin";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";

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

const orderWithoutEmail = {
  id: ORDER_ID,
  order_number: "GC-100001",
  customer_id: null,
  email: null,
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

function makeEvent(overrides: Partial<OutboxEventRow> = {}): OutboxEventRow {
  return {
    id: EVENT_ID,
    event_type: "order.placed",
    aggregate_type: "order",
    aggregate_id: ORDER_ID,
    // Live-marked so these tests exercise the recipient hold, not the age gate.
    payload: tagLiveEventPayload({ order_number: "GC-100001" }),
    attempts: 1,
    max_attempts: 5,
    ...overrides,
  };
}

function makeSource(overrides: Partial<DeliveryDataSource> = {}) {
  const records: DeliveryRecord[] = [];
  const source: DeliveryDataSource = {
    getOrder: async () => orderWithoutEmail,
    getItems: async () => [],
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

function makeProvider() {
  const sent: MailMessage[] = [];
  const provider: MailProvider = {
    name: "fake",
    send: async (message) => {
      sent.push(message);
      return { ok: true, id: "msg_1" };
    },
  };
  return { provider, sent };
}

describe("missing-recipient hold policy", () => {
  const base = {
    hasTemplate: true,
    duplicateAlreadySent: false,
    recipientEmail: null as string | null,
    isProduction: true,
    allowlist: [] as string[],
  };

  it("parks an unresolved recipient instead of failing when the hold is on", () => {
    expect(planDispatch({ ...base, holdUnresolvedRecipients: true })).toEqual({
      action: "hold",
      reason: "missing_recipient",
    });
  });

  it("keeps the old terminal failure when the hold is off", () => {
    expect(planDispatch({ ...base, holdUnresolvedRecipients: false })).toEqual({
      action: "fail",
      reason: "missing_recipient",
    });
    expect(planDispatch(base)).toEqual({ action: "fail", reason: "missing_recipient" });
  });

  it("never holds an event that was already delivered", () => {
    const plan = planDispatch({
      ...base,
      duplicateAlreadySent: true,
      holdUnresolvedRecipients: true,
    });
    expect(plan).toEqual({ action: "skip", reason: "already_sent" });
  });

  it("writes a hold notice an admin can act on", () => {
    const reason = describeHoldReason();
    expect(reason.startsWith(HOLD_LAST_ERROR_PREFIX)).toBe(true);
    expect(reason).toMatch(/No customer email/);
    expect(reason).toMatch(/requeue/i);
  });
});

describe("delivery with an unresolved recipient", () => {
  it("holds the event and sends nothing when the hold is enabled", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(),
      source,
      provider,
      config: baseConfig,
      holdUnresolvedRecipients: true,
    });

    expect(outcome.action).toBe("held");
    expect(outcome.retryable).toBe(false);
    expect(outcome.error).toContain(HOLD_LAST_ERROR_PREFIX);
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("still fails without side effects when the hold is disabled", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(),
      source,
      provider,
      config: { ...baseConfig, holdMissingRecipients: false },
      holdUnresolvedRecipients: false,
    });

    expect(outcome.action).toBe("failed");
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });
});

describe("hold configuration", () => {
  const snapshot = { ...process.env };

  function withEnv(vars: Record<string, string | undefined>) {
    const next = { ...snapshot };
    for (const [key, value] of Object.entries(vars)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    process.env = next;
    try {
      return getMailConfig();
    } finally {
      process.env = snapshot;
    }
  }

  it("is on by default, so enabling the dispatcher cannot consume events without an address", () => {
    expect(withEnv({ EMAIL_HOLD_MISSING_RECIPIENT: undefined }).holdMissingRecipients).toBe(true);
  });

  it("is only disabled by an explicit false", () => {
    expect(withEnv({ EMAIL_HOLD_MISSING_RECIPIENT: "false" }).holdMissingRecipients).toBe(false);
    expect(withEnv({ EMAIL_HOLD_MISSING_RECIPIENT: "FALSE" }).holdMissingRecipients).toBe(false);
    expect(withEnv({ EMAIL_HOLD_MISSING_RECIPIENT: "true" }).holdMissingRecipients).toBe(true);
    expect(withEnv({ EMAIL_HOLD_MISSING_RECIPIENT: "" }).holdMissingRecipients).toBe(true);
  });
});

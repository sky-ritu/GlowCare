import { describe, it, expect } from "vitest";

import {
  APPROVAL_REASON_MIN_LENGTH,
  DISPATCH_APPROVAL_KEY,
  DISPATCH_ORIGIN_KEY,
  LIVE_DISPATCH_ORIGIN,
  hasDispatchApprovalRecord,
  isLiveDispatchEvent,
  planHistoricalDispatch,
  readDispatchApproval,
  tagLiveEventPayload,
  withDispatchApproval,
} from "@/lib/mail/origin";
import { HOLD_LAST_ERROR_PREFIX, describeHoldReason, planDispatch } from "@/lib/mail/policy";
import {
  deliverOutboxEvent,
  type DeliveryDataSource,
  type DeliveryRecord,
  type OutboxEventRow,
} from "@/lib/mail/dispatch";
import { getMailConfig, type MailConfig } from "@/lib/mail/config";
import { planHistoricalApproval, type HistoricalApprovalCandidate } from "@/lib/order-email";
import type { MailMessage, MailProvider } from "@/lib/mail/types";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORDER_ID = "99999999-9999-4999-8999-999999999999";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_EVENT_ID = "33333333-3333-4333-8333-333333333333";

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

/** A perfectly deliverable order: valid address, paid, in production. */
const orderWithEmail = {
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

/** The shape every one of the pre-existing queue rows has. */
const historicalPayload = { order_number: "GC-100001" };

const approval = { by: "staff-1", at: "2026-12-07T09:00:00.000Z", reason: "Customer asked for the missing confirmation." };

function makeEvent(payload: unknown, overrides: Partial<OutboxEventRow> = {}): OutboxEventRow {
  return {
    id: EVENT_ID,
    event_type: "order.placed",
    aggregate_type: "order",
    aggregate_id: ORDER_ID,
    payload,
    attempts: 1,
    max_attempts: 5,
    ...overrides,
  };
}

function makeSource(overrides: Partial<DeliveryDataSource> = {}) {
  const records: DeliveryRecord[] = [];
  const source: DeliveryDataSource = {
    getOrder: async () => orderWithEmail,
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

describe("historical gate", () => {
  it("treats an event without the live marker as historical", () => {
    expect(planHistoricalDispatch(historicalPayload)).toEqual({
      allowed: false,
      historical: true,
      reason: "historical_unapproved",
    });
  });

  it("allows an event this code created", () => {
    expect(planHistoricalDispatch(tagLiveEventPayload(historicalPayload))).toEqual({
      allowed: true,
      historical: false,
    });
    expect(isLiveDispatchEvent(tagLiveEventPayload())).toBe(true);
  });

  it("keeps the business payload intact when stamping", () => {
    const tagged = tagLiveEventPayload({ order_number: "GC-100001", reason: "damaged" });
    expect(tagged.order_number).toBe("GC-100001");
    expect(tagged.reason).toBe("damaged");
    expect(tagged[DISPATCH_ORIGIN_KEY]).toBe(LIVE_DISPATCH_ORIGIN);
  });

  it("fails closed on unknown markers and non-object payloads", () => {
    for (const payload of [
      null,
      undefined,
      "order.placed",
      [],
      { [DISPATCH_ORIGIN_KEY]: "legacy" },
      { [DISPATCH_ORIGIN_KEY]: "test" },
      { [DISPATCH_ORIGIN_KEY]: null },
      { order_number: "GC-100001", [DISPATCH_ORIGIN_KEY]: "LIVE" },
    ]) {
      expect(planHistoricalDispatch(payload).allowed, JSON.stringify(payload)).toBe(false);
    }
  });

  it("allows a historical event only with a complete approval", () => {
    const gate = planHistoricalDispatch(withDispatchApproval(historicalPayload, approval));
    expect(gate).toEqual({ allowed: true, historical: true, approval });
  });

  it("rejects a half-written or malformed approval", () => {
    const broken = [
      { [DISPATCH_APPROVAL_KEY]: null },
      { [DISPATCH_APPROVAL_KEY]: "yes" },
      { [DISPATCH_APPROVAL_KEY]: { by: "", at: approval.at, reason: approval.reason } },
      { [DISPATCH_APPROVAL_KEY]: { by: approval.by, at: approval.at, reason: "" } },
      { [DISPATCH_APPROVAL_KEY]: { by: approval.by, at: approval.at, reason: "ok" } },
      { [DISPATCH_APPROVAL_KEY]: { by: "staff-1", at: "not-a-date", reason: approval.reason } },
      { [DISPATCH_APPROVAL_KEY]: { by: "staff-1", at: "", reason: approval.reason } },
      { [DISPATCH_APPROVAL_KEY]: [] },
    ];
    for (const payload of broken) {
      expect(readDispatchApproval(payload), JSON.stringify(payload)).toBeNull();
      expect(planHistoricalDispatch(payload).allowed, JSON.stringify(payload)).toBe(false);
    }
  });

  it("does not mutate the payload it approves", () => {
    const payload = { order_number: "GC-100001" };
    withDispatchApproval(payload, approval);
    expect(payload).toEqual({ order_number: "GC-100001" });
  });
});

describe("dispatch planning with historical events", () => {
  const base = {
    hasTemplate: true,
    duplicateAlreadySent: false,
    recipientEmail: "ayesha@example.com",
    isProduction: true,
    allowlist: [] as string[],
  };

  it("holds an unapproved historical event even with a valid recipient", () => {
    expect(planDispatch({ ...base, historicalUnapproved: true })).toEqual({
      action: "hold",
      reason: "historical_unapproved",
    });
  });

  it("cannot be disabled by the missing-recipient flag", () => {
    for (const holdUnresolvedRecipients of [true, false, undefined]) {
      expect(planDispatch({ ...base, historicalUnapproved: true, holdUnresolvedRecipients })).toEqual({
        action: "hold",
        reason: "historical_unapproved",
      });
    }
  });

  it("sends only once the gate is satisfied", () => {
    expect(planDispatch({ ...base, historicalUnapproved: false })).toEqual({ action: "send" });
  });

  it("still lets an existing delivery win over the age gate", () => {
    expect(planDispatch({ ...base, historicalUnapproved: true, duplicateAlreadySent: true })).toEqual({
      action: "skip",
      reason: "already_sent",
    });
  });

  it("explains the historical hold in words an admin can act on", () => {
    const reason = describeHoldReason("historical_unapproved");
    expect(reason.startsWith(HOLD_LAST_ERROR_PREFIX)).toBe(true);
    expect(reason).toMatch(/before real email delivery was enabled/);
    expect(reason).toMatch(/approve/i);
  });
});

describe("delivering a historical event", () => {
  it("holds a pre-existing event that belongs to an order with a valid email", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(historicalPayload),
      source,
      provider,
      config: baseConfig,
      holdUnresolvedRecipients: true,
    });

    expect(outcome).toEqual({
      action: "held",
      reason: "historical_unapproved",
      error: describeHoldReason("historical_unapproved"),
      retryable: false,
    });
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("holds a historical event even when the missing-recipient hold is off", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(historicalPayload),
      source,
      provider,
      config: { ...baseConfig, holdMissingRecipients: false },
      holdUnresolvedRecipients: false,
    });

    expect(outcome.action).toBe("held");
    expect(outcome.reason).toBe("historical_unapproved");
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("holds a historical event whose approval does not validate", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent({ ...historicalPayload, [DISPATCH_APPROVAL_KEY]: { by: "", at: "", reason: "" } }),
      source,
      provider,
      config: baseConfig,
    });

    expect(outcome.action).toBe("held");
    expect(sent).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("sends a historical event once an admin approved that event", async () => {
    const { source, records } = makeSource();
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(withDispatchApproval(historicalPayload, approval)),
      source,
      provider,
      config: baseConfig,
    });

    expect(outcome.action).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("ayesha@example.com");
    expect(records).toHaveLength(1);
    expect(records[0].outboxEventId).toBe(EVENT_ID);
  });

  it("approving one event does not release its neighbour", async () => {
    const { source } = makeSource();
    const { provider, sent } = makeProvider();

    const first = await deliverOutboxEvent({
      event: makeEvent(withDispatchApproval(historicalPayload, approval), { id: EVENT_ID }),
      source,
      provider,
      config: baseConfig,
    });
    const second = await deliverOutboxEvent({
      event: makeEvent(historicalPayload, { id: OTHER_EVENT_ID }),
      source,
      provider,
      config: baseConfig,
    });

    expect(first.action).toBe("sent");
    expect(second.action).toBe("held");
    expect(sent).toHaveLength(1);
  });

  it("keeps holding a live event that has no recipient", async () => {
    const { source } = makeSource({ getOrder: async () => ({ ...orderWithEmail, email: null }) });
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(tagLiveEventPayload(historicalPayload)),
      source,
      provider,
      config: baseConfig,
      holdUnresolvedRecipients: true,
    });

    expect(outcome.action).toBe("held");
    expect(outcome.reason).toBe("missing_recipient");
    expect(sent).toHaveLength(0);
  });

  it("drains an already-delivered historical event instead of parking it again", async () => {
    const { source } = makeSource({ hasDeliveredEmail: async () => true });
    const { provider, sent } = makeProvider();

    const outcome = await deliverOutboxEvent({
      event: makeEvent(historicalPayload),
      source,
      provider,
      config: baseConfig,
    });

    expect(outcome).toEqual({ action: "skipped", reason: "already_sent", retryable: false });
    expect(sent).toHaveLength(0);
  });
});

describe("approving historical events", () => {
  const historical = (id: string, overrides: Partial<HistoricalApprovalCandidate> = {}): HistoricalApprovalCandidate => ({
    id,
    status: "pending",
    aggregateId: ORDER_ID,
    payload: { order_number: "GC-100001" },
    delivered: false,
    ...overrides,
  });

  const base = {
    orderId: ORDER_ID,
    selectedEventIds: [EVENT_ID],
    candidates: [historical(EVENT_ID)],
    reason: "Customer asked for the missing confirmation.",
    adminConfirmed: true,
    approvedBy: "staff-1",
    now: new Date("2026-12-07T09:00:00.000Z"),
  };

  it("records an approval on the selected historical event only", () => {
    const plan = planHistoricalApproval({
      ...base,
      selectedEventIds: [EVENT_ID, OTHER_EVENT_ID],
      candidates: [historical(EVENT_ID), historical(OTHER_EVENT_ID, { status: "failed" })],
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.approvals.map((item) => item.id)).toEqual([EVENT_ID, OTHER_EVENT_ID]);
    expect(plan.approvals[0].payload[DISPATCH_APPROVAL_KEY]).toEqual({
      by: "staff-1",
      at: "2026-12-07T09:00:00.000Z",
      reason: "Customer asked for the missing confirmation.",
    });
    // The approval makes the event dispatchable, nothing more.
    expect(planHistoricalDispatch(plan.approvals[0].payload)).toEqual({
      allowed: true,
      historical: true,
      approval: { by: "staff-1", at: "2026-12-07T09:00:00.000Z", reason: "Customer asked for the missing confirmation." },
    });
  });

  it("requires explicit confirmation", () => {
    const plan = planHistoricalApproval({ ...base, adminConfirmed: false });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/Confirm/i);
  });

  it("requires a recorded reason", () => {
    const plan = planHistoricalApproval({ ...base, reason: "  ok  " });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toContain(String(APPROVAL_REASON_MIN_LENGTH));
  });

  it("refuses when the staff session is unidentified", () => {
    const plan = planHistoricalApproval({ ...base, approvedBy: "   " });
    expect(plan.ok).toBe(false);
  });

  it("refuses events that are not this order's", () => {
    const plan = planHistoricalApproval({
      ...base,
      candidates: [historical(EVENT_ID, { aggregateId: OTHER_ORDER_ID })],
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses dispatched, claimed, delivered and live events", () => {
    const cases: HistoricalApprovalCandidate[] = [
      historical(EVENT_ID, { status: "dispatched" }),
      historical(EVENT_ID, { status: "processing" }),
      historical(EVENT_ID, { delivered: true, status: "failed" }),
      historical(EVENT_ID, { payload: tagLiveEventPayload({ order_number: "GC-100001" }) }),
    ];
    for (const candidate of cases) {
      const plan = planHistoricalApproval({ ...base, candidates: [candidate] });
      expect(plan.ok, JSON.stringify(candidate)).toBe(false);
    }
  });

  it("ignores selections that were not returned by the database", () => {
    const plan = planHistoricalApproval({ ...base, selectedEventIds: [EVENT_ID, OTHER_EVENT_ID] });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.approvals.map((item) => item.id)).toEqual([EVENT_ID]);
  });

  it("does not mutate the stored payload", () => {
    const payload = { order_number: "GC-100001" };
    const plan = planHistoricalApproval({ ...base, candidates: [historical(EVENT_ID, { payload })] });
    expect(plan.ok).toBe(true);
    expect(payload).toEqual({ order_number: "GC-100001" });
  });
});

describe("approval immutability", () => {
  const approval = { by: "staff-1", at: "2026-12-01T09:00:00.000Z", reason: "Original approval." };

  const event = (overrides: Partial<HistoricalApprovalCandidate> = {}): HistoricalApprovalCandidate => ({
    id: EVENT_ID,
    status: "pending",
    aggregateId: ORDER_ID,
    payload: { order_number: "GC-100001" },
    delivered: false,
    ...overrides,
  });

  const base = {
    orderId: ORDER_ID,
    selectedEventIds: [EVENT_ID],
    candidates: [event()],
    reason: "Customer asked for the missing confirmation.",
    adminConfirmed: true,
    approvedBy: "staff-2",
    now: new Date("2026-12-07T09:00:00.000Z"),
  };

  it("refuses an event that already has a valid approval", () => {
    const plan = planHistoricalApproval({
      ...base,
      candidates: [event({ payload: withDispatchApproval({ order_number: "GC-100001" }, approval) })],
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/already approved/i);
  });

  it("never replaces the original approver, timestamp or reason", () => {
    const payload = withDispatchApproval({ order_number: "GC-100001" }, approval);
    const plan = planHistoricalApproval({
      ...base,
      approvedBy: "someone-else",
      reason: "A second, later approval attempt.",
      now: new Date("2026-12-31T23:00:00.000Z"),
      candidates: [event({ payload })],
    });

    expect(plan.ok).toBe(false);
    expect(payload[DISPATCH_APPROVAL_KEY]).toEqual(approval);
    expect(readDispatchApproval(payload)).toEqual(approval);
  });

  it("refuses the whole request when one selected event is already approved", () => {
    const plan = planHistoricalApproval({
      ...base,
      selectedEventIds: [EVENT_ID, OTHER_EVENT_ID],
      candidates: [
        event({ payload: withDispatchApproval({ order_number: "GC-100001" }, approval) }),
        event({ id: OTHER_EVENT_ID }),
      ],
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toContain(EVENT_ID);
  });

  const malformed: [string, unknown][] = [
    ["missing approver", { at: approval.at, reason: approval.reason }],
    ["blank approver", { by: "   ", at: approval.at, reason: approval.reason }],
    ["unparsable timestamp", { by: approval.by, at: "not-a-date", reason: approval.reason }],
    ["missing timestamp", { by: approval.by, reason: approval.reason }],
    ["reason too short", { by: approval.by, at: approval.at, reason: "ok" }],
    ["empty object", {}],
    ["a string", "approved"],
    ["an array", [approval]],
  ];

  it.each(malformed)("refuses to overwrite a malformed approval record (%s)", (_label, record) => {
    const payload = { order_number: "GC-100001", [DISPATCH_APPROVAL_KEY]: record };
    expect(hasDispatchApprovalRecord(payload)).toBe(true);

    const plan = planHistoricalApproval({ ...base, candidates: [event({ payload })] });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/cannot be validated/i);
    // The stored record is left byte-for-byte as it was found.
    expect(payload[DISPATCH_APPROVAL_KEY]).toEqual(record);
  });

  it("keeps holding an event whose approval record is malformed", () => {
    const gate = planHistoricalDispatch({
      order_number: "GC-100001",
      [DISPATCH_APPROVAL_KEY]: { by: approval.by, at: "not-a-date", reason: approval.reason },
    });
    expect(gate).toEqual({ allowed: false, historical: true, reason: "historical_unapproved" });
  });

  it("treats an explicit null approval as no record, so a first approval can still be recorded", () => {
    const payload = { order_number: "GC-100001", [DISPATCH_APPROVAL_KEY]: null };
    expect(hasDispatchApprovalRecord(payload)).toBe(false);

    const plan = planHistoricalApproval({ ...base, candidates: [event({ payload })] });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(readDispatchApproval(plan.approvals[0].payload)).toEqual({
      by: "staff-2",
      at: "2026-12-07T09:00:00.000Z",
      reason: "Customer asked for the missing confirmation.",
    });
  });
});

describe("historical gate configuration", () => {
  it("is not disableable through the environment", () => {
    const snapshot = { ...process.env };
    try {
      process.env.EMAIL_HOLD_MISSING_RECIPIENT = "false";
      const config = getMailConfig();
      // The flag only governs the recipient hold; the age gate stays on.
      expect(config.holdMissingRecipients).toBe(false);
      expect(planDispatch({
        hasTemplate: true,
        duplicateAlreadySent: false,
        recipientEmail: "ayesha@example.com",
        isProduction: config.isProduction,
        allowlist: config.devAllowlist,
        holdUnresolvedRecipients: config.holdMissingRecipients,
        historicalUnapproved: true,
      }).action).toBe("hold");
    } finally {
      process.env = snapshot;
    }
  });
});

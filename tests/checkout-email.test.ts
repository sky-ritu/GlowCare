import { describe, it, expect } from "vitest";

import {
  EMAIL_INVALID_MESSAGE,
  EMAIL_REQUIRED_MESSAGE,
  isValidEmail,
  normalizeEmail,
  resolveCheckoutEmail,
  validateEmail,
} from "@/lib/email";
import { isValidEmail as isValidDeliveryEmail } from "@/lib/mail/recipients";
import {
  didOrderWriteApply,
  planContactEmailUpdate,
  planNotificationRetry,
  reconcileRequeue,
  type RetryCandidate,
} from "@/lib/order-email";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORDER_ID = "99999999-9999-4999-8999-999999999999";

describe("email rules", () => {
  it("trims and lower-cases an address", () => {
    expect(validateEmail("  Ayesha@Example.COM ")).toEqual({
      ok: true,
      email: "ayesha@example.com",
    });
    expect(normalizeEmail("  Ayesha@Example.COM ")).toBe("ayesha@example.com");
  });

  it("treats a blank value as missing, not malformed", () => {
    expect(validateEmail("")).toEqual({ ok: false, message: EMAIL_REQUIRED_MESSAGE });
    expect(validateEmail("   ")).toEqual({ ok: false, message: EMAIL_REQUIRED_MESSAGE });
    expect(validateEmail(null)).toEqual({ ok: false, message: EMAIL_REQUIRED_MESSAGE });
  });

  it("rejects malformed addresses", () => {
    for (const value of ["not-an-email", "a@b", "a b@example.com", "@example.com", "a@.com"]) {
      expect(validateEmail(value)).toEqual({ ok: false, message: EMAIL_INVALID_MESSAGE });
    }
  });

  it("rejects an address longer than 254 characters", () => {
    const long = `${"a".repeat(250)}@example.com`;
    expect(validateEmail(long)).toEqual({ ok: false, message: EMAIL_INVALID_MESSAGE });
  });

  it("keeps the checkout rule and the delivery-time rule identical", () => {
    const samples = [
      "customer@example.com",
      "  Customer@Example.COM ",
      "not-an-email",
      "a@b",
      "a b@example.com",
      "",
    ];
    for (const sample of samples) {
      expect(isValidEmail(sample)).toBe(isValidDeliveryEmail(sample));
    }
  });
});

describe("resolveCheckoutEmail", () => {
  it("requires an address for a guest", () => {
    expect(resolveCheckoutEmail({ email: "", accountEmail: null })).toEqual({
      ok: false,
      message: EMAIL_REQUIRED_MESSAGE,
    });
  });

  it("accepts a guest address and normalizes it", () => {
    expect(resolveCheckoutEmail({ email: " Guest@Example.com ", accountEmail: null })).toEqual({
      ok: true,
      email: "guest@example.com",
      source: "customer",
    });
  });

  it("rejects a malformed guest address instead of falling back", () => {
    expect(resolveCheckoutEmail({ email: "bad-address", accountEmail: null })).toEqual({
      ok: false,
      message: EMAIL_INVALID_MESSAGE,
    });
  });

  it("prefills from the account when the field is blank", () => {
    expect(resolveCheckoutEmail({ email: "", accountEmail: "Account@Example.com" })).toEqual({
      ok: true,
      email: "account@example.com",
      source: "account",
    });
  });

  it("requires an address from a signed-in customer with no account email", () => {
    expect(resolveCheckoutEmail({ email: "", accountEmail: null })).toEqual({
      ok: false,
      message: EMAIL_REQUIRED_MESSAGE,
    });
    expect(resolveCheckoutEmail({ email: "   ", accountEmail: null })).toEqual({
      ok: false,
      message: EMAIL_REQUIRED_MESSAGE,
    });
  });

  it("rejects a typed malformed address even when the account has a valid one", () => {
    expect(resolveCheckoutEmail({ email: "bad@", accountEmail: "account@example.com" })).toEqual({
      ok: false,
      message: EMAIL_INVALID_MESSAGE,
    });
  });

  it("lets the customer override the account address", () => {
    expect(resolveCheckoutEmail({ email: "other@example.com", accountEmail: "account@example.com" })).toEqual({
      ok: true,
      email: "other@example.com",
      source: "customer",
    });
  });
});

describe("planContactEmailUpdate", () => {
  it("adds an address to an order that has none", () => {
    const plan = planContactEmailUpdate({
      currentEmail: null,
      submittedEmail: " Customer@Example.com ",
      reason: "confirmed by phone",
      customerConfirmed: true,
    });
    expect(plan).toEqual({
      ok: true,
      email: "customer@example.com",
      action: "order.contact_email.add",
      previousEmail: null,
    });
  });

  it("updates an existing address and keeps the previous value for the audit trail", () => {
    const plan = planContactEmailUpdate({
      currentEmail: "typo@example.com",
      submittedEmail: "correct@example.com",
      reason: "customer corrected it",
      customerConfirmed: true,
    });
    expect(plan).toEqual({
      ok: true,
      email: "correct@example.com",
      action: "order.contact_email.update",
      previousEmail: "typo@example.com",
    });
  });

  it("does not treat a case-only difference as a change", () => {
    const plan = planContactEmailUpdate({
      currentEmail: "Customer@Example.com",
      submittedEmail: "customer@example.com",
      reason: "same address",
      customerConfirmed: true,
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses without explicit customer confirmation", () => {
    const plan = planContactEmailUpdate({
      currentEmail: null,
      submittedEmail: "customer@example.com",
      reason: "guessed from the phone number",
      customerConfirmed: false,
    });
    expect(plan.ok).toBe(false);
  });

  it("requires a recorded reason", () => {
    const plan = planContactEmailUpdate({
      currentEmail: null,
      submittedEmail: "customer@example.com",
      reason: "ok",
      customerConfirmed: true,
    });
    expect(plan.ok).toBe(false);
  });

  it("rejects a malformed address", () => {
    const plan = planContactEmailUpdate({
      currentEmail: null,
      submittedEmail: "not-an-address",
      reason: "customer supplied it",
      customerConfirmed: true,
    });
    expect(plan).toEqual({ ok: false, error: EMAIL_INVALID_MESSAGE });
  });
});

describe("planNotificationRetry", () => {
  const candidates: RetryCandidate[] = [
    { id: "event-failed", status: "failed", aggregateId: ORDER_ID },
    { id: "event-dispatched", status: "dispatched", aggregateId: ORDER_ID },
    { id: "event-processing", status: "processing", aggregateId: ORDER_ID },
    { id: "event-other-order", status: "failed", aggregateId: OTHER_ORDER_ID },
  ];

  const base = {
    orderId: ORDER_ID,
    orderEmail: "customer@example.com",
    selectedEventIds: ["event-failed", "event-dispatched", "event-processing", "event-other-order"],
    candidates,
    deliveredEventIds: [] as string[],
    reason: "customer asked for the missing updates",
    customerConfirmed: true,
  };

  it("requeues only failed events that belong to the order", () => {
    expect(planNotificationRetry(base)).toEqual({ ok: true, eventIds: ["event-failed"] });
  });

  it("refuses while the order has no valid email", () => {
    expect(planNotificationRetry({ ...base, orderEmail: null }).ok).toBe(false);
    expect(planNotificationRetry({ ...base, orderEmail: "not-an-email" }).ok).toBe(false);
  });

  it("refuses without customer confirmation", () => {
    expect(planNotificationRetry({ ...base, customerConfirmed: false }).ok).toBe(false);
  });

  it("requires a recorded reason", () => {
    expect(planNotificationRetry({ ...base, reason: "x" }).ok).toBe(false);
  });

  it("refuses when nothing retryable is selected", () => {
    const plan = planNotificationRetry({
      ...base,
      selectedEventIds: ["event-dispatched", "event-other-order"],
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses when no events were selected at all", () => {
    expect(planNotificationRetry({ ...base, selectedEventIds: [] }).ok).toBe(false);
  });

  it("never requeues an event that already has a successful delivery", () => {
    const plan = planNotificationRetry({ ...base, deliveredEventIds: ["event-failed"] });
    expect(plan.ok).toBe(false);
  });

  it("requeues only the failed events without a delivery record", () => {
    const plan = planNotificationRetry({
      ...base,
      candidates: [
        { id: "event-failed", status: "failed", aggregateId: ORDER_ID },
        { id: "event-failed-2", status: "failed", aggregateId: ORDER_ID },
      ],
      selectedEventIds: ["event-failed", "event-failed-2"],
      deliveredEventIds: ["event-failed"],
    });
    expect(plan).toEqual({ ok: true, eventIds: ["event-failed-2"] });
  });

  it("does not duplicate ids when a selection repeats", () => {
    const plan = planNotificationRetry({
      ...base,
      selectedEventIds: ["event-failed", "event-failed", "event-failed"],
    });
    expect(plan).toEqual({ ok: true, eventIds: ["event-failed"] });
  });
});

describe("concurrent write reconciliation", () => {
  it("only reports the events the conditional update actually matched", () => {
    expect(reconcileRequeue(["a", "b", "c"], ["a"])).toEqual({ requeued: ["a"], skipped: ["b", "c"] });
    expect(reconcileRequeue(["a"], [])).toEqual({ requeued: [], skipped: ["a"] });
    expect(reconcileRequeue([], [])).toEqual({ requeued: [], skipped: [] });
  });

  it("treats a version-guarded update as applied only when exactly one row matched", () => {
    expect(didOrderWriteApply([{ id: ORDER_ID }])).toBe(true);
    expect(didOrderWriteApply([])).toBe(false);
    expect(didOrderWriteApply(null)).toBe(false);
    expect(didOrderWriteApply(undefined)).toBe(false);
  });
});

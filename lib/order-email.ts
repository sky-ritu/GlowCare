/**
 * Guard rails for fixing an order whose customer email is missing, and for
 * requeueing the email events that failed because of it.
 *
 * Both planners are pure so the admin server actions stay thin and the rules
 * (verified address, explicit human confirmation, recorded reason) are tested
 * without a database.
 */

import { isValidEmail, normalizeEmail, validateEmail } from "./email";
import {
  APPROVAL_REASON_MIN_LENGTH,
  hasDispatchApprovalRecord,
  isLiveDispatchEvent,
  readDispatchApproval,
  withDispatchApproval,
  type DispatchApproval,
} from "./mail/origin";

export const EMAIL_REASON_MIN_LENGTH = 5;

/** Shown when an optimistic write lost a race with another admin. */
export const STALE_ORDER_MESSAGE =
  "This order changed since you loaded it. Reload the page and check the current email before saving.";

/**
 * Supabase returns the rows an update matched. Exactly one means the write
 * applied; zero means the row moved under us (stale version or changed status).
 */
export function didOrderWriteApply(rows: { id?: string }[] | null | undefined): boolean {
  return Array.isArray(rows) && rows.length === 1;
}

/**
 * Compare what we asked to requeue with what the conditional update actually
 * matched. The difference is what another admin or the dispatcher changed in
 * between, and it must not be reported as requeued or written to the audit log.
 */
export function reconcileRequeue(
  plannedEventIds: string[],
  updatedEventIds: string[],
): { requeued: string[]; skipped: string[] } {
  const updated = new Set(updatedEventIds);
  return {
    requeued: plannedEventIds.filter((id) => updated.has(id)),
    skipped: plannedEventIds.filter((id) => !updated.has(id)),
  };
}

export type ContactEmailPlan =
  | {
      ok: true;
      email: string;
      action: "order.contact_email.add" | "order.contact_email.update";
      previousEmail: string | null;
    }
  | { ok: false; error: string };

/**
 * Validate an address an admin is adding to an existing order.
 *
 * The address must be syntactically valid, the admin must confirm the customer
 * supplied it (nothing is guessed or derived from other records), and a reason
 * is recorded so the audit trail explains where it came from.
 */
export function planContactEmailUpdate(input: {
  currentEmail: string | null;
  submittedEmail: string;
  reason: string;
  customerConfirmed: boolean;
}): ContactEmailPlan {
  const validation = validateEmail(input.submittedEmail);
  if (!validation.ok) return { ok: false, error: validation.message };

  if (!input.customerConfirmed) {
    return {
      ok: false,
      error: "Confirm that the customer supplied this address. Never guess or invent one.",
    };
  }

  if (input.reason.trim().length < EMAIL_REASON_MIN_LENGTH) {
    return {
      ok: false,
      error: `Record how the customer supplied this address (at least ${EMAIL_REASON_MIN_LENGTH} characters).`,
    };
  }

  const previousEmail = normalizeEmail(input.currentEmail) || null;
  if (previousEmail === validation.email) {
    return { ok: false, error: "That is already the order's email address." };
  }

  return {
    ok: true,
    email: validation.email,
    action: previousEmail ? "order.contact_email.update" : "order.contact_email.add",
    previousEmail,
  };
}

/** Statuses an approval may land on. A claimed or dispatched row is not offered. */
export const APPROVABLE_EVENT_STATUSES = ["pending", "failed"] as const;

export type HistoricalApprovalCandidate = {
  id: string;
  status: string;
  aggregateId: string | null;
  payload: unknown;
  delivered: boolean;
};

export type HistoricalApprovalPlan =
  | { ok: true; approvals: { id: string; payload: Record<string, unknown> }[]; reason: string }
  | { ok: false; error: string };

/**
 * Decide which selected events an admin may approve for dispatch.
 *
 * Approval is per event and only applies to historical rows: an event created
 * for real delivery is already eligible, a delivered or dispatched row is owed
 * nothing, and a row belonging to another order is out of scope. The recorded
 * approval is written into that event's payload, so approving one event can
 * never release its neighbours.
 *
 * An approval is permanent. If any selected event already carries an approval
 * record, the whole request is refused and nothing is written: a second
 * approval must never replace the original approver, timestamp or reason. That
 * includes a record the dispatcher cannot validate — it is not overwritten into
 * an approved state, it is reported so a human can inspect it.
 */
export function planHistoricalApproval(input: {
  orderId: string;
  selectedEventIds: string[];
  candidates: HistoricalApprovalCandidate[];
  reason: string;
  adminConfirmed: boolean;
  approvedBy: string;
  now?: Date;
}): HistoricalApprovalPlan {
  if (!input.adminConfirmed) {
    return {
      ok: false,
      error: "Confirm that you verified these events belong to this order and that the customer expects them.",
    };
  }

  const reason = input.reason.trim();
  if (reason.length < APPROVAL_REASON_MIN_LENGTH) {
    return {
      ok: false,
      error: `Record why this dispatch is approved (at least ${APPROVAL_REASON_MIN_LENGTH} characters).`,
    };
  }

  const approvedBy = input.approvedBy.trim();
  if (!approvedBy) {
    return { ok: false, error: "Your staff session could not be identified. Nothing was approved." };
  }

  const selected = new Set(input.selectedEventIds);
  const approval: DispatchApproval = {
    by: approvedBy,
    at: (input.now ?? new Date()).toISOString(),
    reason,
  };

  const seen = new Set<string>();
  const eligible = input.candidates
    .filter((candidate) => selected.has(candidate.id))
    .filter((candidate) => candidate.aggregateId === input.orderId)
    .filter((candidate) => (APPROVABLE_EVENT_STATUSES as readonly string[]).includes(candidate.status))
    .filter((candidate) => !candidate.delivered)
    .filter((candidate) => !isLiveDispatchEvent(candidate.payload))
    .filter((candidate) => {
      if (seen.has(candidate.id)) return false;
      seen.add(candidate.id);
      return true;
    });

  const alreadyApproved = eligible.filter((candidate) => hasDispatchApprovalRecord(candidate.payload));
  if (alreadyApproved.length > 0) {
    const ids = alreadyApproved.map((candidate) => candidate.id).join(", ");
    const unreadable = alreadyApproved.some((candidate) => readDispatchApproval(candidate.payload) === null);
    return {
      ok: false,
      error: unreadable
        ? `Event ${ids} already carries an approval record that cannot be validated. Approvals are never overwritten, so nothing was approved: inspect that event before dispatching it.`
        : `Event ${ids} is already approved. An approval is permanent and cannot be changed, so nothing was approved.`,
    };
  }

  const approvals = eligible.map((candidate) => ({
    id: candidate.id,
    payload: withDispatchApproval(candidate.payload, approval),
  }));

  if (approvals.length === 0) {
    return {
      ok: false,
      error:
        "None of the selected events can be approved: they are not undelivered historical events for this order.",
    };
  }

  return { ok: true, approvals, reason };
}

export type RetryCandidate = {
  id: string;
  status: string;
  aggregateId: string | null;
};

export type NotificationRetryPlan =
  | { ok: true; eventIds: string[] }
  | { ok: false; error: string };

/**
 * A retry is only allowed when the order now carries a valid address, an admin
 * confirmed the customer wants the mail, a reason is recorded, and the selected
 * events are `failed` rows that belong to this order.
 *
 * Requeueing is all this does: nothing is sent here. Events already marked
 * `dispatched` cannot be selected, and neither can a `failed` event that already
 * has a `sent` delivery record (`deliveredEventIds`) — the caller must refuse
 * rather than trust the status column alone.
 */
export function planNotificationRetry(input: {
  orderId: string;
  orderEmail: string | null;
  selectedEventIds: string[];
  candidates: RetryCandidate[];
  /** Outbox event ids that already have a successful email delivery. */
  deliveredEventIds: string[];
  reason: string;
  customerConfirmed: boolean;
}): NotificationRetryPlan {
  if (!isValidEmail(input.orderEmail)) {
    return {
      ok: false,
      error: "Save the customer's verified email address on the order before retrying notifications.",
    };
  }

  if (!input.customerConfirmed) {
    return {
      ok: false,
      error: "Confirm the customer asked for these order emails before retrying.",
    };
  }

  if (input.reason.trim().length < EMAIL_REASON_MIN_LENGTH) {
    return {
      ok: false,
      error: `Record why the retry is safe (at least ${EMAIL_REASON_MIN_LENGTH} characters).`,
    };
  }

  const selected = new Set(input.selectedEventIds);
  const delivered = new Set(input.deliveredEventIds);
  const eventIds = Array.from(
    new Set(
      input.candidates
        .filter((candidate) => selected.has(candidate.id))
        .filter((candidate) => candidate.aggregateId === input.orderId && candidate.status === "failed")
        .filter((candidate) => !delivered.has(candidate.id))
        .map((candidate) => candidate.id),
    ),
  );

  if (eventIds.length === 0) {
    return {
      ok: false,
      error:
        "None of the selected events can be retried: they are not failed events for this order, or an email was already delivered for them.",
    };
  }

  return { ok: true, eventIds };
}

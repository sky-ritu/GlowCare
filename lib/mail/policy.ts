import { isRecipientAllowed } from "./recipients";

/**
 * Pure delivery decisions, kept out of the dispatcher so they can be tested
 * without a database or a provider.
 */

export type DispatchAction = "send" | "skip" | "fail" | "hold";

export type DispatchPlan = {
  action: DispatchAction;
  reason?:
    | "no_template"
    | "already_sent"
    | "missing_recipient"
    | "dev_recipient_blocked"
    | "historical_unapproved";
};

export function buildIdempotencyKey(eventId: string): string {
  return `glowcare-outbox-${eventId}`;
}

/**
 * - unknown event type        → skip (nothing to send, do not invent content)
 * - delivery already recorded → skip (duplicate processing guard)
 * - historical and unapproved → hold (always, whatever address the order has)
 * - no usable address         → hold (parked for an explicit admin retry) when
 *                               `holdUnresolvedRecipients` is on, else fail
 * - non-production not allowlisted → fail (never email real customers in dev)
 */
export function planDispatch(input: {
  hasTemplate: boolean;
  duplicateAlreadySent: boolean;
  recipientEmail: string | null;
  isProduction: boolean;
  allowlist: string[];
  /**
   * Park events that have no resolvable recipient instead of failing them.
   * The cron route then writes them back as `failed` with this notice, so no
   * later dispatcher run can claim them until an admin requeues them by hand.
   */
  holdUnresolvedRecipients?: boolean;
  /**
   * The event predates real delivery and no admin approved it. This hold is not
   * configurable: a valid order email must never make an old event eligible.
   */
  historicalUnapproved?: boolean;
}): DispatchPlan {
  if (!input.hasTemplate) return { action: "skip", reason: "no_template" };
  if (input.duplicateAlreadySent) return { action: "skip", reason: "already_sent" };
  if (input.historicalUnapproved) {
    return { action: "hold", reason: "historical_unapproved" };
  }
  if (!input.recipientEmail) {
    return {
      action: input.holdUnresolvedRecipients ? "hold" : "fail",
      reason: "missing_recipient",
    };
  }
  if (!isRecipientAllowed(input.recipientEmail, { isProduction: input.isProduction, allowlist: input.allowlist })) {
    return { action: "fail", reason: "dev_recipient_blocked" };
  }
  return { action: "send" };
}

/** Prefix written to `outbox_events.last_error` for a parked event. */
export const HOLD_LAST_ERROR_PREFIX = "[held] ";

/**
 * The notice stored on a parked event. It has to tell an admin, reading the
 * order page months later, that nothing was sent and what unlocks it.
 */
export function describeHoldReason(
  reason: "missing_recipient" | "historical_unapproved" = "missing_recipient",
): string {
  if (reason === "historical_unapproved") {
    return (
      HOLD_LAST_ERROR_PREFIX +
      "This event was queued before real email delivery was enabled, so it was not sent automatically. " +
      "An admin must approve this specific event before it can be dispatched."
    );
  }
  return (
    HOLD_LAST_ERROR_PREFIX +
    "No customer email on the order or account, so this event was not sent. " +
    "Add a customer-supplied address and requeue it explicitly."
  );
}

export function describeDispatchFailure(reason: DispatchPlan["reason"]): string {
  switch (reason) {
    case "missing_recipient":
      return "No customer email on the order or account; nothing was sent.";
    case "dev_recipient_blocked":
      return "Recipient is not in EMAIL_DEV_ALLOWLIST; blocked outside production.";
    case "no_template":
      return "No email template for this event type.";
    case "already_sent":
      return "An email for this outbox event was already delivered.";
    case "historical_unapproved":
      return "Historical event without an admin approval; nothing was sent.";
    default:
      return "Dispatch skipped.";
  }
}

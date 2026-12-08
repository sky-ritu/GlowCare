"use client";

import { useActionState } from "react";
import {
  approveHistoricalEventDispatchAction,
  retryOrderNotificationsAction,
  updateOrderContactEmailAction,
  type AdminState,
} from "@/app/admin/actions";
import { isValidEmail } from "@/lib/email";

export type OrderNotificationEvent = {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  deliveredAt: string | null;
  /** Queued before real delivery was enabled (no live marker). */
  historical: boolean;
  /** ISO timestamp of the recorded admin approval, or null. */
  approvedAt: string | null;
};

const inputStyle = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--line)",
  borderRadius: 10,
  background: "#faf9f5",
} as const;

function Feedback({ state }: { state: AdminState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{state.error}</p>;
  if (state.message) return <p role="status" style={{ color: "#5e7052", fontSize: 12 }}>{state.message}</p>;
  return null;
}

export function OrderContactEmailForm({ orderId, email }: { orderId: string; email: string | null }) {
  const [state, action, pending] = useActionState(
    (prev: AdminState, formData: FormData) => updateOrderContactEmailAction(orderId, prev, formData),
    null,
  );

  return (
    <form action={action} style={{ display: "grid", gap: 6, marginTop: 8 }}>
      <Feedback state={state} />
      <label htmlFor="order-email">Order email</label>
      <input
        id="order-email"
        name="email"
        type="email"
        required
        defaultValue={email ?? ""}
        placeholder="customer@example.com"
        style={inputStyle}
      />
      <small style={{ color: "var(--muted)" }}>
        Only enter an address the customer has given you. Saving it records the change and sends nothing.
      </small>
      <textarea
        name="reason"
        required
        minLength={5}
        placeholder="How the customer supplied it (e.g. confirmed by phone on 7 Dec)"
        style={{ ...inputStyle, minHeight: 56 }}
      />
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
        <input type="checkbox" name="customerConfirmed" required style={{ width: "auto", marginTop: 3 }} />
        The customer supplied this address. It was not guessed or copied from another record.
      </label>
      <button type="submit" className="btn small" disabled={pending}>
        {pending ? "Saving…" : email ? "Update order email" : "Add order email"}
      </button>
    </form>
  );
}

export function OrderNotificationRetryForm({
  orderId,
  email,
  events,
}: {
  orderId: string;
  email: string | null;
  events: OrderNotificationEvent[];
}) {
  const [state, action, pending] = useActionState(
    (prev: AdminState, formData: FormData) => retryOrderNotificationsAction(orderId, prev, formData),
    null,
  );

  // An event that already has a successful email delivery is never offered for
  // retry (and the server action rejects it even if a stale page submits it).
  const failed = events.filter((event) => event.status === "failed" && !event.deliveredAt);
  const alreadyDelivered = events.filter((event) => event.deliveredAt).length;
  // The order email has to be a usable address, not merely non-empty: a malformed
  // address would only fail again after the events left `failed`, and held
  // historical events are documents an admin must not churn on a bad address.
  const hasEmailValue = Boolean(email && email.trim());
  const emailValid = isValidEmail(email);
  const blocked = !emailValid;

  return (
    <form action={action} style={{ display: "grid", gap: 8, marginTop: 8 }}>
      <Feedback state={state} />
      {blocked ? (
        <p style={{ color: "#b45309", fontSize: 13 }}>
          {hasEmailValue
            ? "The order email is not a valid address. Save a valid customer-supplied address above before retrying notifications."
            : "Add the customer's verified email above before retrying notifications."}
        </p>
      ) : null}
      {failed.length === 0 ? (
        <p style={{ color: "var(--muted)", fontSize: 13 }}>No retryable notification events for this order.</p>
      ) : (
        <fieldset style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 8, display: "grid", gap: 6 }}>
          <legend style={{ fontSize: 13 }}>Failed events</legend>
          {failed.map((event) => (
            <label key={event.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
              <input type="checkbox" name="eventId" value={event.id} disabled={blocked} style={{ width: "auto", marginTop: 3 }} />
              <span>
                <strong>{event.eventType}</strong> · attempts {event.attempts}/{event.maxAttempts}
                {event.lastError ? ` · ${event.lastError}` : " · no error recorded"}
                {event.historical ? (event.approvedAt ? " · historical, approved" : " · historical, not approved") : ""}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <textarea
        name="reason"
        required
        minLength={5}
        placeholder="Why this retry is safe (e.g. customer asked for the missing updates)"
        style={{ ...inputStyle, minHeight: 56 }}
      />
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
        <input type="checkbox" name="customerConfirmed" required style={{ width: "auto", marginTop: 3 }} />
        The customer asked for these order emails and the address above is verified.
      </label>
      <button type="submit" className="btn small" disabled={pending || blocked || failed.length === 0}>
        {pending ? "Requeueing…" : "Requeue selected for dispatch"}
      </button>
      <small style={{ color: "var(--muted)" }}>
        This only moves the selected events back to pending. The cron dispatcher sends them on its next run; nothing is sent
        from this form. {alreadyDelivered > 0 ? `${alreadyDelivered} event(s) already have a delivered email and cannot be retried.` : ""}
      </small>
    </form>
  );
}

export function OrderHistoricalApprovalForm({
  orderId,
  events,
}: {
  orderId: string;
  events: OrderNotificationEvent[];
}) {
  const [state, action, pending] = useActionState(
    (prev: AdminState, formData: FormData) => approveHistoricalEventDispatchAction(orderId, prev, formData),
    null,
  );

  // Only events that are still undelivered, undecided and not already approved:
  // this form releases one event at a time and never bulk-releases the queue.
  const pendingApproval = events.filter(
    (event) =>
      event.historical &&
      !event.approvedAt &&
      !event.deliveredAt &&
      (event.status === "pending" || event.status === "failed"),
  );
  const approvedCount = events.filter((event) => event.historical && event.approvedAt).length;

  if (pendingApproval.length === 0 && approvedCount === 0) return null;

  return (
    <form action={action} style={{ display: "grid", gap: 8, marginTop: 12 }}>
      <h4>Historical events ({pendingApproval.length})</h4>
      <p style={{ fontSize: 13, color: "var(--muted)" }}>
        These events were queued before real email delivery was enabled. They are held even when the order has an address,
        and they stay held unless you approve that exact event. Approval is recorded per event and sends nothing.
      </p>
      <Feedback state={state} />
      {pendingApproval.length === 0 ? (
        <p style={{ color: "var(--muted)", fontSize: 13 }}>
          {approvedCount} historical event(s) already approved. Nothing is left to approve.
        </p>
      ) : (
        <fieldset style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 8, display: "grid", gap: 6 }}>
          <legend style={{ fontSize: 13 }}>Awaiting approval</legend>
          {pendingApproval.map((event) => (
            <label key={event.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
              <input type="checkbox" name="eventId" value={event.id} style={{ width: "auto", marginTop: 3 }} />
              <span>
                <strong>{event.eventType}</strong> · {event.status} · attempts {event.attempts}/{event.maxAttempts}
                {event.lastError ? ` · ${event.lastError}` : ""}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <textarea
        name="reason"
        required
        minLength={5}
        placeholder="Why this event may be emailed now (e.g. customer asked for the missing confirmation)"
        style={{ ...inputStyle, minHeight: 56 }}
      />
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
        <input type="checkbox" name="adminConfirmed" required style={{ width: "auto", marginTop: 3 }} />
        I verified these events belong to this order and that the customer expects this mail.
      </label>
      <button type="submit" className="btn small" disabled={pending || pendingApproval.length === 0}>
        {pending ? "Approving…" : "Approve selected historical events"}
      </button>
      <small style={{ color: "var(--muted)" }}>
        A pending event can go out on the next dispatcher run once approved. An event already parked as failed also has to be
        requeued below. {approvedCount > 0 ? `${approvedCount} historical event(s) are already approved.` : ""}
      </small>
    </form>
  );
}

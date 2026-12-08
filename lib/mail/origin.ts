/**
 * Historical-event dispatch gate.
 *
 * The outbox was built while delivery only logged, so its queue contains rows
 * that were never meant to reach a real inbox. Switching on a provider must not
 * turn those rows into customer email, and "the order has an address" is not
 * evidence that the customer expects mail for an old event.
 *
 * Every event this application creates is stamped with `_dispatch_origin: "live"`
 * at insert time. Anything else — no marker, a different value, a payload that is
 * not an object — is treated as historical and is held until an authorised admin
 * approves that exact event. The gate fails closed: an approval this module
 * cannot fully validate leaves the event held.
 */

export const DISPATCH_ORIGIN_KEY = "_dispatch_origin";
export const LIVE_DISPATCH_ORIGIN = "live";
export const DISPATCH_APPROVAL_KEY = "_dispatch_approval";
export const APPROVAL_REASON_MIN_LENGTH = 5;

export type DispatchApproval = {
  /** Staff user id that approved this event. */
  by: string;
  /** ISO timestamp of the approval. */
  at: string;
  reason: string;
};

export type HistoricalGate =
  | { allowed: true; historical: false }
  | { allowed: true; historical: true; approval: DispatchApproval }
  | { allowed: false; historical: true; reason: "historical_unapproved" };

function asRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

/**
 * Stamp a payload at insert time. Only the two code paths that enqueue events
 * call this, so a row written any other way (manually, by an older build, by a
 * test fixture) stays historical.
 */
export function tagLiveEventPayload(payload?: unknown): Record<string, unknown> {
  return { ...asRecord(payload), [DISPATCH_ORIGIN_KEY]: LIVE_DISPATCH_ORIGIN };
}

export function isLiveDispatchEvent(payload: unknown): boolean {
  return asRecord(payload)[DISPATCH_ORIGIN_KEY] === LIVE_DISPATCH_ORIGIN;
}

/**
 * The recorded admin approval, or null when the payload has none that is
 * complete enough to trust. A half-written approval is not an approval.
 */
export function readDispatchApproval(payload: unknown): DispatchApproval | null {
  const raw = asRecord(payload)[DISPATCH_APPROVAL_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const by = typeof value.by === "string" ? value.by.trim() : "";
  const at = typeof value.at === "string" ? value.at.trim() : "";
  const reason = typeof value.reason === "string" ? value.reason.trim() : "";
  if (!by) return null;
  if (reason.length < APPROVAL_REASON_MIN_LENGTH) return null;
  if (!at || Number.isNaN(Date.parse(at))) return null;
  return { by, at, reason };
}

/**
 * Whether the payload carries an approval record at all, valid or not.
 *
 * Approvals are immutable, so this is what the approval planner refuses to
 * rewrite. A record this module cannot validate (half-written, hand-edited, an
 * unexpected type) still counts as recorded: it is left exactly as it is and
 * the event stays held, rather than being silently replaced with a fresh,
 * well-formed approval. `null`/`undefined` mean no record was ever written.
 */
export function hasDispatchApprovalRecord(payload: unknown): boolean {
  const raw = asRecord(payload)[DISPATCH_APPROVAL_KEY];
  return raw !== undefined && raw !== null;
}

/** Copy a payload with an approval recorded; the input object is not mutated. */
export function withDispatchApproval(payload: unknown, approval: DispatchApproval): Record<string, unknown> {
  return { ...asRecord(payload), [DISPATCH_APPROVAL_KEY]: approval };
}

/**
 * Decide whether dispatch may consider this event at all.
 *
 * `historical: false` means the row was created for real delivery. `historical:
 * true` with an approval means an admin released that specific row. Everything
 * else is refused, whatever the order's email or the event's status says.
 */
export function planHistoricalDispatch(payload: unknown): HistoricalGate {
  if (isLiveDispatchEvent(payload)) return { allowed: true, historical: false };
  const approval = readDispatchApproval(payload);
  if (approval) return { allowed: true, historical: true, approval };
  return { allowed: false, historical: true, reason: "historical_unapproved" };
}

/**
 * Atomic write of a historical-event dispatch approval.
 *
 * Approving an event releases customer email, and the approval is permanent, so
 * the decision and the write must be a single database operation. The Phase 12
 * migration's `approve_historical_outbox_events` re-checks every condition
 * inside one UPDATE -- order scope, status, claim, live marker, delivery and
 * "no approval yet" -- and returns only the ids it actually approved. This
 * module never trusts the read it did beforehand: two admins approving the same
 * event at the same moment produce exactly one success, and the loser's request
 * matches no row, so the first approver, timestamp and reason stand.
 *
 * The service-role client is used only here, after the Server Action has checked
 * permission, MFA, confirmation and reason; it never reaches the browser.
 */

export const APPROVE_HISTORICAL_EVENTS_RPC = "approve_historical_outbox_events";

export type ApprovalRpcResult = {
  data: unknown;
  error: { message?: string } | null;
};

/** The small slice of the Supabase client this module needs. */
export type ApprovalRpcClient = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<ApprovalRpcResult>;
};

export type AtomicApprovalWrite =
  | { ok: true; approved: string[]; skipped: string[] }
  | { ok: false; error: string };

/** Rows come back as `{ id }`; a bare uuid array is tolerated too. */
function readApprovedIds(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const ids = data
    .map((row) => {
      if (typeof row === "string") return row;
      if (row && typeof row === "object") {
        const id = (row as { id?: unknown }).id;
        return typeof id === "string" ? id : null;
      }
      return null;
    })
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  return Array.from(new Set(ids));
}

/**
 * Ask the database to approve these events. The returned `approved` list is the
 * database's answer, not the requested set: `skipped` holds the ids that were
 * already approved, claimed, dispatched, delivered, live, or belong to another
 * order by the time the update ran.
 */
export async function writeHistoricalApprovals(
  client: ApprovalRpcClient,
  input: {
    orderId: string;
    eventIds: string[];
    approvedBy: string;
    reason: string;
    now?: Date;
  },
): Promise<AtomicApprovalWrite> {
  const eventIds = Array.from(new Set(input.eventIds));
  if (eventIds.length === 0) {
    return { ok: false, error: "Select at least one historical event to approve." };
  }

  let result: ApprovalRpcResult;
  try {
    result = await client.rpc(APPROVE_HISTORICAL_EVENTS_RPC, {
      p_order_id: input.orderId,
      p_event_ids: eventIds,
      p_approved_by: input.approvedBy,
      p_reason: input.reason,
      p_approved_at: (input.now ?? new Date()).toISOString(),
    });
  } catch {
    return { ok: false, error: "Could not record the approval. Nothing was approved." };
  }

  if (result?.error) {
    return { ok: false, error: "Could not record the approval. Nothing was approved." };
  }

  const approved = readApprovedIds(result?.data);
  const approvedSet = new Set(approved);
  return {
    ok: true,
    approved,
    skipped: eventIds.filter((id) => !approvedSet.has(id)),
  };
}

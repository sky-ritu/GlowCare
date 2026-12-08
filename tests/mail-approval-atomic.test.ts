import { describe, it, expect } from "vitest";

import {
  APPROVE_HISTORICAL_EVENTS_RPC,
  writeHistoricalApprovals,
  type ApprovalRpcClient,
  type ApprovalRpcResult,
} from "@/lib/mail/approval";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORDER_ID = "99999999-9999-4999-8999-999999999999";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_EVENT_ID = "33333333-3333-4333-8333-333333333333";

type FakeRow = {
  id: string;
  orderId: string;
  status: string;
  lockedAt: string | null;
  delivered: boolean;
  live: boolean;
  payload: Record<string, unknown>;
};

type FakeArgs = {
  p_order_id: string;
  p_event_ids: string[];
  p_approved_by: string;
  p_reason: string;
  p_approved_at: string;
};

const row = (id: string, overrides: Partial<FakeRow> = {}): FakeRow => ({
  id,
  orderId: ORDER_ID,
  status: "pending",
  lockedAt: null,
  delivered: false,
  live: false,
  payload: { order_number: "GC-100001" },
  ...overrides,
});

/**
 * A stand-in for `approve_historical_outbox_events` with the same contract: a
 * single check-and-set per row that only succeeds while the row still has no
 * recorded approval. The check and the write are not separable here either,
 * which is what makes the two callers race the way the database makes them.
 */
function makeFakeDb(rows: FakeRow[], options: { barrier?: boolean } = {}) {
  const store = new Map(rows.map((item) => [item.id, { ...item, payload: { ...item.payload } }]));
  const calls: { fn: string; args: FakeArgs }[] = [];

  let arrivals = 0;
  let release: (() => void) | undefined;
  const gate = options.barrier
    ? new Promise<void>((resolve) => {
        release = resolve;
      })
    : null;

  const client: ApprovalRpcClient = {
    async rpc(fn: string, args: Record<string, unknown>): Promise<ApprovalRpcResult> {
      calls.push({ fn, args: args as FakeArgs });
      if (gate) {
        arrivals += 1;
        if (arrivals === 2) release?.();
        await gate;
      }

      const approved: { id: string }[] = [];
      for (const id of args.p_event_ids as string[]) {
        const target = store.get(id);
        if (!target) continue;
        if (target.orderId !== args.p_order_id) continue;
        if (target.status !== "pending" && target.status !== "failed") continue;
        if (target.lockedAt) continue;
        if (target.delivered) continue;
        if (target.live) continue;
        const existing = target.payload._dispatch_approval;
        if (existing !== undefined && existing !== null) continue;

        target.payload._dispatch_approval = {
          by: args.p_approved_by,
          at: args.p_approved_at,
          reason: args.p_reason,
        };
        approved.push({ id });
      }
      return { data: approved, error: null };
    },
  };

  return { client, store, calls };
}

const base = {
  orderId: ORDER_ID,
  eventIds: [EVENT_ID],
  approvedBy: "staff-1",
  reason: "Customer asked for the missing confirmation.",
  now: new Date("2026-12-07T09:00:00.000Z"),
};

describe("atomic historical approval write", () => {
  it("lets exactly one of two simultaneous approvals succeed", async () => {
    const db = makeFakeDb([row(EVENT_ID)], { barrier: true });

    const [first, second] = await Promise.all([
      writeHistoricalApprovals(db.client, { ...base, approvedBy: "staff-1" }),
      writeHistoricalApprovals(db.client, { ...base, approvedBy: "staff-2" }),
    ]);

    expect(db.calls).toHaveLength(2);
    const winners = [first, second].filter((result) => result.ok && result.approved.length === 1);
    const losers = [first, second].filter((result) => result.ok && result.approved.length === 0);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);

    const winner = winners[0];
    if (!winner.ok) return;
    expect(winner.approved).toEqual([EVENT_ID]);

    const loser = losers[0];
    if (!loser.ok) return;
    expect(loser.skipped).toEqual([EVENT_ID]);

    // The losing request changed nothing: one record, written by the winner.
    const record = db.store.get(EVENT_ID)?.payload._dispatch_approval as Record<string, unknown>;
    expect(["staff-1", "staff-2"]).toContain(record.by);
    const approvers = db.calls.map((call) => call.args.p_approved_by);
    expect(approvers.filter((approver) => approver === record.by)).toHaveLength(1);
    expect(record.at).toBe("2026-12-07T09:00:00.000Z");
    expect(record.reason).toBe(base.reason);
  });

  it("cannot replace an existing approver, timestamp or reason on a later attempt", async () => {
    const db = makeFakeDb([row(EVENT_ID)]);

    const first = await writeHistoricalApprovals(db.client, {
      ...base,
      approvedBy: "staff-1",
      now: new Date("2026-12-07T09:00:00.000Z"),
    });
    expect(first.ok && first.approved).toEqual([EVENT_ID]);

    const second = await writeHistoricalApprovals(db.client, {
      ...base,
      approvedBy: "staff-2",
      reason: "A second, later approval attempt.",
      now: new Date("2026-12-31T23:00:00.000Z"),
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.approved).toEqual([]);
    expect(second.skipped).toEqual([EVENT_ID]);

    expect(db.store.get(EVENT_ID)?.payload._dispatch_approval).toEqual({
      by: "staff-1",
      at: "2026-12-07T09:00:00.000Z",
      reason: base.reason,
    });
  });

  it("reports ids the database refused as skipped, not as approved", async () => {
    const db = makeFakeDb([
      row(EVENT_ID),
      row(OTHER_EVENT_ID, { status: "dispatched" }),
    ]);

    const result = await writeHistoricalApprovals(db.client, {
      ...base,
      eventIds: [EVENT_ID, OTHER_EVENT_ID],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.approved).toEqual([EVENT_ID]);
    expect(result.skipped).toEqual([OTHER_EVENT_ID]);
  });

  it("never treats a claimed, delivered, live or foreign-order row as approved", async () => {
    const ids = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "cccccccc-cccc-4ccc-8ccc-cccccccccccc", "dddddddd-dddd-4ddd-8ddd-dddddddddddd"];
    const db = makeFakeDb([
      row(ids[0], { lockedAt: "2026-12-07T08:59:00.000Z" }),
      row(ids[1], { delivered: true }),
      row(ids[2], { live: true }),
      row(ids[3], { orderId: OTHER_ORDER_ID }),
    ]);

    const result = await writeHistoricalApprovals(db.client, { ...base, eventIds: ids });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.approved).toEqual([]);
    expect(result.skipped).toEqual(ids);
    for (const id of ids) {
      expect(db.store.get(id)?.payload._dispatch_approval).toBeUndefined();
    }
  });

  it("sends the order scope, validated reason and staff id to the RPC", async () => {
    const db = makeFakeDb([row(EVENT_ID)]);
    await writeHistoricalApprovals(db.client, base);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].fn).toBe(APPROVE_HISTORICAL_EVENTS_RPC);
    expect(db.calls[0].args).toEqual({
      p_order_id: ORDER_ID,
      p_event_ids: [EVENT_ID],
      p_approved_by: "staff-1",
      p_reason: base.reason,
      p_approved_at: "2026-12-07T09:00:00.000Z",
    });
    // The browser-supplied payload is never forwarded: the database builds the
    // approval record itself from these arguments.
    expect(Object.keys(db.calls[0].args)).not.toContain("payload");
  });

  it("dedupes repeated ids and reports each requested id once", async () => {
    const db = makeFakeDb([row(EVENT_ID)]);
    const result = await writeHistoricalApprovals(db.client, {
      ...base,
      eventIds: [EVENT_ID, EVENT_ID, EVENT_ID],
    });
    expect(db.calls[0].args.p_event_ids).toEqual([EVENT_ID]);
    expect(result.ok && result.approved).toEqual([EVENT_ID]);
    expect(result.ok && result.skipped).toEqual([]);
  });

  it("fails closed when the RPC returns an error", async () => {
    const client: ApprovalRpcClient = {
      rpc: async () => ({ data: null, error: { message: "permission denied for function" } }),
    };
    const result = await writeHistoricalApprovals(client, base);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/nothing was approved/i);
  });

  it("fails closed when the RPC throws", async () => {
    const client: ApprovalRpcClient = {
      rpc: () => {
        throw new Error("network");
      },
    };
    const result = await writeHistoricalApprovals(client, base);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/nothing was approved/i);
  });

  it("treats an absent result as nothing approved", async () => {
    const client: ApprovalRpcClient = { rpc: async () => ({ data: null, error: null }) };
    const result = await writeHistoricalApprovals(client, base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.approved).toEqual([]);
    expect(result.skipped).toEqual([EVENT_ID]);
  });

  it("accepts both `{ id }` rows and a bare uuid list", async () => {
    const asObjects: ApprovalRpcClient = {
      rpc: async () => ({ data: [{ id: EVENT_ID }, { id: EVENT_ID }], error: null }),
    };
    const asStrings: ApprovalRpcClient = { rpc: async () => ({ data: [EVENT_ID], error: null }) };

    const a = await writeHistoricalApprovals(asObjects, base);
    const b = await writeHistoricalApprovals(asStrings, base);
    expect(a.ok && a.approved).toEqual([EVENT_ID]);
    expect(b.ok && b.approved).toEqual([EVENT_ID]);
  });

  it("refuses an empty selection without calling the database", async () => {
    const db = makeFakeDb([row(EVENT_ID)]);
    const result = await writeHistoricalApprovals(db.client, { ...base, eventIds: [] });
    expect(result.ok).toBe(false);
    expect(db.calls).toHaveLength(0);
  });
});

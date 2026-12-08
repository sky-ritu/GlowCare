import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

/**
 * The approval race is fixed in SQL, so these tests read the migration itself.
 * They cannot execute PostgreSQL, but they pin the properties that make the
 * statement atomic and that keep it from becoming a read-then-write again: one
 * UPDATE, the "no approval yet" predicate inside it, an id-only return, and
 * service-role-only execution with no RLS change.
 */

const MIGRATION = "20261207120000_phase12_atomic_historical_approval.sql";
const sqlPath = path.join(process.cwd(), "supabase", "migrations", MIGRATION);

const sql = existsSync(sqlPath) ? readFileSync(sqlPath, "utf8") : "";

/** The one statement that both checks and writes. */
const updateStart = sql.indexOf("return query");
const updateEnd = sql.indexOf("returning e.id");
const updateStatement = sql.slice(updateStart, updateEnd + "returning e.id".length);

describe("phase 12 atomic approval migration", () => {
  it("exists and defines the RPC the action calls", () => {
    expect(sql, `${MIGRATION} must exist`).not.toBe("");
    expect(sql).toContain("create or replace function public.approve_historical_outbox_events(");
    expect(sql).toContain("returns table (id uuid)");
    expect(sql).toContain("language plpgsql");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public");
  });

  it("checks and writes in a single UPDATE", () => {
    expect(sql.match(/update public\.outbox_events/gi)).toHaveLength(1);
    expect(updateStart).toBeGreaterThan(-1);
    expect(updateEnd).toBeGreaterThan(updateStart);
    expect(updateStatement).toContain("update public.outbox_events e");
    expect(updateStatement).toContain("returning e.id");
    // No separate `select ... into` of the row it later writes.
    expect(updateStatement).not.toMatch(/\bselect\b[\s\S]*\binto\b/);
  });

  it("approves only while no approval is recorded, treating JSON null as absent", () => {
    expect(updateStatement).toContain(
      "coalesce(coalesce(e.payload, '{}'::jsonb) -> '_dispatch_approval', 'null'::jsonb) = 'null'::jsonb",
    );
    // The predicate sits in the same WHERE as the write, before RETURNING.
    expect(updateStatement.indexOf("'_dispatch_approval'")).toBeLessThan(
      updateStatement.indexOf("returning e.id"),
    );
  });

  it("scopes to the order, pending/failed status, an unclaimed row and a historical event", () => {
    expect(updateStatement).toContain("e.aggregate_type = 'order'");
    expect(updateStatement).toContain("e.aggregate_id = p_order_id");
    expect(updateStatement).toContain("e.id = any (p_event_ids)");
    expect(updateStatement).toContain("e.status in ('pending', 'failed')");
    expect(updateStatement).toContain("e.locked_at is null");
    expect(updateStatement).toContain(
      "(coalesce(e.payload, '{}'::jsonb) ->> '_dispatch_origin') is distinct from 'live'",
    );
  });

  it("refuses an event that already has a successful email delivery", () => {
    expect(updateStatement).toContain("not exists (");
    expect(updateStatement).toContain("from public.notifications n");
    expect(updateStatement).toContain("n.channel = 'email'");
    expect(updateStatement).toContain("n.status = 'sent'");
    expect(updateStatement).toContain("n.payload ->> 'outbox_event_id' = e.id::text");
  });

  it("builds the approval record in the database and changes nothing else", () => {
    expect(updateStatement).toContain("set payload = jsonb_set(");
    expect(updateStatement).toContain("'by', v_approver");
    expect(updateStatement).toContain("'at', to_char(");
    expect(updateStatement).toContain("'reason', v_reason");
    // Approval is not a status change, a retry or a re-claim.
    expect(updateStatement).not.toMatch(/set[\s\S]{0,80}\bstatus\s*=/i);
    expect(updateStatement).not.toMatch(/attempts\s*=/i);
    expect(updateStatement).not.toMatch(/locked_at\s*=/i);
    expect(updateStatement).not.toMatch(/dispatched_at/i);
  });

  it("rejects an unidentified approver or a too-short reason", () => {
    expect(sql).toMatch(/if v_approver = '' then/);
    expect(sql).toMatch(/if char_length\(v_reason\) < 5 then/);
    expect(sql).toMatch(/if p_order_id is null then/);
  });

  it("is executable by the service role only and never by anon/authenticated", () => {
    expect(sql).toContain(
      "revoke all on function public.approve_historical_outbox_events(uuid, uuid[], text, text, timestamptz)",
    );
    expect(sql).toMatch(/from public, anon, authenticated;/);
    expect(sql).toMatch(
      /grant execute on function public\.approve_historical_outbox_events\(uuid, uuid\[\], text, text, timestamptz\)\s+to service_role;/,
    );
    expect(sql).not.toMatch(/grant execute[^;]*to[^;]*\b(anon|authenticated)\b/i);
    expect(sql).not.toMatch(/to public\b/i);
  });

  it("does not weaken RLS or change any policy", () => {
    expect(sql).not.toMatch(/\bcreate policy\b/i);
    expect(sql).not.toMatch(/\balter policy\b/i);
    expect(sql).not.toMatch(/\bdrop policy\b/i);
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/\bgrant\s+(all|select|update|insert|delete)\b[^;]*\bto\b/i);
  });

  it("is the only file that writes an approval record for the current schema", () => {
    const earlier = path.join(process.cwd(), "supabase", "migrations", "20261206140000_phase11_security_reliability.sql");
    const earlierSql = readFileSync(earlier, "utf8");
    expect(earlierSql).not.toContain("_dispatch_approval");
  });
});

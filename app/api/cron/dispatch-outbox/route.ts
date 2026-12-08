import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getMailConfig } from "@/lib/mail/config";
import { getMailProvider } from "@/lib/mail/provider";
import {
  createSupabaseDeliverySource,
  deliverOutboxEvent,
  type OutboxEventRow,
} from "@/lib/mail/dispatch";
import { planRetry } from "@/lib/outbox";

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Cron secret not configured." }, { status: 503 });
  if (request.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  // Refuse before claiming anything when email cannot be delivered: a claim
  // would otherwise burn attempts and mark the queue failed permanently.
  const config = getMailConfig();
  if (config.misconfigured) {
    return NextResponse.json({ error: config.misconfigured }, { status: 503 });
  }
  if (config.isProduction && config.provider === "log") {
    return NextResponse.json(
      { error: "EMAIL_PROVIDER is \"log\"; refusing to mark customer emails as delivered in production." },
      { status: 503 },
    );
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured." }, { status: 503 });

  const { data: claimed, error: claimErr } = await admin.rpc("claim_outbox_events", {
    p_batch_size: 50,
    p_lock_seconds: 300,
  });

  if (claimErr) {
    return NextResponse.json({ error: claimErr.message }, { status: 500 });
  }

  const events = (claimed ?? []) as OutboxEventRow[];
  const provider = getMailProvider(config);
  const source = createSupabaseDeliverySource(admin);

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let retried = 0;
  let held = 0;

  for (const event of events) {
    let outcome;
    try {
      outcome = await deliverOutboxEvent({
        event,
        source,
        provider,
        config,
        holdUnresolvedRecipients: config.holdMissingRecipients,
      });
    } catch (error) {
      // Template or data problem: leave it retryable so a code fix can deliver it.
      outcome = {
        action: "failed" as const,
        error: error instanceof Error ? error.message : "Unexpected dispatch error.",
        retryable: true,
      };
    }

    const claimedRow = event as OutboxEventRow & { locked_by?: string | null; available_at?: string };

    if (outcome.action === "held") {
      // Park the event as `failed` so no later run claims it and no attempt is
      // burnt: the claim incremented `attempts`, so it is restored here. Only the
      // admin "requeue" action can move it back to `pending`, after a verified
      // customer-supplied address is saved on the order.
      await admin
        .from("outbox_events")
        .update({
          status: "failed",
          attempts: Math.max(0, Number(event.attempts ?? 1) - 1),
          available_at: claimedRow.available_at ?? new Date().toISOString(),
          locked_at: null,
          locked_by: null,
          last_error: (outcome.error ?? "Held: unresolved recipient.").slice(0, 500),
        })
        .eq("id", event.id)
        .eq("status", "processing")
        .eq("locked_by", claimedRow.locked_by ?? null);
      held += 1;
      continue;
    }

    if (outcome.action === "sent" || outcome.action === "skipped") {
      await admin
        .from("outbox_events")
        .update({
          status: "dispatched",
          dispatched_at: new Date().toISOString(),
          locked_at: null,
          locked_by: null,
          last_error: null,
        })
        .eq("id", event.id)
        .eq("status", "processing")
        .eq("locked_by", claimedRow.locked_by ?? null);
      if (outcome.action === "sent") {
        sent += 1;
      } else {
        skipped += 1;
        // Unknown event types are intentionally not emailed; keep a trace in logs.
        console.info("[outbox] not emailed", JSON.stringify({ id: event.id, type: event.event_type, reason: outcome.reason }));
      }
      continue;
    }

    const attempts = Number(event.attempts ?? 1);
    const maxAttempts = Number(event.max_attempts ?? 5);
    const retry = planRetry(attempts, maxAttempts, outcome.retryable);

    await admin
      .from("outbox_events")
      .update({
        status: retry.status,
        available_at: retry.delaySeconds > 0
          ? new Date(Date.now() + retry.delaySeconds * 1000).toISOString()
          : claimedRow.available_at ?? new Date().toISOString(),
        locked_at: null,
        locked_by: null,
        last_error: (outcome.error ?? "send failed").slice(0, 500),
      })
      .eq("id", event.id)
      .eq("status", "processing")
      .eq("locked_by", claimedRow.locked_by ?? null);

    if (retry.status === "pending") retried += 1;
    else failed += 1;
  }

  return NextResponse.json({ claimed: events.length, sent, skipped, failed, retried, held });
}

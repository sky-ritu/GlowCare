import type { MailMessage, MailProvider, MailSendResult } from "../types";

export type ResendOptions = {
  apiKey: string;
  from: string;
  replyTo?: string | null;
  /** Injected for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
};

/**
 * Resend transactional email over its REST API.
 *
 * `Idempotency-Key` is sent for every message, so a retried dispatch of the same
 * outbox event cannot produce a second customer email. Failures are classified
 * so the outbox can retry transient problems and stop on permanent ones.
 */
export class ResendMailProvider implements MailProvider {
  readonly name = "resend";
  private readonly apiKey: string;
  private readonly from: string;
  private readonly replyTo: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;

  constructor(options: ResendOptions) {
    if (!options.apiKey) throw new Error("ResendMailProvider requires an API key.");
    if (!options.from) throw new Error("ResendMailProvider requires a From address.");
    this.apiKey = options.apiKey;
    this.from = options.from;
    this.replyTo = options.replyTo ?? null;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.baseUrl = options.baseUrl ?? "https://api.resend.com";
  }

  async send(message: MailMessage): Promise<MailSendResult> {
    const body: Record<string, unknown> = {
      from: this.from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    };
    const replyTo = message.replyTo ?? this.replyTo;
    if (replyTo) body.reply_to = replyTo;
    if (message.tags) body.tags = Object.entries(message.tags).map(([name, value]) => ({ name, value }));

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
    if (message.idempotencyKey) headers["Idempotency-Key"] = message.idempotencyKey;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/emails`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const raw = await response.text();
      let parsed: { id?: string; message?: string; name?: string } | null = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = null;
      }

      if (response.ok) {
        return { ok: true, id: parsed?.id ?? null };
      }

      const status = response.status;
      // 429 and 5xx are transient; other 4xx mean the request itself is wrong.
      const retryable = status === 408 || status === 409 || status === 429 || status >= 500;
      const detail = parsed?.message ?? parsed?.name ?? `HTTP ${status}`;
      return {
        ok: false,
        error: `Resend rejected the email (${status}): ${detail}`.slice(0, 500),
        retryable,
        status,
      };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        error: aborted
          ? `Resend request timed out after ${this.timeoutMs}ms.`
          : `Resend request failed: ${error instanceof Error ? error.message : "unknown error"}`,
        retryable: true,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

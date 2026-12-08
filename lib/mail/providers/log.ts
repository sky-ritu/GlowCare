import { maskEmail } from "../recipients";
import type { MailMessage, MailProvider, MailSendResult } from "../types";

/**
 * Development provider. It records what would have been sent, with a masked
 * recipient, and never touches the network. This is the default whenever
 * `EMAIL_PROVIDER` is unset.
 */
export class LogMailProvider implements MailProvider {
  readonly name = "log";

  async send(message: MailMessage): Promise<MailSendResult> {
    console.log(
      "[mail:log]",
      JSON.stringify({
        to: maskEmail(message.to),
        subject: message.subject,
        idempotencyKey: message.idempotencyKey ?? null,
        bytes: message.html.length + message.text.length,
      }),
    );
    return { ok: true, id: `log-${Date.now()}` };
  }
}

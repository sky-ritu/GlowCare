import { getMailConfig, type MailConfig } from "./config";
import { LogMailProvider } from "./providers/log";
import { ResendMailProvider } from "./providers/resend";
import type { MailSendResult, MailProvider } from "./types";

export type { MailProvider, MailMessage, MailSendResult } from "./types";

/**
 * Provider that fails closed when the configuration is incomplete, rather than
 * falling back to the log provider and hiding a broken production setup.
 */
class MisconfiguredMailProvider implements MailProvider {
  readonly name = "unconfigured";
  constructor(private readonly reason: string) {}

  async send(): Promise<MailSendResult> {
    return { ok: false, error: this.reason, retryable: false };
  }
}

export function getMailProvider(config: MailConfig = getMailConfig()): MailProvider {
  if (config.misconfigured) {
    return new MisconfiguredMailProvider(config.misconfigured);
  }
  if (config.provider === "resend" && config.apiKey && config.from) {
    return new ResendMailProvider({
      apiKey: config.apiKey,
      from: config.from,
      replyTo: config.replyTo,
    });
  }
  return new LogMailProvider();
}

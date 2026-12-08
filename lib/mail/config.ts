/**
 * Mail configuration, read from the environment at call time.
 *
 * `EMAIL_PROVIDER` defaults to `log`, so a checkout on a machine without email
 * credentials never attempts an external send. Resend additionally requires
 * `RESEND_API_KEY` and an explicit `EMAIL_FROM`; without both, dispatch fails
 * closed with a configuration error instead of silently dropping mail.
 */

export type MailProviderName = "resend" | "log";

export type MailConfig = {
  provider: MailProviderName;
  apiKey: string | null;
  from: string | null;
  replyTo: string | null;
  supportEmail: string;
  siteUrl: string;
  devAllowlist: string[];
  isProduction: boolean;
  /**
   * Park (do not fail, do not send) events whose recipient cannot be resolved.
   * On by default: enabling the dispatcher must never turn a missing address
   * into a consumed queue entry.
   */
  holdMissingRecipients: boolean;
  /** Non-null when provider settings are insufficient; dispatch then fails closed. */
  misconfigured: string | null;
};

function readEnv(name: string): string | null {
  const value = process.env[name];
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function splitList(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getMailConfig(): MailConfig {
  const requested = (readEnv("EMAIL_PROVIDER") ?? "log").toLowerCase();
  const provider: MailProviderName = requested === "resend" ? "resend" : "log";
  const apiKey = readEnv("RESEND_API_KEY");
  const from = readEnv("EMAIL_FROM");
  const replyTo = readEnv("EMAIL_REPLY_TO");
  const siteUrl = readEnv("NEXT_PUBLIC_SITE_URL") ?? "http://127.0.0.1:3000";
  const supportEmail = readEnv("EMAIL_SUPPORT") ?? "support@glowcare.test";
  const devAllowlist = splitList(readEnv("EMAIL_DEV_ALLOWLIST"));
  const isProduction = process.env.NODE_ENV === "production";
  // Default on; only an explicit "false" restores the old terminal-failure path.
  const holdMissingRecipients = (readEnv("EMAIL_HOLD_MISSING_RECIPIENT") ?? "true").toLowerCase() !== "false";

  let misconfigured: string | null = null;
  if (requested !== "log" && requested !== "resend") {
    misconfigured = `Unknown EMAIL_PROVIDER "${requested}". Use "resend" or "log".`;
  } else if (provider === "resend") {
    if (!apiKey) misconfigured = "EMAIL_PROVIDER=resend but RESEND_API_KEY is not set.";
    else if (!from) misconfigured = "EMAIL_PROVIDER=resend but EMAIL_FROM is not set.";
  }

  return {
    provider,
    apiKey,
    from,
    replyTo,
    supportEmail,
    siteUrl,
    devAllowlist,
    isProduction,
    holdMissingRecipients,
    misconfigured,
  };
}

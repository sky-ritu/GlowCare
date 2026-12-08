/**
 * Recipient resolution. The customer address always comes from the order row
 * (or the linked account), never from a constant or from client input at
 * delivery time.
 */

export type RecipientSources = {
  /** `orders.email` — the address captured with the order. */
  orderEmail?: string | null;
  /** Auth account email, used only when the order has none. */
  accountEmail?: string | null;
  customerName?: string | null;
};

export type ResolvedRecipient = {
  email: string;
  /** Normalised for comparisons and idempotency, not for display. */
  normalisedEmail: string;
  name: string | null;
};

import { EMAIL_MAX_LENGTH, EMAIL_PATTERN, normalizeEmail } from "../email";

export function normaliseEmail(raw: string): string {
  return normalizeEmail(raw);
}

export function isValidEmail(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  const value = raw.trim();
  if (value.length < 5 || value.length > EMAIL_MAX_LENGTH) return false;
  if (/\s/.test(value)) return false;
  return EMAIL_PATTERN.test(value);
}

/**
 * Prefer the address stored on the order; fall back to the account address.
 * Returns null when neither is usable, so the caller can record a clear
 * `missing_recipient` failure instead of sending somewhere arbitrary.
 */
export function resolveRecipient(sources: RecipientSources): ResolvedRecipient | null {
  const candidates = [sources.orderEmail, sources.accountEmail];
  for (const candidate of candidates) {
    if (!isValidEmail(candidate)) continue;
    const email = candidate.trim();
    return {
      email,
      normalisedEmail: normaliseEmail(email),
      name: sources.customerName?.trim() || null,
    };
  }
  return null;
}

/** `ada@example.com` → `a**@example.com`; safe for logs and DB payloads. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at);
  if (local.length <= 2) return `${local[0]}*${domain}`;
  return `${local[0]}${"*".repeat(Math.min(3, local.length - 2))}${local[local.length - 1]}${domain}`;
}

/**
 * Non-production safety net: a real provider may only deliver to addresses the
 * operator explicitly allowed. `@example.com` entries allow a whole domain.
 */
export function isRecipientAllowed(email: string, options: { isProduction: boolean; allowlist: string[] }): boolean {
  if (options.isProduction) return true;
  const target = normaliseEmail(email);
  return options.allowlist.some((entry) => {
    const allowed = entry.trim().toLowerCase();
    if (!allowed) return false;
    if (allowed.startsWith("@")) return target.endsWith(allowed);
    return target === allowed;
  });
}

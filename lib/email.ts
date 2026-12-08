/**
 * One email rule set for every layer that accepts an address: the checkout
 * form (browser), `placeOrder` (server) and the admin order-email correction.
 *
 * Nothing here imports `server-only`, so the client and the server validate
 * with the exact same function instead of two copies of a regex.
 */

export const EMAIL_MAX_LENGTH = 254;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const EMAIL_REQUIRED_MESSAGE = "Add an email address so we can send your order updates.";
export const EMAIL_INVALID_MESSAGE = "Enter a valid email address.";

export type EmailValidation = { ok: true; email: string } | { ok: false; message: string };

/** Trim and lower-case. Stored addresses are compared in this form. */
export function normalizeEmail(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase();
}

export function validateEmail(raw: string | null | undefined): EmailValidation {
  const email = normalizeEmail(raw);
  if (!email) return { ok: false, message: EMAIL_REQUIRED_MESSAGE };
  if (email.length > EMAIL_MAX_LENGTH || /\s/.test(email) || !EMAIL_PATTERN.test(email)) {
    return { ok: false, message: EMAIL_INVALID_MESSAGE };
  }
  return { ok: true, email };
}

export function isValidEmail(raw: string | null | undefined): boolean {
  return validateEmail(raw).ok;
}

export type CheckoutEmailSource = "customer" | "account";

export type CheckoutEmailResolution =
  | { ok: true; email: string; source: CheckoutEmailSource }
  | { ok: false; message: string };

/**
 * Decide which address an order will use.
 *
 * - A non-empty customer entry is validated and wins (it is never silently
 *   replaced by the account address, even when it is malformed).
 * - Blank falls back to the signed-in account email.
 * - Blank with no usable account email is an error: the field is required.
 */
export function resolveCheckoutEmail(input: {
  email?: string | null;
  accountEmail?: string | null;
}): CheckoutEmailResolution {
  const typed = normalizeEmail(input.email);
  if (typed) {
    const validation = validateEmail(typed);
    return validation.ok
      ? { ok: true, email: validation.email, source: "customer" }
      : { ok: false, message: validation.message };
  }

  const account = validateEmail(input.accountEmail);
  if (account.ok) return { ok: true, email: account.email, source: "account" };

  return { ok: false, message: EMAIL_REQUIRED_MESSAGE };
}

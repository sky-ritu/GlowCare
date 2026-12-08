import { formatBDT } from "@/lib/format";
import type { EmailLineItem } from "./types";

/**
 * HTML building blocks for the transactional emails.
 *
 * Table-based layout with inline styles for email-client support, a single
 * `@media (max-width: 600px)` block for small screens, and a hidden preheader.
 * Every dynamic value goes through `escapeHtml`.
 */

export const BRAND = {
  name: "GlowCare",
  ink: "#2a2a24",
  muted: "#6e746b",
  line: "#e6e3da",
  cream: "#faf9f5",
  page: "#f4f2ec",
  sage: "#6f7f5f",
  sageSoft: "#eef1e8",
  rose: "#b0625a",
  roseSoft: "#fbeeec",
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttr(value: unknown): string {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Locale-independent date so emails and tests read the same everywhere. */
export function formatEmailDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function formatEmailMoney(minor: number): string {
  return formatBDT(Number.isFinite(minor) ? minor : 0);
}

export function renderShell(input: {
  title: string;
  preheader: string;
  badge?: string | null;
  badgeTone?: "positive" | "neutral" | "negative";
  heading: string;
  intro: string;
  sections: string[];
  cta?: { label: string; href: string } | null;
  footerNote?: string | null;
  supportEmail: string;
  siteUrl: string;
}): string {
  const tone =
    input.badgeTone === "negative"
      ? { bg: BRAND.roseSoft, fg: BRAND.rose }
      : input.badgeTone === "positive"
        ? { bg: BRAND.sageSoft, fg: BRAND.sage }
        : { bg: "#f2f1ec", fg: BRAND.muted };

  const badge = input.badge
    ? `<tr><td style="padding:0 0 12px 0;">
         <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:${tone.bg};color:${tone.fg};font:600 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;">${escapeHtml(
           input.badge,
         )}</span>
       </td></tr>`
    : "";

  const cta = input.cta
    ? `<tr><td style="padding:8px 0 4px 0;">
         <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
           <td align="center" bgcolor="${BRAND.sage}" style="border-radius:10px;">
             <a href="${escapeAttr(input.cta.href)}" style="display:inline-block;padding:13px 26px;color:#ffffff;font:600 15px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;text-decoration:none;border-radius:10px;">${escapeHtml(
               input.cta.label,
             )}</a>
           </td>
         </tr></table>
       </td></tr>`
    : "";

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light only" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(input.title)}</title>
<style>
  @media (max-width: 600px) {
    .gc-wrap { padding: 0 !important; }
    .gc-card { padding: 24px 20px !important; border-radius: 0 !important; }
    .gc-heading { font-size: 22px !important; line-height: 1.25 !important; }
    .gc-item-name { font-size: 14px !important; }
    .gc-hide { display: none !important; }
    .gc-stack { display: block !important; width: 100% !important; text-align: left !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${BRAND.page};-webkit-text-size-adjust:100%;">
<div style="display:none!important;visibility:hidden;mso-hide:all;font-size:1px;color:${BRAND.page};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(
    input.preheader,
  )}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.page};">
  <tr>
    <td align="center" style="padding:28px 12px;">
      <table role="presentation" class="gc-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
        <tr>
          <td style="padding:0 4px 14px 4px;">
            <a href="${escapeAttr(input.siteUrl)}" style="text-decoration:none;">
              <span style="font:600 18px/1.2 Georgia,'Times New Roman',serif;color:${BRAND.ink};letter-spacing:.02em;">GlowCare</span>
              <span style="font:400 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};">&nbsp;&nbsp;Skincare, considered.</span>
            </a>
          </td>
        </tr>
        <tr>
          <td class="gc-card" style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:16px;padding:32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              ${badge}
              <tr><td class="gc-heading" style="font:600 26px/1.25 Georgia,'Times New Roman',serif;color:${BRAND.ink};padding:0 0 10px 0;">${escapeHtml(
                input.heading,
              )}</td></tr>
              <tr><td style="font:400 15px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};padding:0 0 20px 0;">${escapeHtml(
                input.intro,
              )}</td></tr>
              ${input.sections.join("\n")}
              ${cta}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 8px 0 8px;font:400 12px/1.7 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};">
            ${
              input.footerNote
                ? `<p style="margin:0 0 8px 0;color:${BRAND.muted};">${escapeHtml(input.footerNote)}</p>`
                : ""
            }
            <p style="margin:0 0 8px 0;">Questions? Reply to this email or write to <a href="mailto:${escapeAttr(
              input.supportEmail,
            )}" style="color:${BRAND.sage};text-decoration:underline;">${escapeHtml(input.supportEmail)}</a>.</p>
            <p style="margin:0 0 8px 0;">You are receiving this because you placed an order or opened a return with GlowCare.</p>
            <p style="margin:0;color:#9a9d94;">GlowCare &middot; Dhaka, Bangladesh &middot; <a href="${escapeAttr(
              input.siteUrl,
            )}" style="color:#9a9d94;text-decoration:underline;">glowcare</a></p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

function cell(content: string, style: string): string {
  return `<td style="${style}">${content}</td>`;
}

export function renderCard(title: string, rows: { label: string; value: string }[]): string {
  const rowsHtml = rows
    .map(
      (row, index) => `<tr>
        ${cell(
          escapeHtml(row.label),
          `font:400 13px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};padding:8px 0;${
            index === 0 ? "" : `border-top:1px solid ${BRAND.line};`
          }`,
        )}
        ${cell(
          escapeHtml(row.value),
          `font:600 13px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};padding:8px 0;text-align:right;${
            index === 0 ? "" : `border-top:1px solid ${BRAND.line};`
          }`,
        )}
      </tr>`,
    )
    .join("");

  return `<tr><td style="padding:0 0 22px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.cream};border:1px solid ${BRAND.line};border-radius:12px;">
      <tr><td style="padding:14px 16px 6px 16px;font:600 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};letter-spacing:.05em;text-transform:uppercase;">${escapeHtml(
        title,
      )}</td></tr>
      <tr><td style="padding:0 16px 12px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rowsHtml}</table>
      </td></tr>
    </table>
  </td></tr>`;
}

export function renderItems(items: EmailLineItem[]): string {
  if (items.length === 0) return "";
  const rows = items
    .map((item) => {
      const meta = [item.variantTitle, item.sku].filter(Boolean).join(" · ");
      return `<tr>
        ${cell(
          `<span class="gc-item-name" style="font:600 14px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};">${escapeHtml(
            item.name,
          )}</span>${
            meta
              ? `<br /><span style="font:400 12px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};">${escapeHtml(
                  meta,
                )}</span>`
              : ""
          }`,
          `padding:10px 0;border-top:1px solid ${BRAND.line};`,
        )}
        ${cell(
          `&times;${escapeHtml(item.qty)}`,
          `padding:10px 8px;border-top:1px solid ${BRAND.line};font:400 13px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};text-align:center;white-space:nowrap;`,
        )}
        ${cell(
          escapeHtml(formatEmailMoney(item.lineTotalMinor)),
          `padding:10px 0;border-top:1px solid ${BRAND.line};font:600 13px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};text-align:right;white-space:nowrap;`,
        )}
      </tr>`;
    })
    .join("");

  return `<tr><td style="padding:0 0 20px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        ${cell(
          `<span style="font:600 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};letter-spacing:.05em;text-transform:uppercase;">Your items</span>`,
          `padding:0 0 6px 0;`,
        )}
        ${cell(
          `<span style="font:600 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};letter-spacing:.05em;text-transform:uppercase;">Qty</span>`,
          `padding:0 8px 6px 8px;text-align:center;`,
        )}
        ${cell(
          `<span style="font:600 12px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.muted};letter-spacing:.05em;text-transform:uppercase;">Total</span>`,
          `padding:0 0 6px 0;text-align:right;`,
        )}
      </tr>
      ${rows}
    </table>
  </td></tr>`;
}

export function renderTotals(input: {
  subtotalMinor: number;
  shippingMinor: number;
  discountMinor?: number;
  vatMinor?: number;
  totalMinor: number;
}): string {
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Subtotal", value: formatEmailMoney(input.subtotalMinor) },
    { label: "Shipping", value: formatEmailMoney(input.shippingMinor) },
  ];
  if (input.discountMinor && input.discountMinor > 0) {
    rows.push({ label: "Discount", value: `-${formatEmailMoney(input.discountMinor)}` });
  }
  if (input.vatMinor && input.vatMinor > 0) {
    rows.push({ label: "VAT", value: formatEmailMoney(input.vatMinor) });
  }
  rows.push({ label: "Total", value: formatEmailMoney(input.totalMinor), strong: true });

  const rowsHtml = rows
    .map(
      (row) => `<tr>
        ${cell(
          escapeHtml(row.label),
          `font:${row.strong ? 600 : 400} ${row.strong ? 15 : 13}px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${
            row.strong ? BRAND.ink : BRAND.muted
          };padding:6px 0;`,
        )}
        ${cell(
          escapeHtml(row.value),
          `font:${row.strong ? 600 : 400} ${row.strong ? 15 : 13}px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${
            row.strong ? BRAND.ink : BRAND.muted
          };padding:6px 0;text-align:right;white-space:nowrap;`,
        )}
      </tr>`,
    )
    .join("");

  return `<tr><td style="padding:0 0 22px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr><td style="border-top:1px solid ${BRAND.line};padding-top:10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rowsHtml}</table>
      </td></tr>
    </table>
  </td></tr>`;
}

export function renderCallout(input: {
  title: string;
  body: string;
  tone?: "neutral" | "negative" | "positive";
}): string {
  const tone =
    input.tone === "negative"
      ? { bg: BRAND.roseSoft, border: "#f0d7d2", fg: BRAND.rose }
      : input.tone === "positive"
        ? { bg: BRAND.sageSoft, border: "#dfe6d5", fg: BRAND.sage }
        : { bg: BRAND.cream, border: BRAND.line, fg: BRAND.ink };

  return `<tr><td style="padding:0 0 20px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${tone.bg};border:1px solid ${tone.border};border-radius:12px;">
      <tr><td style="padding:14px 16px;">
        <p style="margin:0 0 4px 0;font:600 13px/1.4 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${tone.fg};">${escapeHtml(
          input.title,
        )}</p>
        <p style="margin:0;font:400 13px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BRAND.ink};">${escapeHtml(
          input.body,
        )}</p>
      </td></tr>
    </table>
  </td></tr>`;
}

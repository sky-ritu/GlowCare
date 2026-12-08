/**
 * BDT formatting. Money is stored in minor units (poisha) everywhere;
 * components never do arithmetic on formatted strings.
 */

const bdt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatBDT(minor: number): string {
  const major = minor / 100;
  return `৳${bdt.format(Number.isInteger(major) ? major : Number(major.toFixed(2)))}`;
}

export function formatTaka(taka: number): string {
  return `৳${bdt.format(taka)}`;
}

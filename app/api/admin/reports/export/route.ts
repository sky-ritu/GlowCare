/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";

export const dynamic = "force-dynamic";

function csvEscape(value: unknown) {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes("\"") || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  const ctx = await getAdminContext("reports.read");
  if (!ctx) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;

  const { reportDateBounds } = await import("@/lib/admin");
  const { start, endExclusive } = reportDateBounds(from, to);

  let q = ctx.admin.from("orders").select("order_number, status, payment_status, total_minor, placed_at, created_at").order("placed_at", { ascending: true });
  if (start) q = q.gte("placed_at", start.toISOString());
  if (endExclusive) q = q.lt("placed_at", endExclusive.toISOString());
  const { data: orders } = await q;

  const rows = (orders ?? []).map((o: any) => [
    o.order_number,
    o.status,
    o.payment_status,
    o.total_minor,
    o.placed_at ?? o.created_at,
  ]);

  const header = ["order_number", "status", "payment_status", "total_minor", "placed_at"];
  const csv = [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="glowcare-sales-report.csv"',
    },
  });
}
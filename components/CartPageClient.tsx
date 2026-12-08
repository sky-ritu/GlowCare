"use client";

import Link from "next/link";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";

export default function CartPageClient() {
  const { lines, count, subtotalMinor, setQty, remove, hydrated } = useCart();

  if (!hydrated) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <p>Loading your bag…</p>
        </div>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <span className="eyebrow">Your bag</span>
          <h1>Your bag is empty.</h1>
          <p>Add a few thoughtful essentials to begin.</p>
          <Link href="/shop" className="btn" style={{ marginTop: 16 }}>
            Continue shopping
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap" style={{ maxWidth: 760 }}>
      <div className="routine-form">
        <span className="eyebrow">Your bag</span>
        <h1>{count} item{count === 1 ? "" : "s"} in your bag.</h1>
        <div style={{ display: "grid", gap: 16, marginTop: 20 }}>
          {lines.map((line) => (
            <div
              key={line.product.id}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: 12,
                borderBottom: "1px solid var(--line)",
                paddingBottom: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{line.product.name}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {line.product.size} · {formatBDT(line.product.priceMinor)} each
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                  <input
                    type="number"
                    min={1}
                    max={line.product.stock}
                    value={line.qty}
                    onChange={(e) => setQty(line.product.id, Number(e.target.value))}
                    style={{ width: 64, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
                  />
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => remove(line.product.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <div style={{ fontWeight: 600, alignSelf: "start" }}>
                {formatBDT(line.lineMinor)}
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 20, display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
          <span>Subtotal</span>
          <span>{formatBDT(subtotalMinor)}</span>
        </div>
        <Link href="/checkout" className="btn" style={{ marginTop: 20, width: "100%" }}>
          Proceed to checkout
        </Link>
      </div>
    </div>
  );
}

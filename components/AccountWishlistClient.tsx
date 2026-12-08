"use client";

import { useState } from "react";
import { useCart } from "@/lib/cart";
import { toggleWishlistAction } from "@/app/account/actions";
import type { Product } from "@/lib/products";
import { formatBDT } from "@/lib/format";

export default function AccountWishlistClient({ products }: { products: Product[] }) {
  const { add } = useCart();
  const [items, setItems] = useState(products);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(id: string) {
    setBusy(id);
    const res = await toggleWishlistAction(id);
    setBusy(null);
    if (res.ok) {
      setItems((cur) => cur.filter((p) => p.id !== id));
    } else {
      alert(res.error ?? "Could not remove");
    }
  }

  if (items.length === 0) {
    return <p style={{ color: "var(--muted)", marginTop: 12 }}>Your wishlist is empty.</p>;
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12, marginTop: 12 }}>
      {items.map((p) => (
        <div key={p.id} style={{ border: "1px solid var(--line)", borderRadius: 16, padding: 12 }}>
          <div style={{ fontWeight: 600 }}>{p.name}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{p.category} · {p.size}</div>
          <div style={{ marginTop: 6, fontWeight: 600 }}>{formatBDT(p.priceMinor)}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" className="btn small" onClick={() => { add(p.id, 1); }}>Add to bag</button>
            <button type="button" className="btn ghost small" disabled={busy === p.id} onClick={() => remove(p.id)}>Remove</button>
          </div>
        </div>
      ))}
    </div>
  );
}

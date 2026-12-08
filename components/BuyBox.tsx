"use client";

import { useState } from "react";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";
import type { Product } from "@/lib/products";

export default function BuyBox({ product }: { product: Product }) {
  const { add, isWished, toggleWishlist } = useCart();
  const [qty, setQty] = useState(1);
  const wished = isWished(product.id);

  return (
    <div className="buy-row">
      <label htmlFor="qty" className="sr-only" style={{ position: "absolute", left: -9999 }}>
        Quantity
      </label>
      <input
        className="quantity"
        id="qty"
        type="number"
        min={1}
        max={product.stock}
        value={qty}
        onChange={(event) => {
          const next = Number(event.target.value);
          setQty(Number.isFinite(next) ? Math.min(Math.max(1, next), product.stock) : 1);
        }}
      />
      <button type="button" className="btn" onClick={() => add(product.id, qty)}>
        Add to bag — {formatBDT(product.priceMinor * qty)}
      </button>
      <button
        type="button"
        className="btn ghost"
        onClick={() => toggleWishlist(product.id)}
        aria-pressed={wished}
        aria-label={wished ? "Remove from wishlist" : "Save to wishlist"}
      >
        {wished ? "♥" : "♡"}
      </button>
      <span style={{ fontSize: 11, color: product.stock < 10 ? "#9a5b3d" : "var(--muted)" }}>
        {product.stock < 10 ? `Only ${product.stock} left` : "In stock"}
      </span>
    </div>
  );
}

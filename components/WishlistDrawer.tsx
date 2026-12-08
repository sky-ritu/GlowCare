"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";

type Props = { open: boolean; onClose: () => void };

export default function WishlistDrawer({ open, onClose }: Props) {
  const { wishlistProducts, toggleWishlist, add, hydrated } = useCart();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`drawer-backdrop ${open ? "open" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside
        className={`drawer ${open ? "open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wishlist-title"
        aria-hidden={!open}
      >
        <div className="drawer-head">
          <div>
            <span className="eyebrow">Saved for later</span>
            <h2 id="wishlist-title">Your wishlist</h2>
          </div>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close wishlist">
            ×
          </button>
        </div>
        <div className="drawer-body">
          {hydrated && wishlistProducts.length === 0 ? (
            <div style={{ padding: "34px 0" }}>
              <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 18px" }}>
                Tap the heart on any product to keep it here.
              </p>
              <Link className="btn" href="/shop" onClick={onClose}>
                Browse the collection
              </Link>
            </div>
          ) : (
            wishlistProducts.map((product) => (
              <div className="cart-line" key={product.id}>
                <div className={`cart-thumb ${product.tone}`} aria-hidden="true">
                  <div
                    className={`product-bottle ${
                      product.tone === "pink"
                        ? "bottle-tone-rose"
                        : product.tone === "green"
                          ? "bottle-tone-green"
                          : ""
                    }`}
                  />
                </div>
                <div className="cart-line-main">
                  <h3>
                    <Link href={`/product/${product.slug}`} onClick={onClose}>
                      {product.name}
                    </Link>
                  </h3>
                  <div className="cart-meta">{formatBDT(product.priceMinor)}</div>
                  <div className="cart-line-actions">
                    <button type="button" className="btn small" onClick={() => add(product.id)}>
                      Add to bag
                    </button>
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => toggleWishlist(product.id)}
                      aria-label={`Remove ${product.name} from wishlist`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}

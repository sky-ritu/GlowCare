"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";

type Props = { open: boolean; onClose: () => void };

export default function CartDrawer({ open, onClose }: Props) {
  const { lines, subtotalMinor, count, setQty, remove, hydrated } = useCart();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("no-scroll");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("no-scroll");
    };
  }, [open, onClose]);

  return (
    <>
      <div className={`drawer-backdrop ${open ? "open" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside
        className={`drawer ${open ? "open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        aria-hidden={!open}
      >
        <div className="drawer-head">
          <div>
            <span className="eyebrow">Your bag</span>
            <h2 id="cart-title">{hydrated ? `${count} item${count === 1 ? "" : "s"}` : "Your bag"}</h2>
          </div>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close bag">
            ×
          </button>
        </div>

        <div className="drawer-body">
          {hydrated && lines.length === 0 ? (
            <div style={{ padding: "34px 0" }}>
              <h3 style={{ font: "22px Georgia, serif", margin: "0 0 8px" }}>Your bag is taking a breather.</h3>
              <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 18px" }}>
                Your next favourite is waiting to be discovered.
              </p>
              <Link className="btn" href="/shop" onClick={onClose}>
                Explore skincare
              </Link>
            </div>
          ) : (
            lines.map((line) => (
              <div className="cart-line" key={line.product.id}>
                <div className={`cart-thumb ${line.product.tone}`} aria-hidden="true">
                  <div
                    className={`product-bottle ${
                      line.product.tone === "pink"
                        ? "bottle-tone-rose"
                        : line.product.tone === "green"
                          ? "bottle-tone-green"
                          : ""
                    }`}
                  />
                </div>
                <div className="cart-line-main">
                  <h3>{line.product.name}</h3>
                  <div className="cart-meta">
                    {line.product.size} · {formatBDT(line.product.priceMinor)}
                  </div>
                  <div className="cart-line-actions">
                    <div className="qty-control">
                      <button
                        type="button"
                        onClick={() => setQty(line.product.id, line.qty - 1)}
                        aria-label={`Decrease quantity of ${line.product.name}`}
                      >
                        −
                      </button>
                      <span aria-live="polite">{line.qty}</span>
                      <button
                        type="button"
                        onClick={() => setQty(line.product.id, line.qty + 1)}
                        disabled={line.qty >= line.product.stock}
                        aria-label={`Increase quantity of ${line.product.name}`}
                      >
                        +
                      </button>
                    </div>
                    <strong style={{ fontSize: 13 }}>{formatBDT(line.lineMinor)}</strong>
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => remove(line.product.id)}
                      aria-label={`Remove ${line.product.name} from bag`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {lines.length > 0 ? (
          <div className="drawer-foot">
            <div className="cart-total">
              <span>Subtotal</span>
              <span>{formatBDT(subtotalMinor)}</span>
            </div>
            <a href="/checkout" className="btn" style={{ width: "100%", textAlign: "center" }}>
              Checkout
            </a>
            <p className="cart-note">Delivery and payment are added at checkout.</p>
          </div>
        ) : null}
      </aside>
    </>
  );
}

"use client";

import Link from "next/link";
import { useCart } from "@/lib/cart";
import type { Product } from "@/lib/products";

type Props = {
  product: Product;
  big?: boolean;
  href?: string;
  showHeart?: boolean;
  showBadge?: boolean;
};

export default function ProductVisual({
  product,
  big = false,
  href,
  showHeart = !big,
  showBadge = !big,
}: Props) {
  const { isWished, toggleWishlist } = useCart();
  const wished = isWished(product.id);
  const bottleTone =
    product.tone === "pink" ? "bottle-tone-rose" : product.tone === "green" ? "bottle-tone-green" : "";

  return (
    <div className={`product-visual ${product.tone}${big ? " big" : ""}`}>
      <div className="product-orb" aria-hidden="true" />
      <div className={`product-bottle ${bottleTone}`} aria-hidden="true" />
      {showBadge ? <span className="badge">{product.tag}</span> : null}
      {showHeart ? (
        <button
          type="button"
          className={`heart ${wished ? "active" : ""}`}
          aria-pressed={wished}
          aria-label={wished ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          onClick={() => toggleWishlist(product.id)}
        >
          {wished ? "♥" : "♡"}
        </button>
      ) : null}
      {href ? <Link className="visual-hit" href={href} aria-label={`View ${product.name}`} /> : null}
    </div>
  );
}

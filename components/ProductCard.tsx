"use client";

import Link from "next/link";
import ProductVisual from "@/components/ProductVisual";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";
import type { Product } from "@/lib/products";

export default function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const href = `/product/${product.slug}`;

  return (
    <article className="product-card">
      <ProductVisual product={product} href={href} />
      <div className="product-info">
        <div className="product-brand">
          {product.brand} · {product.category}
        </div>
        <h3>
          <Link href={href}>{product.name}</Link>
        </h3>
        <div className="product-meta">
          <span className="rating">
            ★ {product.rating.toFixed(1)} <span style={{ color: "#8a8f86" }}>({product.reviews})</span>
          </span>
          <span>{product.size}</span>
        </div>
        <span className="skin-tag">{product.skin.slice(0, 2).join(" · ")}</span>
        <div className="product-buy">
          <span className="price">{formatBDT(product.priceMinor)}</span>
          <button type="button" onClick={() => add(product.id)} aria-label={`Add ${product.name} to bag`}>
            Add to bag +
          </button>
        </div>
      </div>
    </article>
  );
}

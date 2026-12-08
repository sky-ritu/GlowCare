"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import ProductCard from "@/components/ProductCard";
import { CATEGORIES, SKIN_TYPES, filterProducts, type SortKey, type Product } from "@/lib/products";
import { formatBDT } from "@/lib/format";

const PRICE_BANDS = [
  { label: "All prices", value: 0 },
  { label: `Under ${formatBDT(300000)}`, value: 3000 },
  { label: `Under ${formatBDT(500000)}`, value: 5000 },
];

const SORTS: { label: string; value: SortKey }[] = [
  { label: "Sort: Featured", value: "featured" },
  { label: "Price: Low to high", value: "price-low" },
  { label: "Price: High to low", value: "price-high" },
  { label: "Top rated", value: "rating" },
];

export default function ShopView({ products = [] }: { products?: Product[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [sheetOpen, setSheetOpen] = useState(false);

  const selectedCategories = params.getAll("category");
  const selectedSkin = params.getAll("skin");
  const concern = params.get("concern") ?? undefined;
  const q = params.get("q") ?? "";
  const maxTaka = Number(params.get("max") ?? 0);
  const sort = (params.get("sort") ?? "featured") as SortKey;

  const list = useMemo(
    () =>
      filterProducts(products, {
        categories: selectedCategories,
        skin: selectedSkin,
        concern,
        maxMinor: maxTaka > 0 ? maxTaka * 100 : undefined,
        q,
        sort,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params.toString()],
  );

  function update(mutate: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    mutate(next);
    const qs = next.toString();
    router.push(qs ? `/shop?${qs}` : "/shop", { scroll: false });
  }

  function toggleMulti(key: string, value: string) {
    update((next) => {
      const current = next.getAll(key);
      next.delete(key);
      const updated = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
      updated.forEach((v) => next.append(key, v));
    });
  }

  function setPrice(value: number) {
    update((next) => {
      next.delete("max");
      if (value > 0) next.set("max", String(value));
    });
  }

  const hasFilters =
    selectedCategories.length > 0 || selectedSkin.length > 0 || Boolean(concern) || maxTaka > 0 || Boolean(q);

  const filterBody = (
    <>
      <div className="filter-group">
        <strong>Category</strong>
        {CATEGORIES.filter((category) => products.some((p) => p.category === category.key)).map((category) => (
          <label key={category.key}>
            <input
              type="checkbox"
              checked={selectedCategories.includes(category.key)}
              onChange={() => toggleMulti("category", category.key)}
            />{" "}
            {category.label}
          </label>
        ))}
      </div>

      <div className="filter-group">
        <strong>Skin type</strong>
        {SKIN_TYPES.map((skin) => (
          <label key={skin}>
            <input
              type="checkbox"
              checked={selectedSkin.includes(skin)}
              onChange={() => toggleMulti("skin", skin)}
            />{" "}
            {skin}
          </label>
        ))}
      </div>

      <div className="filter-group">
        <strong>Price</strong>
        {PRICE_BANDS.map((band) => (
          <label key={band.value}>
            <input
              type="radio"
              name="price"
              checked={maxTaka === band.value}
              onChange={() => setPrice(band.value)}
            />{" "}
            {band.label}
          </label>
        ))}
      </div>

      {hasFilters ? (
        <button type="button" className="btn ghost small" onClick={() => router.push("/shop")} style={{ width: "100%" }}>
          Clear all filters
        </button>
      ) : null}
    </>
  );

  return (
    <>
      <div className="listing-head">
        <span className="eyebrow">The GlowCare collection</span>
        <h1>Skincare, thoughtfully chosen.</h1>
        <p>Explore everyday essentials made to fit your routine.</p>
      </div>

      <div className="listing-layout">
        <aside className={`filters ${sheetOpen ? "mobile-open" : ""}`} aria-label="Product filters">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>Refine your edit</h3>
            <button
              type="button"
              className="iconbtn sheet-only"
              onClick={() => setSheetOpen(false)}
              aria-label="Close filters"
            >
              ×
            </button>
          </div>
          {filterBody}
          <button
            type="button"
            className="btn small sheet-only"
            onClick={() => setSheetOpen(false)}
            style={{ width: "100%" }}
          >
            Show {list.length} product{list.length === 1 ? "" : "s"}
          </button>
        </aside>

        <div>
          <div className="listing-tools">
            <span id="productCount">
              {list.length} thoughtful {list.length === 1 ? "essential" : "essentials"}
            </span>
            <button type="button" className="btn ghost small mobile-filter-btn" onClick={() => setSheetOpen(true)}>
              Refine
            </button>
            <select
              id="sortSelect"
              value={sort}
              onChange={(event) =>
                update((next) => {
                  next.set("sort", event.target.value);
                })
              }
              aria-label="Sort products"
            >
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {q ? (
            <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>
              Results for <strong>“{q}”</strong>{" "}
              <button
                type="button"
                className="linkish"
                onClick={() =>
                  update((next) => {
                    next.delete("q");
                  })
                }
              >
                clear
              </button>
            </p>
          ) : null}

          {products.length === 0 ? (
            <div className="empty-state">
              <p>We couldn’t load the collection right now. Please try again in a moment.</p>
              <Link className="btn ghost small" href="/shop">
                Retry
              </Link>
            </div>
          ) : list.length > 0 ? (
            <div className="products-grid">
              {list.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No exact matches. Try adjusting your filters.</p>
              <Link className="btn ghost small" href="/shop">
                Clear filters
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className={`filter-backdrop ${sheetOpen ? "open" : ""}`} onClick={() => setSheetOpen(false)} aria-hidden="true" />
    </>
  );
}

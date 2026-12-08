import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BuyBox from "@/components/BuyBox";
import ProductCard from "@/components/ProductCard";
import ProductVisual from "@/components/ProductVisual";
import { formatBDT } from "@/lib/format";
import { fetchProductBySlug, fetchPublishedProducts } from "@/lib/catalog";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await fetchProductBySlug(slug);
  if (!product) return { title: "Product not found — GlowCare" };
  return {
    title: `${product.name} — GlowCare`,
    description: product.description,
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await fetchProductBySlug(slug);
  if (!product) notFound();

  const all = await fetchPublishedProducts().catch(() => []);
  const sameCategory = all.filter((item) => item.category === product.category && item.id !== product.id);
  const related = [...sameCategory, ...all.filter((item) => item.category !== product.category)].slice(0, 4);

  return (
    <section className="view active" id="detailView">
      <div className="product-detail">
        <div className="detail-visual">
          <ProductVisual product={product} big href={undefined} />
        </div>
        <div className="detail-copy">
          <span className="eyebrow">
            {product.brand} · {product.category}
          </span>
          <h1>{product.name}</h1>
          <div className="rating">
            ★ {product.rating.toFixed(1)}{" "}
            <span style={{ color: "#8a8f86" }}> · {product.reviews} reviews</span>
          </div>
          <div className="detail-price">
            {formatBDT(product.priceMinor)}{" "}
            <span style={{ fontSize: 12, color: "#868a80", fontWeight: 400 }}>· {product.size}</span>
          </div>
          <p>{product.description}</p>

          <h3 style={{ font: "20px Georgia, serif", marginTop: 25 }}>A thoughtful blend</h3>
          <div className="ingredient-list">
            {product.ingredients.map((ingredient) => (
              <span key={ingredient}>{ingredient}</span>
            ))}
          </div>

          <p>
            <b>Good to know:</b> Suited to {product.skin.join(", ").toLowerCase()} skin. A cosmetic formula for
            everyday care.
          </p>
          <p>
            <b>How to use:</b> Apply as directed on clean skin. Introduce new products one at a time and follow with
            sunscreen during the day.
          </p>

          <BuyBox product={product} />

          <div className="notice">
            For external use only. Check the ingredient list if you have known sensitivities. Individual
            experiences vary. Cosmetic guidance, not medical advice.
          </div>
        </div>
      </div>

      <div className="detail-section">
        <span className="eyebrow">Made for real-life routines</span>
        <h2>Details, without the guesswork.</h2>
        <p style={{ maxWidth: 700, color: "#6f756b", lineHeight: 1.8, fontSize: 13 }}>
          {product.description} Key ingredients: {product.ingredients.join(", ")}. We share ingredient information
          for product education and cosmetic shopping guidance, not medical treatment. Concern areas for this
          formula: {product.concerns.join(", ").toLowerCase()}.
        </p>

        <h2 style={{ marginTop: 45 }}>You may also love</h2>
        <div className="products-grid">
          {related.map((item) => (
            <ProductCard key={item.id} product={item} />
          ))}
        </div>

        <p className="notice" style={{ marginTop: 26 }}>
          <Link href="/shop">← Back to the collection</Link>
        </p>
      </div>
    </section>
  );
}

import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import { CATEGORIES, CONCERN_PILLS, SKIN_TYPES } from "@/lib/products";
import { fetchPublishedProducts } from "@/lib/catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const SKIN_BLURBS: Record<string, string> = {
  Oily: "Lightweight layers for a fresh feel.",
  Dry: "Comforting moisture, without the fuss.",
  Combination: "A balanced routine, made flexible.",
  Sensitive: "Gentle-feeling daily essentials.",
  Normal: "Thoughtful care for everyday glow.",
};

export default async function HomePage() {
  const products = await fetchPublishedProducts().catch(() => []);
  const supabase = await createSupabaseServerClient();
  const { data: banners } = supabase
    ? await supabase
        .from("banners")
        .select("id, title, link_url, image_path, placement")
        .eq("is_active", true)
        .eq("placement", "home")
        .order("sort_order")
        .limit(5)
    : { data: [] as { id: string; title: string; link_url: string | null }[] };
  const publishedBanners = banners ?? [];
  return (
    <section className="view active" id="homeView">
      <div className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Skincare, made personal</span>
          <h1>
            Your Skin
            <br />
            Deserves Better.
          </h1>
          <p>
            Discover skincare that understands your skin. Find the right products and build a routine that works
            for you.
          </p>
          <div className="hero-ctas">
            <Link className="btn" href="/shop">
              Shop now&nbsp; →
            </Link>
            <Link className="btn ghost" href="/routine">
              Discover your routine
            </Link>
          </div>
        </div>
        <div className="hero-art">
          <div className="sun" aria-hidden="true" />
          <div className="hero-petal" aria-hidden="true" />
          <div className="hero-bottle" aria-hidden="true">
            <div className="bottle-label" />
          </div>
          <div className="hero-note">A little more care, every day.</div>
        </div>
      </div>

      <div className="section" id="categories">
        <div className="section-head">
          <div>
            <span className="eyebrow">Your ritual, your way</span>
            <h2>Find your daily essentials</h2>
          </div>
          <p>Considered formulas for every step of a balanced skincare routine.</p>
        </div>
        <div className="category-grid" id="categoryGrid">
          {CATEGORIES.map((category) => {
            const count = products.filter((p) => p.category === category.key).length;
            const content = (
              <>
                <span>GlowCare essentials</span>
                <strong>{category.name}</strong>
                <em>{count > 0 ? category.blurb : "Coming soon"}</em>
                <div className="cat-shape" aria-hidden="true" />
                <div className="cat-bottle" aria-hidden="true" />
              </>
            );

            return count > 0 ? (
              <Link
                key={category.key}
                className="category"
                href={`/shop?category=${encodeURIComponent(category.key)}`}
              >
                {content}
              </Link>
            ) : (
              <div key={category.key} className="category category-empty" aria-disabled="true">
                {content}
              </div>
            );
          })}
        </div>
      </div>

      <div className="section" style={{ background: "#f0f1ea" }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">Start with your skin</span>
            <h2>Shop by skin type</h2>
          </div>
          <p>Meet your skin where it is today, with gentle everyday essentials.</p>
        </div>
        <div className="type-grid" id="typeGrid">
          {SKIN_TYPES.map((skin) => (
            <Link key={skin} className="type-card" href={`/shop?skin=${encodeURIComponent(skin)}`}>
              <div className="dot" aria-hidden="true">
                ✿
              </div>
              <strong>{skin} Skin</strong>
              <p>{SKIN_BLURBS[skin]}</p>
            </Link>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">A little help, a lot of care</span>
            <h2>Shop by skin concern</h2>
          </div>
        </div>
        <div className="concern-pills" id="concerns">
          {CONCERN_PILLS.map((pill) => (
            <Link
              key={pill.label}
              className="pill"
              href={`/shop?concern=${encodeURIComponent(pill.concern)}`}
            >
              {pill.label} ↗
            </Link>
          ))}
        </div>
      </div>

      <div className="section" style={{ paddingTop: 35 }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">The GlowCare edit</span>
            <h2>Customer-loved essentials</h2>
          </div>
          <Link className="btn ghost small" href="/shop">
            Explore all products →
          </Link>
        </div>
        <div className="products-grid" id="featuredProducts">
          {products.slice(0, 4).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>

      {publishedBanners.length > 0 ? (
        <div className="section" id="banners">
          <div className="section-head">
            <div>
              <span className="eyebrow">From the studio</span>
              <h2>Featured updates</h2>
            </div>
          </div>
          <div className="concern-pills" id="homeBanners">
            {publishedBanners.map((b: { id: string; title: string; link_url: string | null }) => (
              <Link key={b.id} className="pill" href={b.link_url || "/shop"}>
                {b.title} ↗
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <div className="section" id="about">
        <div className="split-banner">
          <div className="split-copy">
            <span className="eyebrow">Your ritual, simplified</span>
            <h2>Skincare that feels like you.</h2>
            <p>
              Answer a few thoughtful questions and we&apos;ll suggest a simple AM and PM routine using products from
              our curated catalogue.
            </p>
            <Link className="btn" href="/routine">
              Find my routine&nbsp; →
            </Link>
          </div>
          <div className="routine-art" aria-hidden="true">
            <div className="steps-dots">
              <span>01</span>
              <span>02</span>
              <span>03</span>
            </div>
          </div>
        </div>
      </div>

      <div className="section" style={{ background: "#f0f1ea" }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">A note on care</span>
            <h2>Good skin days start gently.</h2>
          </div>
          <p>
            We believe in considered ingredients, clear information, and routines that leave room to breathe. Our
            recommendations are cosmetic shopping guidance, not medical advice.
          </p>
        </div>
        <Link className="btn ghost" href="/routine">
          Build my routine
        </Link>
      </div>
    </section>
  );
}

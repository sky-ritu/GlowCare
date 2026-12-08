import Link from "next/link";

export default function Footer() {
  return (
    <footer className="footer">
      <div>
        <div className="brand">
          <div className="brandmark" aria-hidden="true">
            ✿
          </div>
          <div className="brandname">GlowCare</div>
        </div>
        <p>Thoughtful skincare for the skin you&apos;re in. A gentler ritual, one day at a time.</p>
      </div>
      <div className="footer-links">
        <div>
          <strong>Discover</strong>
          <Link href="/shop">Shop all</Link>
          <Link href="/routine">Routine finder</Link>
          <Link href="/shop?sort=rating">Top rated</Link>
        </div>
        <div>
          <strong>My GlowCare</strong>
          <Link href="/shop">Orders</Link>
          <Link href="/shop">Account</Link>
          <Link href="/routine">Skin preferences</Link>
        </div>
      </div>
    </footer>
  );
}

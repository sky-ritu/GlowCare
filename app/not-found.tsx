import Link from "next/link";

export default function NotFound() {
  return (
    <section className="view active">
      <div className="section" style={{ textAlign: "center", paddingTop: 90, paddingBottom: 110 }}>
        <span className="eyebrow">404</span>
        <h1 style={{ font: "42px Georgia, serif", margin: "10px 0 12px" }}>This page took a self-care day.</h1>
        <p style={{ color: "var(--muted)", fontSize: 13, marginBottom: 22 }}>
          The page you were looking for isn&apos;t here. The collection is.
        </p>
        <Link className="btn" href="/shop">
          Shop the collection
        </Link>
      </div>
    </section>
  );
}

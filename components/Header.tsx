"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useCart } from "@/lib/cart";
import CartDrawer from "@/components/CartDrawer";
import WishlistDrawer from "@/components/WishlistDrawer";
import LoginModal from "@/components/LoginModal";

export default function Header() {
  const router = useRouter();
  const { count, wishlist, hydrated } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const term = String(data.get("q") ?? "").trim();
    setMenuOpen(false);
    router.push(term ? `/shop?q=${encodeURIComponent(term)}` : "/shop");
  }

  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="GlowCare home">
          <div className="brandmark" aria-hidden="true">
            ✿
          </div>
          <div className="brandname">GlowCare</div>
        </Link>

        <nav className="navlinks" aria-label="Primary">
          <Link href="/">Home</Link>
          <Link href="/shop">Shop all</Link>
          <Link href="/#categories">Categories</Link>
          <Link href="/routine">Routine finder</Link>
          <Link href="/glowai">GlowAI</Link>
          <Link href="/#about">Our approach</Link>
        </nav>

        <div className="nav-actions">
          <div className="searchbox">
            <span aria-hidden="true">⌕</span>
            <form role="search" onSubmit={onSearch}>
              <input name="q" placeholder="Search skincare" aria-label="Search skincare" />
            </form>
          </div>
          <button type="button" className="login" onClick={() => setLoginOpen(true)}>
            Log in
          </button>
          <button
            type="button"
            className="iconbtn"
            onClick={() => setWishOpen(true)}
            aria-label={`Wishlist${hydrated ? `, ${wishlist.length} saved` : ""}`}
          >
            ♡
          </button>
          <button
            type="button"
            className="iconbtn"
            onClick={() => setCartOpen(true)}
            aria-label={`Bag${hydrated ? `, ${count} items` : ""}`}
          >
            ♧<i className="count">{hydrated ? count : 0}</i>
          </button>
          <button
            type="button"
            className="mobile-menu"
            onClick={() => setMenuOpen((value) => !value)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          >
            ☰
          </button>
        </div>
      </header>

      <div id="mobile-nav" className={`mobile-nav ${menuOpen ? "open" : ""}`}>
        <form role="search" onSubmit={onSearch} style={{ display: "flex", gap: 8, padding: "6px 0 10px" }}>
          <input
            name="q"
            placeholder="Search skincare"
            aria-label="Search skincare"
            style={{
              flex: 1,
              padding: "10px 12px",
              border: "1px solid var(--line)",
              borderRadius: 12,
              fontSize: 13,
            }}
          />
          <button type="submit" className="btn small">
            Search
          </button>
        </form>
        <Link href="/" onClick={() => setMenuOpen(false)}>
          Home
        </Link>
        <Link href="/shop" onClick={() => setMenuOpen(false)}>
          Shop all
        </Link>
        <Link href="/#categories" onClick={() => setMenuOpen(false)}>
          Categories
        </Link>
        <Link href="/routine" onClick={() => setMenuOpen(false)}>
          Routine finder
        </Link>
        <Link href="/glowai" onClick={() => setMenuOpen(false)}>
          GlowAI
        </Link>
        <Link href="/#about" onClick={() => setMenuOpen(false)}>
          Our approach
        </Link>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setLoginOpen(true);
          }}
        >
          Log in
        </button>
      </div>

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
      <WishlistDrawer open={wishOpen} onClose={() => setWishOpen(false)} />
      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
}

"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getProductById, setProducts, type Product } from "@/lib/products";
import { toggleWishlistAction, mergeWishlistAction, getWishlistIdsAction } from "@/app/account/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const CART_KEY = "glowcare.cart.v1";
const WISH_KEY = "glowcare.wishlist.v1";

export type CartItem = { id: string; qty: number };
export type CartLine = { product: Product; qty: number; lineMinor: number };

type CartContextValue = {
  hydrated: boolean;
  items: CartItem[];
  lines: CartLine[];
  count: number;
  subtotalMinor: number;
  add: (id: string, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  wishlist: string[];
  wishlistProducts: Product[];
  isWished: (id: string) => boolean;
  toggleWishlist: (id: string) => void;
  toast: string | null;
  notify: (message: string) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/catalog");
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.products)) setProducts(json.products);
        }
      } catch {
        /* keep empty catalog; UI shows empty states */
      }
      if (cancelled) return;
      const storedItems = readStored<CartItem[]>(CART_KEY, []);
      const storedWish = readStored<string[]>(WISH_KEY, []);
      setItems(storedItems.filter((i) => getProductById(i.id) && i.qty > 0));
      // Detect authenticated user and sync wishlist with Supabase.
      const browser = createSupabaseBrowserClient();
      let userId: string | null = null;
      if (browser) {
        const { data } = await browser.auth.getUser();
        userId = data.user?.id ?? null;
      }
      setAuthUserId(userId);
      if (userId) {
        try {
          const toMerge = storedWish.filter((id) => Boolean(getProductById(id)));
          if (toMerge.length > 0) await mergeWishlistAction(toMerge);
          // fetch DB wishlist ids
          const ids = await getWishlistIdsAction();
          setWishlist(ids);
          window.localStorage.removeItem(WISH_KEY);
        } catch {
          setWishlist(storedWish.filter((id) => Boolean(getProductById(id))));
        }
      } else {
        setWishlist(storedWish.filter((id) => Boolean(getProductById(id))));
      }
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(WISH_KEY, JSON.stringify(wishlist));
  }, [wishlist, hydrated]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2300);
  }, []);

  const add = useCallback(
    (id: string, qty = 1) => {
      const product = getProductById(id);
      if (!product) return;
      setItems((current) => {
        const existing = current.find((i) => i.id === id);
        const nextQty = Math.min((existing?.qty ?? 0) + qty, product.stock);
        if (existing) {
          return current.map((i) => (i.id === id ? { ...i, qty: nextQty } : i));
        }
        return [...current, { id, qty: Math.min(qty, product.stock) }];
      });
      notify(`${product.name} added to your bag`);
    },
    [notify],
  );

  const setQty = useCallback((id: string, qty: number) => {
    const product = getProductById(id);
    if (!product) return;
    const safe = Math.max(0, Math.min(qty, product.stock));
    setItems((current) =>
      safe === 0 ? current.filter((i) => i.id !== id) : current.map((i) => (i.id === id ? { ...i, qty: safe } : i)),
    );
  }, []);

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((i) => i.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const toggleWishlist = useCallback(
    (id: string) => {
      const product = getProductById(id);
      if (!product) return;
      if (authUserId) {
        toggleWishlistAction(id)
          .then((res) => {
            if (!res.ok) {
              notify(res.error ?? "Could not update wishlist");
              return;
            }
            setWishlist((current) =>
              res.wished ? (current.includes(id) ? current : [...current, id]) : current.filter((x) => x !== id),
            );
            notify(res.wished ? "Saved to your wishlist" : "Removed from your wishlist");
          })
          .catch(() => notify("Could not update wishlist"));
        return;
      }
      setWishlist((current) => {
        const exists = current.includes(id);
        notify(exists ? "Removed from your wishlist" : "Saved to your wishlist");
        return exists ? current.filter((x) => x !== id) : [...current, id];
      });
    },
    [notify, authUserId],
  );

  const isWished = useCallback((id: string) => wishlist.includes(id), [wishlist]);

  const lines = useMemo<CartLine[]>(
    () =>
      items.flatMap((item) => {
        const product = getProductById(item.id);
        if (!product) return [];
        return [{ product, qty: item.qty, lineMinor: product.priceMinor * item.qty }];
      }),
    [items],
  );

  const count = useMemo(() => items.reduce((sum, i) => sum + i.qty, 0), [items]);
  const subtotalMinor = useMemo(() => lines.reduce((sum, l) => sum + l.lineMinor, 0), [lines]);
  const wishlistProducts = useMemo(
    () => wishlist.map((id) => getProductById(id)).filter((p): p is Product => Boolean(p)),
    [wishlist],
  );

  const value: CartContextValue = {
    hydrated,
    items,
    lines,
    count,
    subtotalMinor,
    add,
    setQty,
    remove,
    clear,
    wishlist,
    wishlistProducts,
    isWished,
    toggleWishlist,
    toast,
    notify,
  };

  return (
    <CartContext.Provider value={value}>
      {children}
      <div className={`toast ${toast ? "show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}

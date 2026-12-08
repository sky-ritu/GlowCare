/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";
import { normalizeEmail, resolveCheckoutEmail } from "@/lib/email";
import { placeOrderAction, getShippingOptionsAction } from "@/app/checkout/actions";

const DIVISIONS = [
  "Dhaka", "Chattogram", "Rajshahi", "Khulna", "Barishal", "Sylhet", "Rangpur", "Mymensingh",
];

const PAYMENT_METHODS = [
  { value: "cod", label: "Cash on Delivery" },
  { value: "bkash", label: "bKash" },
  { value: "nagad", label: "Nagad" },
  { value: "card", label: "Card (demo)" },
  { value: "bank_transfer", label: "Bank transfer" },
];

type ShippingOption = {
  id: string;
  zoneName: string;
  name: string;
  etaText: string | null;
  baseRateMinor: number;
  perKgMinor: number | null;
  freeThresholdMinor: number | null;
  codFeeMinor: number;
};

export default function CheckoutClient({ accountEmail = null }: { accountEmail?: string | null }) {
  const router = useRouter();
  const { lines, subtotalMinor, hydrated, clear } = useCart();

  // Prefill signed-in customers; the field stays required for guests and for
  // accounts that have no email address on file.
  const accountEmailValue = normalizeEmail(accountEmail) || null;
  const emailRequired = !accountEmailValue;

  const [form, setForm] = useState({
    recipientName: "",
    phone: "",
    email: accountEmailValue ?? "",
    division: "Dhaka",
    district: "",
    area: "",
    line1: "",
    line2: "",
    postcode: "",
    label: "Home" as "Home" | "Office" | "Other",
    saveAddress: false,
  });
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([]);
  const [selectedShipping, setSelectedShipping] = useState("");
  const [loadingShip, setLoadingShip] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const idempotencyKey = useMemo(() => {
    if (typeof window === "undefined") return "";
    let k = window.sessionStorage.getItem("glowcare.checkout.key");
    if (!k) {
      k = crypto.randomUUID();
      window.sessionStorage.setItem("glowcare.checkout.key", k);
    }
    return k;
  }, []);

  useEffect(() => {
    if (!form.district.trim()) {
      setShippingOptions([]);
      setSelectedShipping("");
      return;
    }
    let cancelled = false;
    setLoadingShip(true);
    getShippingOptionsAction({ division: form.division, district: form.district.trim() })
      .then((opts) => {
        if (cancelled) return;
        setShippingOptions(opts as ShippingOption[]);
        if (opts.length > 0 && !opts.find((o) => o.id === selectedShipping)) {
          setSelectedShipping(opts[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setShippingOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingShip(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.division, form.district]);

  const selectedOption = shippingOptions.find((o) => o.id === selectedShipping);

  const shippingMinor = useMemo(() => {
    if (!selectedOption) return 0;
    const threshold = selectedOption.freeThresholdMinor;
    const base = selectedOption.baseRateMinor;
    if (selectedOption.perKgMinor !== null) {
      // weight unknown client-side; server recomputes; use 0 surcharge preview
    }
    let ship = 0;
    if (!(threshold !== null)) {
      ship = base;
    } else {
      // cannot know subtotal threshold comparison without total weight; preview base
      ship = base;
    }
    if (paymentMethod === "cod") ship += selectedOption.codFeeMinor;
    // free shipping threshold by subtotal
    if (threshold !== null && subtotalMinor >= threshold) ship = (paymentMethod === "cod" ? selectedOption.codFeeMinor : 0);
    return ship;
  }, [selectedOption, paymentMethod, subtotalMinor]);

  const totalMinor = subtotalMinor + shippingMinor;

  if (!hydrated) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <p>Loading…</p>
        </div>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="auth-wrap">
        <div className="routine-form">
          <span className="eyebrow">Checkout</span>
          <h1>Your bag is empty.</h1>
          <p>Add products before checking out.</p>
          <a href="/shop" className="btn" style={{ marginTop: 16 }}>
            Continue shopping
          </a>
        </div>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    // Same rules the server applies in `placeOrder`.
    const emailCheck = resolveCheckoutEmail({ email: form.email, accountEmail: accountEmailValue });
    if (!emailCheck.ok) {
      setError(emailCheck.message);
      setFieldErrors({ "address.email": emailCheck.message });
      return;
    }

    if (!selectedShipping) {
      setError("Please select a shipping method.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        items: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        address: {
          recipientName: form.recipientName,
          phone: form.phone,
          email: form.email,
          division: form.division,
          district: form.district,
          area: form.area,
          line1: form.line1,
          line2: form.line2,
          postcode: form.postcode,
          label: form.label,
          saveAddress: form.saveAddress,
        },
        shippingMethodId: selectedShipping,
        paymentMethod,
        idempotencyKey,
        notes: "",
      };
      const res = await placeOrderAction(payload);
      if (!res.ok) {
        setError(res.error);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }
      // clear idempotency key for next order
      window.sessionStorage.removeItem("glowcare.checkout.key");
      clear();
      router.push(`/order/${res.orderNumber}/confirmation?phone=${encodeURIComponent(form.phone)}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const update = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="auth-wrap" style={{ maxWidth: 820 }}>
      <div className="routine-form">
        <span className="eyebrow">Checkout</span>
        <h1>Complete your order.</h1>
        <p>Prices and totals are confirmed on the server.</p>

        {error ? (
          <p role="alert" style={{ color: "#b91c1c", marginTop: 12 }}>
            {error}
          </p>
        ) : null}

        <form onSubmit={handleSubmit} style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 12 }}>Contact &amp; delivery address</h3>

          <label>Recipient name</label>
          <input value={form.recipientName} onChange={(e) => update("recipientName", e.target.value)} required />
          {fieldErrors["address.recipientName"] ? <small style={{ color: "#b91c1c" }}>{fieldErrors["address.recipientName"]}</small> : null}

          <label>Phone</label>
          <input value={form.phone} onChange={(e) => update("phone", e.target.value)} required placeholder="01XXXXXXXXX" />
          {fieldErrors["address.phone"] ? <small style={{ color: "#b91c1c" }}>{fieldErrors["address.phone"]}</small> : null}

          <label htmlFor="checkout-email">
            Email for order updates{emailRequired ? " (required)" : ""}
          </label>
          <input
            id="checkout-email"
            type="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required={emailRequired}
            aria-required={emailRequired || undefined}
            aria-invalid={fieldErrors["address.email"] ? true : undefined}
            aria-describedby="checkout-email-help"
          />
          <small id="checkout-email-help" style={{ color: "var(--muted)", display: "block" }}>
            We use this email only for order updates: confirmation, payment, shipping and delivery notices.
            {accountEmailValue
              ? " Prefilled from your account — you can change it for this order."
              : " Required for guest checkout so we can reach you about this order."}
          </small>
          {fieldErrors["address.email"] ? <small style={{ color: "#b91c1c" }}>{fieldErrors["address.email"]}</small> : null}

          <label>Division</label>
          <select value={form.division} onChange={(e) => update("division", e.target.value)} style={{ width: "100%", padding: "12px 14px", border: "1px solid var(--line)", borderRadius: 12, background: "#faf9f5" }}>
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <label>District</label>
          <input value={form.district} onChange={(e) => update("district", e.target.value)} required />

          <label>Area (optional)</label>
          <input value={form.area} onChange={(e) => update("area", e.target.value)} />

          <label>Address line</label>
          <input value={form.line1} onChange={(e) => update("line1", e.target.value)} required placeholder="House, road, block" />

          <label>Landmark / line 2 (optional)</label>
          <input value={form.line2} onChange={(e) => update("line2", e.target.value)} />

          <label>Postcode (optional)</label>
          <input value={form.postcode} onChange={(e) => update("postcode", e.target.value)} />

          <label>Label</label>
          <select value={form.label} onChange={(e) => update("label", e.target.value)} style={{ width: "100%", padding: "12px 14px", border: "1px solid var(--line)", borderRadius: 12, background: "#faf9f5" }}>
            <option value="Home">Home</option>
            <option value="Office">Office</option>
            <option value="Other">Other</option>
          </select>

          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
            <input type="checkbox" checked={form.saveAddress} onChange={(e) => update("saveAddress", e.target.checked)} style={{ width: "auto" }} />
            Save this address to my account
          </label>

          <h3 style={{ marginTop: 20 }}>Shipping method</h3>
          {loadingShip ? <p>Loading shipping options…</p> : null}
          {shippingOptions.length === 0 && form.district.trim() ? <p style={{ color: "var(--muted)" }}>No shipping methods available for this district.</p> : null}
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {shippingOptions.map((o) => (
              <label key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", cursor: "pointer" }}>
                <input
                  type="radio"
                  name="shipping"
                  value={o.id}
                  checked={selectedShipping === o.id}
                  onChange={() => setSelectedShipping(o.id)}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{o.name}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    {o.zoneName} · {o.etaText ?? "ETA on request"}
                  </div>
                </div>
                <div style={{ fontWeight: 600 }}>{formatBDT(o.baseRateMinor)}</div>
              </label>
            ))}
          </div>

          <h3 style={{ marginTop: 20 }}>Payment method</h3>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {PAYMENT_METHODS.map((m) => (
              <label key={m.value} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", cursor: "pointer" }}>
                <input
                  type="radio"
                  name="payment"
                  value={m.value}
                  checked={paymentMethod === m.value}
                  onChange={() => setPaymentMethod(m.value)}
                />
                <span>{m.label}</span>
                {m.value === "card" ? <span style={{ fontSize: 11, color: "var(--muted)" }}>(no card details collected)</span> : null}
              </label>
            ))}
          </div>

          <div style={{ marginTop: 20, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Subtotal</span>
              <span>{formatBDT(subtotalMinor)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Shipping</span>
              <span>{formatBDT(shippingMinor)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, marginTop: 8 }}>
              <span>Total</span>
              <span>{formatBDT(totalMinor)}</span>
            </div>
          </div>

          <button type="submit" className="btn" disabled={submitting || !selectedShipping} style={{ marginTop: 20, width: "100%" }}>
            {submitting ? "Placing order…" : "Place order"}
          </button>
        </form>
      </div>
    </div>
  );
}

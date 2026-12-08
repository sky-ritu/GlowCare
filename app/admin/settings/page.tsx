/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/admin";
import { updateSettingsAction, updateShippingMethodAction } from "./actions";

export const dynamic = "force-dynamic";

function settingValue(settings: any[], key: string, fallback: any = "") {
  const row = settings.find((s) => s.key === key);
  return row?.value ?? fallback;
}

export default async function AdminSettingsPage() {
  const ctx = await getAdminContext("settings.write");
  if (!ctx) redirect("/admin");

  const [{ data: settings }, { data: methods }] = await Promise.all([
    ctx.admin.from("settings").select("key, value, description, is_public").order("key"),
    ctx.admin.from("shipping_methods").select("id, name, code, base_rate_minor, eta_text, is_active, zone_id").order("name"),
  ]);
  const s = settings ?? [];
  const threshold = settingValue(s, "shipping.free_shipping_threshold_minor", null);
  const vatEnabled = settingValue(s, "vat.enabled", false);
  const vatRate = settingValue(s, "vat.rate", null);
  const returnsWindow = settingValue(s, "returns.window_days", null);
  const returnsCustomerPays = settingValue(s, "returns.customer_pays_shipping", false);

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Settings.</h1>
        <p>Store, shipping, VAT, returns, and payment configuration. Changes are audited.</p>

        <form action={async (fd) => { "use server"; await updateSettingsAction(fd); }} style={{ display: "grid", gap: 10, marginTop: 16 }}>
          <h3>Store profile</h3>
          <input name="storeName" defaultValue={String(settingValue(s, "store.name", "GlowCare"))} placeholder="Store name" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <input name="contactEmail" defaultValue={String(settingValue(s, "store.contact_email", ""))} placeholder="Contact email" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <input name="contactPhone" defaultValue={String(settingValue(s, "store.contact_phone", ""))} placeholder="Contact phone" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <input name="currency" defaultValue={String(settingValue(s, "store.currency", "BDT"))} placeholder="Currency" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <input name="locale" defaultValue={String(settingValue(s, "store.locale", "en"))} placeholder="Locale" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <textarea name="announcement" defaultValue={String(settingValue(s, "store.announcement", ""))} placeholder="Announcement message" rows={3} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />

          <h3>Shipping</h3>
          <input name="freeShippingThreshold" type="number" defaultValue={threshold == null ? "" : String(threshold)} placeholder="Free shipping threshold (poisha)" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />

          <h3>VAT</h3>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input name="vatEnabled" type="checkbox" defaultChecked={Boolean(vatEnabled)} /> VAT enabled (disabled until verified)
          </label>
          <input name="vatRate" type="number" step="0.01" defaultValue={vatRate == null ? "" : String(vatRate)} placeholder="VAT rate %" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />

          <h3>Returns</h3>
          <input name="returnsWindowDays" type="number" defaultValue={returnsWindow == null ? "" : String(returnsWindow)} placeholder="Return window (days)" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input name="returnsCustomerPaysShipping" type="checkbox" defaultChecked={Boolean(returnsCustomerPays)} /> Customer pays return shipping
          </label>

          <h3>Payments</h3>
          <select name="paymentMode" defaultValue={String(settingValue(s, "payments.simulated_mode", "auto_paid"))} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="auto_paid">Auto paid</option>
            <option value="manual">Manual</option>
            <option value="random">Random</option>
          </select>

          <button className="btn small" type="submit">Save settings</button>
        </form>

        <h3 style={{ marginTop: 24 }}>Shipping methods</h3>
        {(methods ?? []).map((m: any) => (
          <form key={m.id} action={async (fd) => { "use server"; await updateShippingMethodAction(m.id, fd); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
            <strong style={{ minWidth: 140 }}>{m.name}</strong>
            <input name="baseMinor" type="number" defaultValue={m.base_rate_minor ?? ""} placeholder="Base (poisha)" style={{ width: 130, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 8 }} />
            <input name="etaText" defaultValue={m.eta_text ?? ""} placeholder="ETA text" style={{ width: 160, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 8 }} />
            <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input name="isActive" type="checkbox" defaultChecked={m.is_active} /> Active
            </label>
            <button className="btn ghost small" type="submit">Update</button>
          </form>
        ))}

        <div style={{ marginTop: 16 }}>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </div>
      </div>
    </div>
  );
}
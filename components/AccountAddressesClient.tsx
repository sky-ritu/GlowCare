"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  addAddressAction,
  updateAddressAction,
  deleteAddressAction,
  setDefaultAddressAction,
  type AccountState,
} from "@/app/account/actions";

const DIVISIONS = [
  "Dhaka", "Chattogram", "Rajshahi", "Khulna", "Barishal", "Sylhet", "Rangpur", "Mymensingh",
];

type Address = {
  id: string;
  label: string | null;
  recipient_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  area: string | null;
  district: string;
  division: string;
  postcode: string | null;
  is_default: boolean;
};

function FieldError({ state }: { state: AccountState }) {
  if (state?.error) return <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{state.error}</p>;
  if (state?.message) return <p role="status" style={{ color: "#5e7052", fontSize: 12 }}>{state.message}</p>;
  return null;
}

function AddressForm({
  initial,
  action,
}: {
  initial?: Address;
  action: (prev: AccountState, fd: FormData) => Promise<AccountState>;
}) {
  const [state, formAction] = useActionState(action, null);
  const router = useRouter();
  useEffect(() => {
    if (state?.message) router.refresh();
  }, [state, router]);
  return (
    <form action={formAction} style={{ display: "grid", gap: 8, marginTop: 12 }}>
      <FieldError state={state} />
      <input type="hidden" name="label" value={initial?.label ?? "Home"} />
      <label>Label</label>
      <select name="label" defaultValue={initial?.label ?? "Home"} style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 12, background: "#faf9f5" }}>
        <option value="Home">Home</option>
        <option value="Office">Office</option>
        <option value="Other">Other</option>
      </select>
      <label>Recipient name</label>
      <input name="recipientName" defaultValue={initial?.recipient_name ?? ""} required />
      <label>Phone</label>
      <input name="phone" defaultValue={initial?.phone ?? ""} required />
      <label>Division</label>
      <select name="division" defaultValue={initial?.division ?? "Dhaka"} style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 12, background: "#faf9f5" }}>
        {DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
      <label>District</label>
      <input name="district" defaultValue={initial?.district ?? ""} required />
      <label>Area (optional)</label>
      <input name="area" defaultValue={initial?.area ?? ""} />
      <label>Address line</label>
      <input name="line1" defaultValue={initial?.line1 ?? ""} required />
      <label>Line 2 (optional)</label>
      <input name="line2" defaultValue={initial?.line2 ?? ""} />
      <label>Postcode (optional)</label>
      <input name="postcode" defaultValue={initial?.postcode ?? ""} />
      <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" name="isDefault" defaultChecked={initial?.is_default ?? false} style={{ width: "auto" }} />
        Set as default
      </label>
      <button type="submit" className="btn" style={{ marginTop: 8 }}>{initial ? "Update address" : "Add address"}</button>
    </form>
  );
}

export default function AccountAddressesClient({ addresses }: { addresses: Address[] }) {
  const router = useRouter();
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <h3>Saved addresses</h3>
        {addresses.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: 13 }}>No saved addresses yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
            {addresses.map((a) => (
              <div key={a.id} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{a.label ?? "Address"}{a.is_default ? " (default)" : ""}</strong>
                  <div style={{ display: "flex", gap: 8 }}>
                    {!a.is_default ? (
                      <button type="button" className="btn ghost small" onClick={async () => { await setDefaultAddressAction(a.id); router.refresh(); }}>Set default</button>
                    ) : null}
                    <button type="button" className="btn ghost small" onClick={async () => { if (confirm("Remove this address?")) { await deleteAddressAction(a.id); router.refresh(); } }}>Delete</button>
                  </div>
                </div>
                <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>
                  {a.recipient_name}<br />
                  {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />
                  {a.district}, {a.division}{a.postcode ? ` ${a.postcode}` : ""}<br />
                  {a.phone}
                </p>
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: "pointer", fontSize: 12 }}>Edit</summary>
                  <AddressForm initial={a} action={updateAddressAction.bind(null, a.id)} />
                </details>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3>Add a new address</h3>
        <AddressForm action={addAddressAction} />
      </div>
    </div>
  );
}

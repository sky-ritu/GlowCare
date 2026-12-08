/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { listAddresses } from "@/lib/account";
import AccountAddressesClient from "@/components/AccountAddressesClient";

export const metadata = { title: "Saved addresses — GlowCare" };
export const dynamic = "force-dynamic";

export default async function AddressesPage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/addresses");

  const addresses = await listAddresses();
  return (
    <div className="auth-wrap" style={{ maxWidth: 820 }}>
      <div className="routine-form">
        <span className="eyebrow">Saved addresses</span>
        <h1>Your delivery addresses.</h1>
        <AccountAddressesClient addresses={addresses as any} />
      </div>
    </div>
  );
}

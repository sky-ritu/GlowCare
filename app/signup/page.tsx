import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth/AuthForms";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata = { title: "Create account — GlowCare" };
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const configured = isSupabaseConfigured();

  if (configured) {
    const user = await getCurrentUser();
    if (user) redirect("/account");
  }

  return (
    <div className="auth-wrap">
      <div className="routine-form">
        <span className="eyebrow">A ritual that remembers you</span>
        <h1>Create your account.</h1>
        <p>Save routines and wishlists, and follow your orders. You can still check out as a guest.</p>
        {configured ? <SignUpForm /> : <SetupNotice />}
        <p className="notice">We only collect what an order needs: name, phone, address and an optional email.</p>
      </div>
    </div>
  );
}

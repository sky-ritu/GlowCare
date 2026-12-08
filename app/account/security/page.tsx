import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import MfaEnrollForm from "@/components/auth/MfaEnrollForm";
import { recoverMfaAction } from "@/app/account/security/actions";

export const metadata = { title: "Security — GlowCare" };
export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  if (!isSupabaseConfigured()) redirect("/account");
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/security");

  return (
    <div className="auth-wrap">
      <div className="routine-form" style={{ display: "grid", gap: 16 }}>
        <span className="eyebrow">Security</span>
        <h1>Two-factor authentication.</h1>
        <p>Add a TOTP authenticator app to protect your account. Staff accounts are required to enrol.</p>
        <MfaEnrollForm />
        <form action={async (fd: FormData) => {
          "use server";
          await recoverMfaAction(String(fd.get("password") ?? ""));
        }} style={{ display: "grid", gap: 8 }}>
          <h2 style={{ fontSize: 16 }}>Lost device recovery</h2>
          <p style={{ fontSize: 13 }}>Re-verify your password to remove all enrolled authenticators.</p>
          <input name="password" type="password" required placeholder="Current password" />
          <button className="btn" type="submit">Recover MFA</button>
        </form>
      </div>
    </div>
  );
}
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata = { title: "Verify sign in — GlowCare" };
export const dynamic = "force-dynamic";

export default async function MfaChallengePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (!isSupabaseConfigured()) redirect("/login");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  async function verify(formData: FormData) {
    "use server";
    const code = String(formData.get("code") ?? "").trim();
    const supabase = await createSupabaseServerClient();
    if (!supabase) redirect("/login");
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.[0];
    if (!factor) redirect("/account/security");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) redirect(`/auth/mfa?next=${encodeURIComponent(next ?? "/account")}`);
    redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/account");
  }

  return (
    <div className="auth-wrap">
      <form action={verify} className="routine-form" style={{ display: "grid", gap: 12 }}>
        <span className="eyebrow">Verify sign in</span>
        <h1>Enter your authenticator code.</h1>
        <label>
          Code
          <input name="code" inputMode="numeric" required />
        </label>
        <button className="btn" type="submit">Verify</button>
      </form>
    </div>
  );
}
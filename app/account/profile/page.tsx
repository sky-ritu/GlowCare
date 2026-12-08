import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { getAccountProfile } from "@/lib/account";
import { ProfileForm, PasswordForm } from "@/components/AccountProfileClient";

export const metadata = { title: "Profile — GlowCare" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/profile");

  const result = await getAccountProfile();
  const profile = result?.profile;

  return (
    <div className="auth-wrap" style={{ maxWidth: 720 }}>
      <div className="routine-form">
        <span className="eyebrow">Profile settings</span>
        <h1>Your details.</h1>

        <ProfileForm fullName={profile?.full_name ?? ""} phone={profile?.phone ?? ""} />

        <label style={{ marginTop: 12, display: "block" }}>Email</label>
        <input value={user?.email ?? ""} disabled style={{ background: "#f3f1ea" }} />
        <p style={{ fontSize: 12, color: "var(--muted)" }}>Email changes are handled via Supabase account settings.</p>

        <h3 style={{ marginTop: 28 }}>Change password</h3>
        <PasswordForm />
      </div>
    </div>
  );
}

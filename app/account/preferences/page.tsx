import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { PasswordForm } from "@/components/AccountProfileClient";

export const metadata = { title: "Settings — GlowCare" };
export const dynamic = "force-dynamic";

export default async function PreferencesPage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;
  if (configured && !user) redirect("/login?next=/account/preferences");

  return (
    <div className="auth-wrap" style={{ maxWidth: 640 }}>
      <div className="routine-form">
        <span className="eyebrow">Account settings</span>
        <h1>Security.</h1>
        <p>Update your password. Minimum 12 characters.</p>
        <PasswordForm />
        <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 16 }}>
          Manage your profile details in <a href="/account/profile" style={{ color: "var(--sage-dark)" }}>Profile</a>.
        </p>
      </div>
    </div>
  );
}

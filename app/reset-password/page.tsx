import { ResetPasswordForm } from "@/components/auth/AuthForms";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata = { title: "Choose a new password — GlowCare" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const configured = isSupabaseConfigured();
  const user = configured ? await getCurrentUser() : null;

  return (
    <div className="auth-wrap">
      <div className="routine-form">
        <span className="eyebrow">Account help</span>
        <h1>Choose a new password.</h1>

        {!configured ? (
          <SetupNotice />
        ) : user ? (
          <ResetPasswordForm />
        ) : (
          <p className="notice" role="status">
            Open the reset link from your email to continue. Links expire after a short time.
          </p>
        )}
      </div>
    </div>
  );
}

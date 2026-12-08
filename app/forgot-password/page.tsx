import { ForgotPasswordForm } from "@/components/auth/AuthForms";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata = { title: "Reset password — GlowCare" };
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();

  return (
    <div className="auth-wrap">
      <div className="routine-form">
        <span className="eyebrow">Account help</span>
        <h1>Forgot your password?</h1>
        <p>Enter your email and we&apos;ll send a link to choose a new password.</p>
        {configured ? <ForgotPasswordForm /> : <SetupNotice />}
      </div>
    </div>
  );
}

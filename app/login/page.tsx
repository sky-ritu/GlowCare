import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/AuthForms";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata = { title: "Sign in — GlowCare" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const configured = isSupabaseConfigured();

  if (configured) {
    const user = await getCurrentUser();
    if (user) redirect("/account");
  }

  return (
    <div className="auth-wrap">
      <div className="routine-form">
        <span className="eyebrow">Welcome back</span>
        <h1>Sign in to your ritual.</h1>
        <p>Keep your routines, wishlist and orders in one place.</p>

        {error === "link-expired" ? (
          <p className="notice" role="alert" style={{ color: "#b91c1c" }}>
            That link has expired. Request a new one below.
          </p>
        ) : null}

        {configured ? <SignInForm next={next} /> : <SetupNotice />}
      </div>
    </div>
  );
}

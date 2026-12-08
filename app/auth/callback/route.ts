import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** PKCE callback used by OAuth providers and code-based email links. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next") ?? "/account";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/account";

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=link-expired", request.url));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?error=not-configured", request.url));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?error=link-expired", request.url));
  }

  // Consistent MFA handling for OAuth/email-code flows.
  try {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal?.currentLevel !== "aal2") {
      return NextResponse.redirect(new URL(`/auth/mfa?next=${encodeURIComponent(next)}`, request.url));
    }
  } catch {
    // ignore
  }

  return NextResponse.redirect(new URL(next, request.url));
}

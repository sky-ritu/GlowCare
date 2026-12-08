"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function enrollMfaAction(): Promise<{
  error?: string;
  factorId?: string | null;
  qr?: string | null;
  secret?: string | null;
}> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Not configured." };

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "GlowCare",
  });
  if (error || !data) return { error: error?.message ?? "Could not enrol." };

  return {
    factorId: data.id,
    qr: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function verifyMfaEnrollmentAction(factorId: string, code: string): Promise<{ error?: string; ok?: boolean }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Not configured." };

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: error.message };
  return { ok: true };
}

// Secure recovery: verify the current password, then remove all enrolled TOTP factors.
export async function recoverMfaAction(password: string): Promise<{ error?: string; ok?: boolean }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Not configured." };

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user?.email) return { error: "Not signed in." };

  const { error: signInErr } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (signInErr) return { error: "Password verification failed." };

  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.totp ?? []) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
    if (error) return { error: error.message };
  }

  await supabase.auth.signOut();
  return { ok: true };
}
"use client";

import { useActionState } from "react";
import { updateProfileAction, type AccountState } from "@/app/account/actions";
import { updatePassword } from "@/app/auth/actions";
import type { AuthState } from "@/app/auth/actions";

function Feedback({ state }: { state: AccountState | AuthState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{state.error}</p>;
  if (state.message) return <p role="status" style={{ color: "#5e7052", fontSize: 12 }}>{state.message}</p>;
  return null;
}

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action] = useActionState(updateProfileAction, null);
  return (
    <form action={action} style={{ display: "grid", gap: 8, marginTop: 16 }}>
      <Feedback state={state} />
      <label>Full name</label>
      <input name="fullName" defaultValue={fullName} required />
      <label>Phone</label>
      <input name="phone" defaultValue={phone} placeholder="+8801XXXXXXXXX" />
      <button type="submit" className="btn" style={{ marginTop: 8 }}>Save profile</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(updatePassword, null);
  return (
    <form action={action} style={{ display: "grid", gap: 8, marginTop: 8 }}>
      <Feedback state={state} />
      <label>New password</label>
      <input name="password" type="password" minLength={12} required placeholder="At least 12 characters" />
      <button type="submit" className="btn" style={{ marginTop: 8 }}>Update password</button>
    </form>
  );
}

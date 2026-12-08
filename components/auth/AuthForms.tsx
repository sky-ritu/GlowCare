"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  requestPasswordReset,
  signIn,
  signUp,
  updatePassword,
  type AuthState,
} from "@/app/auth/actions";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" style={{ width: "100%", marginTop: 18 }} disabled={pending}>
      {pending ? "Please wait…" : label}
    </button>
  );
}

function Feedback({ state }: { state: AuthState }) {
  if (!state) return null;
  if (state.error) {
    return (
      <p className="notice" role="alert" style={{ color: "#b91c1c" }}>
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p className="notice" role="status">
        {state.message}
      </p>
    );
  }
  return null;
}

export function SignInForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next ?? ""} />
      <label htmlFor="signin-email">Email address</label>
      <input id="signin-email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
      <label htmlFor="signin-password">Password</label>
      <input
        id="signin-password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        placeholder="••••••••••••"
      />
      <Feedback state={state} />
      <Submit label="Sign in" />
      <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 14 }}>
        New to GlowCare? <Link href="/signup">Create an account</Link> ·{" "}
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState(signUp, null);
  return (
    <form action={action}>
      <label htmlFor="signup-name">Full name</label>
      <input id="signup-name" name="fullName" type="text" autoComplete="name" placeholder="Your name" />
      <label htmlFor="signup-email">Email address</label>
      <input id="signup-email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
      <label htmlFor="signup-phone">Phone (optional)</label>
      <input id="signup-phone" name="phone" type="tel" autoComplete="tel" placeholder="+8801XXXXXXXXX" />
      <label htmlFor="signup-password">Password</label>
      <input
        id="signup-password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        placeholder="At least 12 characters"
      />
      <Feedback state={state} />
      <Submit label="Create account" />
      <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 14 }}>
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <form action={action}>
      <label htmlFor="forgot-email">Email address</label>
      <input id="forgot-email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
      <Feedback state={state} />
      <Submit label="Send reset link" />
      <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 14 }}>
        <Link href="/login">Back to sign in</Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState(updatePassword, null);
  return (
    <form action={action}>
      <label htmlFor="reset-password">New password</label>
      <input
        id="reset-password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        placeholder="At least 12 characters"
      />
      <Feedback state={state} />
      <Submit label="Update password" />
    </form>
  );
}

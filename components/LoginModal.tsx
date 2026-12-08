"use client";

import { useEffect } from "react";
import { SignInForm } from "@/components/auth/AuthForms";
import SetupNotice from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

type Props = { open: boolean; onClose: () => void };

export default function LoginModal({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const configured = isSupabaseConfigured();

  return (
    <div
      className={`modal-backdrop ${open ? "open" : ""}`}
      onClick={onClose}
      aria-hidden={!open}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="eyebrow">Welcome to GlowCare</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            style={{ border: 0, background: "none", fontSize: 20, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
        <h2 id="login-title">Sign in to your ritual.</h2>
        {configured ? <SignInForm next="/account" /> : <SetupNotice />}
        <p className="notice" style={{ marginTop: 14 }}>
          Your bag and wishlist stay on this device. Accounts sync them in a later phase.
        </p>
      </div>
    </div>
  );
}

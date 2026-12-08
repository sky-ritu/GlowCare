"use client";

import { useState, useTransition } from "react";
import { enrollMfaAction, verifyMfaEnrollmentAction } from "@/app/account/security/actions";

export default function MfaEnrollForm() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function enroll() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await enrollMfaAction();
      if (res.error) {
        setError(res.error);
        return;
      }
      setFactorId(res.factorId ?? null);
      setQr(res.qr ?? null);
      setSecret(res.secret ?? null);
    });
  }

  function verify() {
    if (!factorId) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await verifyMfaEnrollmentAction(factorId, code);
      if (res.error) setError(res.error);
      else setMessage("Two-factor authentication is now enabled.");
    });
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {!factorId ? (
        <button type="button" className="btn" onClick={enroll} disabled={pending}>
          {pending ? "Preparing…" : "Enrol authenticator"}
        </button>
      ) : (
        <>
          {qr ? (
            <img
              alt="Scan this QR code with your authenticator app"
              src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`}
              style={{ width: 200, height: 200 }}
            />
          ) : null}
          {secret ? <code style={{ wordBreak: "break-all" }}>{secret}</code> : null}
          <label>
            Verification code
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" />
          </label>
          <button type="button" className="btn" onClick={verify} disabled={pending || code.length < 6}>
            {pending ? "Verifying…" : "Verify and enable"}
          </button>
        </>
      )}
      {error ? <p role="alert" style={{ color: "#b91c1c" }}>{error}</p> : null}
      {message ? <p role="status" style={{ color: "#5e7052" }}>{message}</p> : null}
    </div>
  );
}
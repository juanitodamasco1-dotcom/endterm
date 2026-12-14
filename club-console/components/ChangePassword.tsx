"use client";

import { useEffect, useState } from "react";
import { PasswordInput } from "./PasswordInput";
import { LoadingButton } from "./Loading";
import { useToast } from "./ToastProvider";

export function ChangePassword({ email }: { email: string }) {
  const { toast } = useToast();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [now,setNow]=useState(()=>Date.now());
  const [resendAt,setResendAt]=useState(0);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const remaining=Math.max(0,Math.ceil((resendAt-now)/1000));
  const available = process.env.NEXT_PUBLIC_EMAIL_ENABLED === "true";

  async function submit() {
    if (password.trim().length < 6 || password !== confirm) {
      toast("Enter matching passwords of at least six characters.", true);
      return;
    }
    if (pending && !/^\d{6}$/.test(code)) {
      toast("Enter the six-digit code from your email.", true);
      return;
    }
    setBusy(true);
    setRecoveryMessage("");
    try {
      const response = await fetch("/api/email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, action: "change", currentPassword: current, password, code: pending ? code : "" }),
        signal: AbortSignal.timeout(30000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 429) {
          setResendAt(Date.now() + 60000);
          setPending(true);
          setRecoveryMessage("A code was requested recently. If it arrived in your inbox, enter it below. Otherwise wait for the resend timer and request another code.");
        }
        return toast(body?.error || "Password change failed.", true);
      }
      if (!body || (body.pending !== true && body.reset !== true)) throw new Error("Unconfirmed password-change response");
      if (body.pending) {
        setResendAt(Date.now()+60000);
        setPending(true);
        setCode("");
        toast("Enter the code sent to " + email + ".");
      } else if (body.reset) {
        setCurrent(""); setPassword(""); setConfirm(""); setCode(""); setPending(false);
        window.dispatchEvent(new Event("club-session-ended"));
        toast("Password changed. Sign in with your new password.");
      }
    } catch {
      if (!pending) {
        setPending(true);
        setResendAt(Date.now() + 60000);
        setRecoveryMessage("The connection was interrupted. A verification code may have been sent. If it arrived, enter it below using the same password entries. Otherwise wait for the resend timer and request another code.");
      } else {
        setRecoveryMessage("The password-change response was interrupted. Keep the same passwords and code, then retry to safely confirm the result.");
      }
      toast("Connection interrupted. Your entries are kept in this form so you can retry.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card security-card" style={{ marginBottom: 24 }}>
      <span className="settings-eyebrow">SECURITY</span><h2 className="card-title">Change Password</h2><hr className="security-divider"/>
      <p>Confirm the change with a code sent to {email}.</p>
      {recoveryMessage && <p role="status">{recoveryMessage}</p>}
      {!available && <p role="status">Email verification is being set up. Please contact the registrar for help.</p>}
      <div className="field">
        <label htmlFor="currentPassword">Current password</label>
        <PasswordInput id="currentPassword" autoComplete="current-password" value={current}
          disabled={busy || pending} onChange={e => setCurrent(e.target.value)} />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="changePassword">New password</label>
          <PasswordInput id="changePassword" autoComplete="new-password" value={password}
            disabled={busy || pending} onChange={e => setPassword(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="confirmChangePassword">Confirm new password</label>
          <PasswordInput id="confirmChangePassword" autoComplete="new-password" value={confirm}
            disabled={busy || pending} onChange={e => setConfirm(e.target.value)} />
        </div>
      </div>
      {pending && <div className="field">
        <label htmlFor="changeCode">Six-digit email code</label>
        <input id="changeCode" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
          value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
        <p>Expires in ten minutes. Check your Gmail inbox and spam folder.</p>
        <button type="button" className="btn" disabled={busy||remaining>0}
          onClick={() => { setPending(false); setCode(""); setRecoveryMessage(""); }}>{remaining>0?"Resend available in "+remaining+"s":"Start over or request another code"}</button>
      </div>}
      <LoadingButton className="btn primary security-submit" loading={busy} disabled={!available || busy}
        onClick={() => void submit()}>{pending ? "Confirm password change" : "Send verification code"}</LoadingButton>
    </section>
  );
}

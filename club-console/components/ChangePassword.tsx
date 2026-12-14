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
    try {
      const response = await fetch("/api/email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, action: "change", currentPassword: current, password, code: pending ? code : "" }),
      });
      const body = await response.json();
      if (!response.ok) { if(response.status===429)setResendAt(Date.now()+60000); return toast(body.error || "Password change failed.", true); }
      if (body.pending) {
        setResendAt(Date.now()+30000);
        setPending(true);
        setCode("");
        toast("Enter the code sent to " + email + ".");
      } else if (body.reset) {
        setCurrent(""); setPassword(""); setConfirm(""); setCode(""); setPending(false);
        window.dispatchEvent(new Event("club-session-ended"));
        toast("Password changed. Sign in with your new password.");
      }
    } catch {
      toast("Unable to change password. Please try again.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card security-card" style={{ marginBottom: 24 }}>
      <span className="settings-eyebrow">SECURITY</span><h2 className="card-title">Change Password</h2><hr className="security-divider"/>
      <p>Confirm the change with a code sent to {email}.</p>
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
          onClick={() => { setPending(false); setCode(""); }}>{remaining>0?"Resend available in "+remaining+"s":"Start over or request another code"}</button>
      </div>}
      <LoadingButton className="btn primary security-submit" loading={busy} disabled={!available || busy}
        onClick={() => void submit()}>{pending ? "Confirm password change" : "Send verification code"}</LoadingButton>
    </section>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { readChallengeDraft } from "@/lib/challengeDraft";
import { PasswordInput } from "@/components/PasswordInput";
import { CATEGORIES, LOGO_SRC } from "@/lib/constants";
import { isEmail, normalizeEmail, sha256Hex } from "@/lib/utils";
import { recordAuditLog } from "@/lib/auditLog";
import { checkClubPassword } from "@/lib/store";
import { Club } from "@/types/club";
import { useToast } from "@/components/ToastProvider";
import { LoadingButton, useAsyncAction } from "@/components/Loading";

interface LandingViewProps {
  clubs: Club[];
  onSignIn: (email: string) => void;
  onRegister: (club: Club, email: string) => void;
}

export function LandingView({ clubs, onSignIn, onRegister }: LandingViewProps) {
  const { toast } = useToast();
  const [draft] = useState(() => readChallengeDraft("club-email-challenge"));
  const [tab, setTab] = useState<"signin" | "register">(draft?.tab || "signin");

  // Sign-in state
  const [email, setEmail] = useState(draft?.email || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const mail = process.env.NEXT_PUBLIC_EMAIL_ENABLED === "true";
  const [reset, setReset] = useState(draft?.reset || false);
  const [pending, setPending] = useState(!!draft && (draft.tab === "register" || !!draft.reset));
  const [code, setCode] = useState("");
  const [clock,setClock]=useState(()=>Date.now());
  const [resendAt,setResendAt]=useState(0);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const resendRemaining=Math.max(0,Math.ceil((resendAt-clock)/1000));

  async function verify(action: "register" | "login" | "reset", address: string, pw: string) {
    try {
      const response = await fetch("/api/email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email: address, password: pw, code: pending ? code : "" }),
        signal: AbortSignal.timeout(30000),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 429 && action !== "login") { setPending(true);setResendAt(Date.now()+60000); }
        toast(body.error || "Request failed.", true);
        return false;
      }
      if (body.pending) {
        challengeStarted.current=Date.now();
        setResendAt(Date.now()+60000);
        setPending(true);
        setCode("");
        toast(action === "reset"
          ? "If this email has a Club account, a reset code has been sent. Check your inbox and spam folder."
          : "Check your email for a six-digit code. It expires in 10 minutes.");
        return false;
      }
      setPending(false);
      setCode("");
      if (body.reset) {
        setReset(false);
        setPassword("");
        setConfirmPassword("");
        toast("Password reset. Sign in with your new password.");
        return false;
      }
      return true;
    } catch {
      setPending(action !== "login");
      toast(action === "login" ? "Connection interrupted. Retry signing in." : "Connection interrupted. If a code arrived, enter it and retry with the same password.", true);
      return false;
    }
  }

  const [regEmail, setRegEmail] = useState(draft?.email || "");

  const codeField = pending && (
    <div className="field">
      <p role="status">Enter the code sent to {tab === "register" ? regEmail : email}.
        Check your Gmail inbox and spam folder. The code expires in ten minutes.</p>
      <label htmlFor="emailCode">Six-digit code sent by email</label>
      <input id="emailCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
      <button type="button" className="btn" disabled={resendRemaining>0} onClick={() => { setPending(false); setCode(""); }}>
        {resendRemaining>0 ? "Request another code in "+resendRemaining+"s" : "Start over or request another code"}
      </button>
    </div>
  );

  // Register state
  const [regPassword, setRegPassword] = useState("");
  const [regPassword2, setRegPassword2] = useState("");
  // Preserve the challenge step across a refresh, never its password or code.
  const challengeStarted = useRef(draft?.started || 0);
  useEffect(() => {
    try {
      if (pending) {
        if (!challengeStarted.current) challengeStarted.current = Date.now();
        sessionStorage.setItem("club-email-challenge", JSON.stringify({ email: tab === "register" ? regEmail : email, tab, reset, started: challengeStarted.current }));
      } else {
        sessionStorage.removeItem("club-email-challenge");
        challengeStarted.current = 0;
      }
    } catch { /* Passwords remain in memory only. */ }
  }, [pending, tab, reset, email, regEmail]);

  const [signInCooldown, setSignInCooldown] = useState(0);

  useEffect(() => {
    if (signInCooldown <= 0) return;
    const t = setTimeout(() => setSignInCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [signInCooldown]);

  const handleSignIn = async () => {
    const norm = normalizeEmail(email);
    if (reset && !isEmail(norm)) {
      toast("Enter the email used for your Club account.", true);
      return;
    }
    if (reset && pending && (password.trim().length < 6 || password !== confirmPassword)) {
      toast("Enter matching passwords of at least six characters.", true);
      return;
    }
    if (pending && reset && !/^\d{6}$/.test(code)) {
      toast("Enter the six-digit code from your email.", true);
      return;
    }
    if (mail || reset) {
      if (await verify(reset ? "reset" : "login", norm, password)) {
        setPassword("");
        onSignIn(norm);
      }
      return;
    }
    if (signInCooldown > 0) {
      const msg = `Please wait ${signInCooldown}s before signing in again.`;
      toast(msg, true);
      void recordAuditLog({
        actor: norm || "unknown",
        actorRole: "club_officer",
        console: "Club Console",
        action: "LOGIN_COOLDOWN",
        targetType: "session",
        result: "failed",
        reason: msg,
        summary: `Club sign-in blocked by 10s cooldown for "${norm || "unknown"}".`,
        details: { cooldownLeftSeconds: signInCooldown },
      });
      return;
    }
    const pw = password.trim();
    if (!norm || !pw) {
      toast("Enter your email and password.", true);
      return;
    }
    setSignInCooldown(10);
    const club = clubs.find((c) => c.account.application.adviserEmail === norm);
    if (!club) {
      toast("No club found with that email.", true);
      void recordAuditLog({
        actor: norm,
        actorRole: "club_officer",
        console: "Club Console",
        action: "LOGIN_FAILED",
        targetType: "session",
        result: "failed",
        reason: "unknown user",
        summary: `Failed club sign-in for "${norm}" (unknown user).`,
        details: {},
      });
      return;
    }
    const hash = await sha256Hex(pw);
    if (!(await checkClubPassword(club, hash))) {
      toast("Incorrect password.", true);
      void recordAuditLog({
        actor: norm,
        actorRole: "club_officer",
        console: "Club Console",
        clubId: club.account.officialClubId || club.account.application.appId,
        clubName: club.account.application.clubName || null,
        action: "LOGIN_FAILED",
        targetType: "session",
        result: "failed",
        reason: "wrong password",
        summary: `Failed club sign-in for "${norm}" (wrong password).`,
        details: {},
      });
      return;
    }
    void recordAuditLog({
      actor: norm,
      actorRole: "club_officer",
      console: "Club Console",
      clubId: club.account.officialClubId || club.account.application.appId,
      clubName: club.account.application.clubName || null,
      action: "LOGIN_SUCCESS",
      targetType: "session",
      result: "success",
      summary: `Club officer "${norm}" signed in.`,
      details: {},
    });
    onSignIn(norm);
  };

  const handleRegister = async () => {
    const adviserEmail = normalizeEmail(regEmail);
    const pw = regPassword.trim();
    const pw2 = regPassword2.trim();

    if (!adviserEmail) {
      toast("Please enter your email.", true);
      return;
    }
    if (!isEmail(adviserEmail)) {
      toast("Enter a valid email — this will be your sign-in.", true);
      return;
    }
    if (clubs.some((c) => c.account.application.adviserEmail === adviserEmail)) {
      toast("That email is already registered to a club.", true);
      return;
    }
    if (pw.length < 6) {
      toast("Password must be at least 6 characters.", true);
      return;
    }
    if (pw !== pw2) {
      toast("Passwords don't match.", true);
      return;
    }

    if (pending && !/^\d{6}$/.test(code)) {
      toast("Enter the six-digit code from your email.", true);
      return;
    }
    if (!await verify("register", adviserEmail, pw)) return;
    const passwordHash = "";
    const club: Club = {
      passwordHash,
      account: {
        status: "unregistered",
        officialClubId: null,
        approvedAt: null,
        rejectionReason: null,
        lastAppCode: null,
        lastApprovalCode: null,
        application: {
          appId: "",
          submittedAt: "",
          clubName: "",
          category: CATEGORIES[0],
          adviserFirstName: "",
          adviserMiddleName: "",
          adviserLastName: "",
          adviserExtName: "",
          adviserEmail,
          description: "",
          accreditationPhotos: [],
          accreditationProof: null,
        },
      },
      members: [],
      events: [],
    };

    toast("Account created — complete your club details next.");
    onRegister(club, adviserEmail);
  };

  const [runSignIn, signingIn] = useAsyncAction(handleSignIn);
  const [runRegister, registering] = useAsyncAction(handleRegister);

  return (
    <div className="landing">
      <div className="landing-hero" />
      <div className="landing-overlay" />
      <div className="landing-content">
        <div className="landing-brandline">
          <div className="mark">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_SRC} alt="Logo" />
          </div>
          <div className="name">Club Console</div>
          <div className="sub">JDJS University · Student Organizations</div>
        </div>
        <div className="gate-tabs" style={{ justifyContent: "center" }}>
          <button
            type="button"
            className={`gate-tab${tab === "signin" ? " active" : ""}`}
            onClick={() => { setTab("signin"); setPending(false); setReset(false); setCode(""); }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`gate-tab${tab === "register" ? " active" : ""}`}
            onClick={() => { setTab("register"); setPending(false); setReset(false); setCode(""); }}
          >
            Register a club
          </button>
        </div>
        <div className="card">
          {tab === "signin" ? (
            <>
              <div className="field">
                <label htmlFor="liEmail">Email</label>
                <input
                  id="liEmail" disabled={pending}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {(!reset || pending) && <div className="field">
                <label htmlFor="liPassword">{reset ? "New password" : "Password"}</label>
                <PasswordInput
                  id="liPassword"
                  autoComplete={reset ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runSignIn();
                  }}
                />
              </div>}
              {reset && pending && <div className="field">
                <label htmlFor="confirmResetPassword">Confirm new password</label>
                <PasswordInput id="confirmResetPassword" autoComplete="new-password"
                  value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
              </div>}
              {reset && !pending && <p>Enter your registered Club email to receive a reset code. New accounts must verify their email under Register a club first.</p>}
              {codeField}
              <LoadingButton
                className="btn primary"
                id="signInBtn"
                style={{ width: "100%" }}
                onClick={() => runSignIn()}
                loading={signingIn}
                loadingText="Signing in…"
                disabled={signInCooldown > 0}
              >
                {reset ? (pending ? "Reset password" : "Send reset code") : pending ? "Verify and sign in" : signInCooldown > 0 ? `Wait ${signInCooldown}s…` : "Sign in"}
              </LoadingButton>
              <button type="button" className="reset-link" style={{ width: "100%" }} onClick={() => {
                setReset(!reset); setPending(false); setCode(""); setPassword(""); setConfirmPassword("");
              }}>{reset ? "Back to sign in" : "Forgot password?"}</button>
            </>
          ) : (
            <>
              <p style={{ fontSize: "12.5px", color: "var(--ink-soft)", marginTop: 0 }}>
                Verify your email with a six-digit code to create your account. You&apos;ll complete your
                club&apos;s registration details on the next step.
              </p>
              <div className="field">
                <label htmlFor="regEmail">Email *</label>
                <input
                  id="regEmail" disabled={pending}
                  type="email"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="regPassword">Password *</label>
                <PasswordInput
                  id="regPassword"
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="regPassword2">Confirm password *</label>
                <PasswordInput
                  id="regPassword2"
                  autoComplete="new-password"
                  value={regPassword2}
                  onChange={(e) => setRegPassword2(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runRegister();
                  }}
                />
              </div>
              {codeField}
              <LoadingButton
                className="btn primary"
                id="submitApp"
                style={{ width: "100%" }}
                onClick={() => runRegister()}
                loading={registering}
                loadingText="Creating account…"
              >
                {pending ? "Confirm code and create account" : "Send verification code"}
              </LoadingButton>
            </>
          )}
        </div>
        <Link href="/events" className="reset-link" style={{ textDecoration: "none" }}>
          Browse Campus Events &amp; Announcements &rarr;
        </Link>
      </div>
    </div>
  );
}

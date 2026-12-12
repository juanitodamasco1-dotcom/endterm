"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CATEGORIES, LOGO_SRC } from "@/lib/constants";
import { isEmail, normalizeEmail, sha256Hex } from "@/lib/utils";
import { recordAuditLog } from "@/lib/auditLog";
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
  const [tab, setTab] = useState<"signin" | "register">("signin");

  // Sign-in state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Register state
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regPassword2, setRegPassword2] = useState("");
  const [signInCooldown, setSignInCooldown] = useState(0);

  useEffect(() => {
    if (signInCooldown <= 0) return;
    const t = setTimeout(() => setSignInCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [signInCooldown]);

  const handleSignIn = async () => {
    const norm = normalizeEmail(email);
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
    if (hash !== club.passwordHash) {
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

    const passwordHash = await sha256Hex(pw);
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
            onClick={() => setTab("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`gate-tab${tab === "register" ? " active" : ""}`}
            onClick={() => setTab("register")}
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
                  id="liEmail"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="liPassword">Password</label>
                <input
                  id="liPassword"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runSignIn();
                  }}
                />
              </div>
              <LoadingButton
                className="btn primary"
                id="signInBtn"
                style={{ width: "100%" }}
                onClick={() => runSignIn()}
                loading={signingIn}
                loadingText="Signing in…"
                disabled={signInCooldown > 0}
              >
                {signInCooldown > 0 ? `Wait ${signInCooldown}s…` : "Sign in"}
              </LoadingButton>
            </>
          ) : (
            <>
              <p style={{ fontSize: "12.5px", color: "var(--ink-soft)", marginTop: 0 }}>
                Create your account with an email and password. You&apos;ll complete your
                club&apos;s registration details on the next step.
              </p>
              <div className="field">
                <label htmlFor="regEmail">Email *</label>
                <input
                  id="regEmail"
                  type="email"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="regPassword">Password *</label>
                <input
                  id="regPassword"
                  type="password"
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="regPassword2">Confirm password *</label>
                <input
                  id="regPassword2"
                  type="password"
                  autoComplete="new-password"
                  value={regPassword2}
                  onChange={(e) => setRegPassword2(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runRegister();
                  }}
                />
              </div>
              <LoadingButton
                className="btn primary"
                id="submitApp"
                style={{ width: "100%" }}
                onClick={() => runRegister()}
                loading={registering}
                loadingText="Creating account…"
              >
                Create account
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

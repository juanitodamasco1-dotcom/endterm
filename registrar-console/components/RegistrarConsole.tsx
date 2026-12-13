"use client";

import { readFormDraft, saveFormDraft } from "@/lib/formDraft";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { RefreshDataButton } from "@/components/RefreshDataButton";
import { readChallengeDraft } from "@/lib/challengeDraft";
import { PasswordInput } from "@/components/PasswordInput";

import { LOGO_SRC } from "@/lib/constants";
import {
  DEFAULT_ADMIN_USERNAME,
  loadRegistrarState,
  REGISTRAR_NAV,
  saveRegistrarState,
  syncSharedIntoRegistrar,
} from "@/lib/registrarStore";
import { Store } from "@/lib/store";
import { Announcement, Club } from "@/types/club";
import { uid } from "@/lib/utils";
import {
  RegistrarApplication,
  RegistrarClub,
  RegistrarEventApp,
  RegistrarRouteId,
  RegistrarState,
} from "@/types/registrar";
import { ToastProvider, useToast } from "@/components/ToastProvider";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  ConsoleSkeleton,
  LoadingButton,
  ScreenLoader,
  useAsyncAction,
  useMinDelay,
} from "@/components/Loading";

import { RegistrarDashboardView } from "@/components/registrar/RegistrarDashboardView";
import { RegistrarApplicationsView } from "@/components/registrar/RegistrarApplicationsView";
import { RegistrarClubsView } from "@/components/registrar/RegistrarClubsView";
import { RegistrarEventAppsView } from "@/components/registrar/RegistrarEventAppsView";
import { RegistrarCalendarView } from "@/components/registrar/RegistrarCalendarView";
import { RegistrarReportsView } from "@/components/registrar/RegistrarReportsView";
import { RegistrarLogsView } from "@/components/registrar/RegistrarLogsView";
import { recordAuditLog } from "@/lib/auditLog";

const emptySubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function userIsBusy(): boolean {
  if (typeof document === "undefined") return false;
  const tag = document.activeElement?.tagName;
  return (
    !!document.getElementById("modalBackdrop") ||
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT"
  );
}

function RegistrarConsoleInner() {
  const { toast } = useToast();
  const [draft] = useState(() => readChallengeDraft("jdjs-email-challenge"));
  const ready = useIsClient();
  const booted = useMinDelay(500);
  const [state, setState] = useState<RegistrarState>(() =>
    loadRegistrarState()
  );
  const [sharedClubs, setSharedClubs] = useState<Club[]>(
    () => Store.read().clubs
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    () => Store.read().announcements || []
  );
  const [route, setRoute] = useState<RegistrarRouteId>(() => { const saved = readFormDraft("console-navigation", ["route"]); return REGISTRAR_NAV.find(n => n.id === saved?.route)?.id || "dashboard"; });
  useEffect(() => { saveFormDraft("console-navigation", { route }); }, [route]);

  // Auth gate inputs
  const [pendingCode, setPendingCode] = useState(!!draft);
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"loading" | "jdjs">("loading");
  const [admin, setAdmin] = useState<{ id: string; username: string; expires: number } | null>(null);
  const signedIn = !!admin;

  useEffect(() => {
    const controller = new AbortController();
    async function restore() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (controller.signal.aborted) return;
        setMode("jdjs");
        if (response.ok && body.id && body.expires > Date.now()) setAdmin(body);
        else if (!response.ok && response.status !== 401) toast(body.error || "Sign in again.", true);
      } catch {
        if (!controller.signal.aborted) {
          setMode("jdjs");
          toast("Unable to verify access. Please sign in again.", true);
        }
      }
    }
    void restore();
    return () => controller.abort();
  }, [toast]);

  useEffect(() => {
    if (!admin) return;
    const expire = () => {
      setAdmin(null);
      setRoute("dashboard");
      toast("Access expired or unavailable. Sign in again.", true);
    };
    const timer = setTimeout(expire, Math.max(0, admin.expires - Date.now()));
    const controller = new AbortController();
    const recheck = async () => {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", signal: controller.signal });
        if ([401, 403].includes(response.status)) expire();
        else if (response.ok && (await response.json()).id !== admin.id) expire();
      } catch {
        // A connection failure does not invalidate the existing session.
      }
    };
    window.addEventListener("focus", recheck);
    window.addEventListener("registrar-access-denied", expire);
    return () => {
      controller.abort();
      window.removeEventListener("focus", recheck);
      clearTimeout(timer);
      window.removeEventListener("registrar-access-denied", expire);
    };
  }, [admin, toast]);

  const [authUser, setAuthUser] = useState(draft?.email || "");
  const [authPass, setAuthPass] = useState("");

  // Preserve the challenge step across a refresh, never its password or code.
  const challengeStarted = useRef(draft?.started || 0);
  useEffect(() => {
    try {
      if (pendingCode) {
        if (!challengeStarted.current) challengeStarted.current = Date.now();
        sessionStorage.setItem("jdjs-email-challenge", JSON.stringify({ email: authUser, started: challengeStarted.current }));
      } else {
        sessionStorage.removeItem("jdjs-email-challenge");
        challengeStarted.current = 0;
      }
    } catch { /* Passwords remain in memory only. */ }
  }, [pendingCode, authUser]);

  useEffect(() => {
    if (!signedIn) return;
    return Store.subscribe(() => {
      if (userIsBusy()) return;
      const db = Store.read();
      setSharedClubs(db.clubs);
      setAnnouncements(db.announcements || []);
      setState((prev) => syncSharedIntoRegistrar(prev));
    });
  }, [signedIn]);

  const persistAndSync = useCallback(
    (next: RegistrarState) => {
      saveRegistrarState(next, (m) => toast(m, true));
      setState(syncSharedIntoRegistrar(next));
    },
    [toast]
  );

  const adminActor = admin?.id || state.auth.username || DEFAULT_ADMIN_USERNAME;

  const handleLogin = async () => {
    const user = authUser.trim().toLowerCase();
    if (signInCooldown > 0) {
      const msg = `Please wait ${signInCooldown}s before signing in again.`;
      toast(msg, true);
      void recordAuditLog({
        actor: user || "unknown",
        actorRole: "registrar",
        console: "Registrar Console",
        action: "LOGIN_COOLDOWN",
        targetType: "session",
        result: "failed",
        reason: msg,
        summary: `Registrar sign-in blocked by 10s cooldown for "${user || "unknown"}".`,
        details: { cooldownLeftSeconds: signInCooldown },
      });
      return;
    }
    if (mode === "jdjs") {
      if (!user || !authPass) return toast("Enter your email and password.", true);
      setSignInCooldown(10);
      try {
        const response = await fetch("/api/auth/login", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: user, password: authPass, code: pendingCode ? code : "" }),
        });
        const body = await response.json();
        if (body.pending || response.status === 429) {
          setPendingCode(true);
          setSignInCooldown(0);
          setCode("");
          toast("Check your email for a six-digit code. It expires in 10 minutes.");
          return;
        }
        if (!response.ok || !body.id || !Number.isFinite(body.expires)) {
          toast(body.error || "Sign-in failed.", true);
          return;
        }
        setPendingCode(false);
        setCode("");
        setAdmin(body);
        setAuthPass("");
        void recordAuditLog({
          actor: body.id, actorRole: "registrar", console: "Registrar Console",
          action: "LOGIN_SUCCESS", targetType: "session", result: "success",
          summary: "Administrator signed in.", details: {},
        });
      } catch {
        setPendingCode(true);
        toast("Connection interrupted. If a code arrived, enter it and retry with the same password.", true);
      }
      return;
    }

  };

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signInCooldown, setSignInCooldown] = useState(0);

  useEffect(() => {
    if (signInCooldown <= 0) return;
    const t = setTimeout(() => setSignInCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [signInCooldown]);

  const handleLogout = () => {
    setConfirmLogout(true);
  };

  const performLogout = async () => {
    setConfirmLogout(false);
    if (admin) {
      const response = await fetch("/api/auth/session", { method: "DELETE" }).catch(() => null);
      if (!response?.ok) return toast("Sign-out failed. Please try again.", true);
      setAdmin(null);
      setRoute("dashboard");
      return;
    }
    const next: RegistrarState = {
      ...state,
      auth: { ...state.auth, loggedIn: false },
    };
    persistAndSync(next);
    void recordAuditLog({
      actor: adminActor,
      actorRole: "registrar",
      console: "Registrar Console",
      action: "LOGOUT",
      targetType: "session",
      result: "success",
      summary: `Registrar "${adminActor}" signed out.`,
      details: {},
    });
  };

  const handleApproveApp = (a: RegistrarApplication) => {
    const clubId = uid("CLB");
    const when = new Date().toISOString();
    let next = state;
    if (a.shared) {
      Store.update(
        (db) => {
          const rec = db.clubs.find(
            (c) => c.account.application.adviserEmail === a.clubEmail
          );
          if (rec) {
            rec.account.status = "approved";
            rec.account.officialClubId = clubId;
            rec.account.approvedAt = when;
            rec.account.rejectionReason = null;
          }
        },
        (m) => toast(m, true)
      );
    } else {
      next = {
        ...state,
        applications: state.applications.map((x) =>
          x.id === a.id
            ? {
                ...x,
                status: "approved",
                decidedAt: when,
                assignedClubId: clubId,
              }
            : x
        ),
        clubs: [
          ...state.clubs,
          {
            id: clubId,
            name: a.clubName,
            category: a.category,
            adviserFirstName: a.adviserFirstName,
            adviserMiddleName: a.adviserMiddleName,
            adviserLastName: a.adviserLastName,
            adviserExtName: a.adviserExtName,
            adviserEmail: a.adviserEmail,
            presidentFirstName: a.presidentFirstName,
            presidentMiddleName: a.presidentMiddleName,
            presidentLastName: a.presidentLastName,
            presidentExtName: a.presidentExtName,
            presidentEmail: a.presidentEmail,
            status: "active",
            approvedAt: when,
            members: null,
          },
        ],
      };
    }
    persistAndSync(next);
    toast("Club approved — their dashboard unlocks automatically.");
    void recordAuditLog({
      actor: adminActor,
      actorRole: "registrar",
      console: "Registrar Console",
      clubId,
      clubName: a.clubName,
      action: "CLUB_APPLICATION_APPROVED",
      targetType: "application",
      targetId: a.id,
      result: "success",
      oldValue: a.status,
      newValue: "approved",
      summary: `Approved club application for "${a.clubName}" (assigned ID ${clubId}).`,
      details: {
        assignedClubId: clubId,
        decidedAt: when,
        category: a.category,
        adviserEmail: a.adviserEmail,
      },
    });
  };

  const handleRejectApp = (a: RegistrarApplication, reason: string) => {
    const when = new Date().toISOString();
    let next = state;
    if (a.shared) {
      Store.update(
        (db) => {
          const rec = db.clubs.find(
            (c) => c.account.application.adviserEmail === a.clubEmail
          );
          if (rec) {
            rec.account.status = "rejected";
            rec.account.rejectionReason = reason;
          }
        },
        (m) => toast(m, true)
      );
    } else {
      next = {
        ...state,
        applications: state.applications.map((x) =>
          x.id === a.id
            ? { ...x, status: "rejected", decidedAt: when, reason }
            : x
        ),
      };
    }
    persistAndSync(next);
    toast("Application rejected — the club can see the reason.");
    void recordAuditLog({
      actor: adminActor,
      actorRole: "registrar",
      console: "Registrar Console",
      clubId: a.assignedClubId || null,
      clubName: a.clubName,
      action: "CLUB_APPLICATION_REJECTED",
      targetType: "application",
      targetId: a.id,
      result: "success",
      reason,
      oldValue: a.status,
      newValue: "rejected",
      summary: `Rejected club application for "${a.clubName}".`,
      details: { decidedAt: when, reason },
    });
  };

  const handleToggleClub = (club: RegistrarClub) => {
    const nextStatus = club.status === "active" ? "suspended" : "active";
    if (club.shared) {
      Store.update(
        (db) => {
          db.standing[club.id] = nextStatus;
        },
        (m) => toast(m, true)
      );
    }
    const next: RegistrarState = {
      ...state,
      clubs: state.clubs.map((c) =>
        c.id === club.id ? { ...c, status: nextStatus } : c
      ),
    };
    persistAndSync(next);
    toast(`Club ${nextStatus === "active" ? "reactivated" : "suspended"}.`);
    void recordAuditLog({
      actor: adminActor,
      actorRole: "registrar",
      console: "Registrar Console",
      clubId: club.id,
      clubName: club.name,
      action: nextStatus === "active" ? "CLUB_REACTIVATED" : "CLUB_SUSPENDED",
      targetType: "club",
      targetId: club.id,
      result: "success",
      oldValue: club.status,
      newValue: nextStatus,
      summary: `${nextStatus === "active" ? "Reactivated" : "Suspended"} club "${club.name}".`,
      details: { clubId: club.id },
    });
  };

  const handleDecideEventApp = (
    app: RegistrarEventApp,
    decision: "approved" | "missing" | "declined",
    note: string
  ) => {
    const when = new Date().toISOString();
    const finalNote = decision === "approved" ? "" : note;
    Store.update(
      (db) => {
        const rec = db.clubs.find(
          (c) => c.account.officialClubId === app.clubId
        );
        const ev = rec?.events?.find((x) => x.id === app.eventId);
        if (ev) {
          ev.review = {
            status: decision,
            note: finalNote,
            submittedAt: app.submittedAt,
            decidedAt: when,
            resubmitted: false,
          };
        }
      },
      (m) => toast(m, true)
    );
    persistAndSync(state);
    const actionMap = {
      approved: "EVENT_APPROVED",
      declined: "EVENT_DECLINED",
      missing: "EVENT_MARKED_MISSING",
    } as const;
    void recordAuditLog({
      actor: adminActor,
      actorRole: "registrar",
      console: "Registrar Console",
      clubId: app.clubId,
      clubName: app.clubName,
      action: actionMap[decision],
      targetType: "event",
      targetId: app.eventId,
      result: "success",
      reason: finalNote || null,
      oldValue: app.status,
      newValue: decision,
      summary: `${decision === "approved" ? "Approved" : decision === "declined" ? "Declined" : "Marked missing info on"} event "${app.name}" (${app.clubName}).`,
      details: {
        eventName: app.name,
        decidedAt: when,
        note: finalNote || null,
      },
    });
    const msg =
      decision === "approved"
        ? "Event approved"
        : decision === "declined"
        ? "Event declined"
        : "Marked as missing info";
    toast(`${msg} — the club sees it right away.`);
  };

  const [runLogin, loggingIn] = useAsyncAction(handleLogin);

  if (!ready || mode === "loading") {
    // Must match the server render exactly.
    return <div id="app"><ScreenLoader /></div>;
  }
  if (!booted) {
    return signedIn ? <ConsoleSkeleton /> : <div id="app"><ScreenLoader /></div>;
  }

  if (!signedIn) {
    return (
      <div id="app">
        <div className="landing">
          <div className="landing-hero" />
          <div className="landing-overlay" />
          <div className="landing-content">
            <div className="landing-brandline">
              <div className="mark">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO_SRC} alt="Logo" />
              </div>
              <div className="name">Registrar Console</div>
              <div className="sub">
                JDJS University · Office of Student Affairs
              </div>
            </div>
            <div className="card">
              <h2 className="auth-title">Staff sign in</h2>
              <p className="auth-sub">
                For registrar and student-affairs staff only.
              </p>
              <div className="field">
                <label htmlFor="authUser">JDJS email</label>
                <input
                  id="authUser" disabled={pendingCode}
                  type="email"
                  autoComplete="email"
                  placeholder="admin@jdjs.edu"
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="authPass">Password</label>
                <PasswordInput
                  id="authPass"
                  autoComplete="current-password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runLogin();
                  }}
                />
              </div>
              {pendingCode && <div className="field">
                <label htmlFor="staffCode">Six-digit code sent by email</label>
                <input id="staffCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                  value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={e => { if (e.key === "Enter") runLogin(); }} />
                <button className="btn" onClick={() => { setPendingCode(false); setCode(""); }}>Start over or request another code</button>
              </div>}
              <LoadingButton
                className="btn primary"
                id="signInBtn"
                style={{ width: "100%" }}
                onClick={() => runLogin()}
                loading={loggingIn}
                loadingText="Signing in…"
                disabled={signInCooldown > 0}
              >
                {signInCooldown > 0 ? `Wait ${signInCooldown}s…` : pendingCode ? "Verify and sign in" : "Sign in"}
              </LoadingButton>
              {mode === "jdjs" && <a className="reset-link" href="/api/auth/recovery">Forgot password?</a>}
            </div>
            <Link href="/events" className="reset-link" style={{ textDecoration: "none" }}>
              Browse Campus Events &amp; Announcements &rarr;
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingApps = state.applications.filter(
    (a) => a.status === "pending"
  ).length;
  const pendingEvents = state.eventApps.filter(
    (a) => a.status === "pending"
  ).length;

  return (
    <div id="app">
      <div className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_SRC} alt="Logo" />
          </div>
          <div className="brand-text">
            <div className="name">Registrar Console</div>
            <div className="sub">Student org oversight</div>
          </div>
        </div>

        {REGISTRAR_NAV.map((n) => {
          const cnt =
            n.id === "applications"
              ? pendingApps
              : n.id === "events"
              ? pendingEvents
              : 0;
          return (
            <button
              key={n.id}
              type="button"
              className={`nav-item${route === n.id ? " active" : ""}`}
              onClick={() => setRoute(n.id)}
            >
              <span>{n.icon}</span>
              <span>{n.label}</span>
              {cnt > 0 && <span className="nav-badge">{cnt}</span>}
            </button>
          );
        })}

        <div className="nav-foot">
          <button
            type="button"
            className="btn ghost small"
            style={{ width: "100%" }}
            onClick={handleLogout}
          >
            Log out
          </button>
        </div>
      </div>

      <main id="main" className="registrar-workspace">
        <header className="workspace-header"><div><small>JDJS UNIVERSITY</small><strong>{REGISTRAR_NAV.find(n => n.id === route)?.label}</strong></div><RefreshDataButton /></header>
        <div key={route} className="route-bar" aria-hidden="true" />
        <div key={`view-${route}`} className="view-enter">
        {route === "dashboard" && <RegistrarDashboardView state={state} />}
        {route === "applications" && (
          <RegistrarApplicationsView
            applications={state.applications}
            onApprove={handleApproveApp}
            onReject={handleRejectApp}
          />
        )}
        {route === "clubs" && (
          <RegistrarClubsView
            clubs={state.clubs}
            onToggleClub={handleToggleClub}
          />
        )}
        {route === "events" && (
          <RegistrarEventAppsView
            eventApps={state.eventApps}
            sharedClubs={sharedClubs}
            announcements={announcements}
            onAnnouncementsChange={setAnnouncements}
            onDecide={(app, dec, note) => {
              handleDecideEventApp(app, dec, note);
              setSharedClubs(Store.read().clubs);
            }}
          />
        )}
        {route === "calendar" && (
          <RegistrarCalendarView events={state.events} clubs={state.clubs} />
        )}
        {route === "reports" && <RegistrarReportsView state={state} />}
        {route === "logs" && <RegistrarLogsView />}
        {route === "settings" && admin && (
          <section className="card" aria-labelledby="password-request-heading">
            <h2 id="password-request-heading">Request a password change</h2>
            <p>Signed in as {admin.username}.</p>
            <p>Your JDJS Super Admin must approve a password-change request before you can set a new password.</p>
            <p role="status">Password-change requests are unavailable until JDJS adds the approval API. Contact your JDJS Super Admin to request approval.</p>
            <button className="btn" type="button" disabled>Request password change (awaiting JDJS setup)</button>
            <p className="muted">Your password cannot be changed from this console.</p>
          </section>
        )}
        </div>
      </main>
      <ConfirmModal
        open={confirmLogout}
        title="Log out of Registrar Console?"
        message="You will be signed out and returned to the staff sign-in screen."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        onConfirm={performLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
}

export function RegistrarConsole() {
  return (
    <ToastProvider>
      <RegistrarConsoleInner />
    </ToastProvider>
  );
}

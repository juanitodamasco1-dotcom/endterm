"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LOGO_SRC, NAV_ITEMS } from "@/lib/constants";
import {
  isSuspended,
  readSessionEmail,
  saveClubRecord,
  Store,
  writeSessionEmail,
} from "@/lib/store";
import { Announcement, Club, RouteId } from "@/types/club";
import { ToastProvider, useToast } from "@/components/ToastProvider";
import { ConfirmModal } from "@/components/ConfirmModal";
import { recordAuditLog } from "@/lib/auditLog";
import { ConsoleSkeleton, ScreenLoader, useMinDelay } from "@/components/Loading";
import { LandingView } from "@/components/views/LandingView";
import { CampusEventsBoard } from "@/components/CampusEventsBoard";
import { PendingShellView } from "@/components/views/PendingShellView";
import { OverviewView } from "@/components/views/OverviewView";
import { SettingsView } from "@/components/views/SettingsView";
import { EventsView } from "@/components/views/EventsView";
import { CalendarView } from "@/components/views/CalendarView";
import { ReportsView } from "@/components/views/ReportsView";
import { ProfileView } from "@/components/views/ProfileView";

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

const emptySubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function ClubConsoleInner() {
  const { toast } = useToast();
  const ready = useIsClient();
  const booted = useMinDelay(500);
  const [clubs, setClubs] = useState<Club[]>(() => Store.read().clubs);
  const [standing, setStanding] = useState<Record<string, string>>(
    () => Store.read().standing
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    () => Store.read().announcements || []
  );
  const [showAuth, setShowAuth] = useState(false);
  const [sessionEmail, setSessionEmail] = useState<string | null>(() =>
    process.env.NEXT_PUBLIC_EMAIL_ENABLED === "true" ? null : readSessionEmail()
  );
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_EMAIL_ENABLED !== "true") return;
    const controller = new AbortController();
    const expire = () => {
      writeSessionEmail(null);
      setSessionEmail(null);
      setShowAuth(true);
    };
    const refresh = async () => {
      try {
        const response = await fetch("/api/email", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!controller.signal.aborted && response.ok) setSessionEmail(body.email || null);
        else if ([401, 403].includes(response.status)) expire();
      } catch {
        // Keep the current UI session during a temporary network outage.
      }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("club-session-ended", expire);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("club-session-ended", expire);
    };
  }, []);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [route, setRoute] = useState<RouteId>("overview");

  useEffect(() => {
    return Store.subscribe(() => {
      if (userIsBusy()) return;
      const latest = Store.read();
      setClubs(latest.clubs);
      setStanding(latest.standing);
      setAnnouncements(latest.announcements || []);
    });
  }, []);

  const handleSignIn = useCallback((email: string) => {
    writeSessionEmail(email);
    setSessionEmail(email);
    setRoute("overview");
  }, []);

  const handleRegister = useCallback(
    (newClub: Club, email: string) => {
      const nextClubs = saveClubRecord(newClub, email, (m) => toast(m, true));
      setClubs(nextClubs);
      setSessionEmail(email);
    },
    [toast]
  );

  const handleLogout = useCallback(() => {
    setConfirmLogout(true);
  }, []);

  const performLogout = useCallback(async () => {
    if (process.env.NEXT_PUBLIC_EMAIL_ENABLED === "true") {
      const response = await fetch("/api/email", { method: "DELETE" }).catch(() => null);
      if (!response?.ok) return toast("Sign-out failed. Try again.", true);
    }
    const email = sessionEmail || "club-user";
    const club = clubs.find((c) => c.account.application.adviserEmail === email);
    void recordAuditLog({
      actor: email,
      actorRole: "club_officer",
      console: "Club Console",
      clubId: club?.account.officialClubId || club?.account.application.appId || null,
      clubName: club?.account.application.clubName || null,
      action: "LOGOUT",
      targetType: "session",
      result: "success",
      summary: `Club officer "${email}" signed out.`,
      details: {},
    });
    setConfirmLogout(false);
    writeSessionEmail(null);
    setSessionEmail(null);
    setRoute("overview");
  }, [clubs, sessionEmail, toast]);

  const handleUpdateClub = useCallback(
    (updatedClub: Club, nextSessionEmail?: string) => {
      const targetEmail = nextSessionEmail ?? sessionEmail;
      const nextClubs = saveClubRecord(
        updatedClub,
        targetEmail,
        (m) => toast(m, true),
        sessionEmail
      );
      setClubs(nextClubs);
      if (nextSessionEmail) setSessionEmail(nextSessionEmail);
    },
    [sessionEmail, toast]
  );

  if (!ready) {
    // Must match the server render exactly (no session info on the server).
    return <div id="app"><ScreenLoader /></div>;
  }
  if (!booted) {
    return sessionEmail ? <ConsoleSkeleton /> : <div id="app"><ScreenLoader /></div>;
  }

  if (!sessionEmail) {
    if (!showAuth) {
      return (
        <div className="view-enter" style={{ minHeight: "100vh" }}>
          <CampusEventsBoard
            clubs={clubs}
            announcements={announcements}
            viewerRole="guest"
            standalone
            backLabel="Club Sign In"
            onBackClick={() => setShowAuth(true)}
            onAnnouncementsChange={setAnnouncements}
          />
        </div>
      );
    }
    return (
      <div id="app">
        <LandingView
          clubs={clubs}
          onSignIn={(email) => {
            setShowAuth(false);
            handleSignIn(email);
          }}
          onRegister={(newClub, email) => {
            setShowAuth(false);
            handleRegister(newClub, email);
          }}
        />
      </div>
    );
  }

  const activeClub =
    clubs.find((c) => c.account.application.adviserEmail === sessionEmail) || null;

  if (!activeClub) {
    return (
      <div id="app">
        <LandingView
          clubs={clubs}
          onSignIn={handleSignIn}
          onRegister={handleRegister}
        />
      </div>
    );
  }

  if (activeClub.account.status !== "approved") {
    return (
      <div id="app">
        <PendingShellView
          club={activeClub}
          clubs={clubs}
          onLogout={handleLogout}
          onResubmit={(updated, newEmail) => handleUpdateClub(updated, newEmail)}
        />
        <ConfirmModal
          open={confirmLogout}
          title="Log out of Club Console?"
          message="You will be returned to the public campus bulletin board. Any unsaved changes in open forms will be lost."
          confirmLabel="Log out"
          cancelLabel="Stay signed in"
          onConfirm={performLogout}
          onCancel={() => setConfirmLogout(false)}
        />
      </div>
    );
  }

  const suspended = isSuspended(activeClub, standing);
  const brandTitle = activeClub.branding?.title || "Club Console";
  const brandSub =
    activeClub.branding?.sub || activeClub.account.application.clubName;

  return (
    <div id="app">
      <div className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_SRC} alt="Logo" />
          </div>
          <div className="brand-text">
            <div className="name">{brandTitle}</div>
            <div className="sub">{brandSub}</div>
          </div>
        </div>

        {NAV_ITEMS.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`nav-item${route === n.id ? " active" : ""}`}
            onClick={() => setRoute(n.id)}
          >
            <span>{n.icon}</span>
            <span>{n.label}</span>
          </button>
        ))}

        <div className="nav-status">
          <span className={`status-pill ${suspended ? "rejected" : "approved"}`}>
            {suspended ? "Suspended" : "Approved"}
          </span>
          <div style={{ marginTop: "8px" }}>
            Club ID:{" "}
            <span className="mono">{activeClub.account.officialClubId}</span>
          </div>
          <button
            type="button"
            className="btn ghost small"
            id="logoutBtn"
            style={{ width: "100%", marginTop: "10px" }}
            onClick={handleLogout}
          >
            Log out
          </button>
        </div>
      </div>

      <main id="main">
        <div key={route} className="route-bar" aria-hidden="true" />
        <div key={`view-${route}`} className="view-enter">
        {suspended && (
          <div
            className="card"
            style={{
              borderColor: "var(--bad)",
              background: "var(--bad-bg)",
              color: "var(--bad)",
              marginBottom: "16px",
            }}
          >
            <b>This club is suspended by the registrar.</b> You can view your
            records, but new events can&apos;t be submitted until the registrar
            reactivates the club.
          </div>
        )}

        {route === "overview" && <OverviewView club={activeClub} />}
        {route === "settings" && (
          <SettingsView club={activeClub} onUpdateClub={handleUpdateClub} />
        )}
        {route === "events" && (
          <EventsView
            club={activeClub}
            allClubs={clubs}
            announcements={announcements}
            suspended={suspended}
            onUpdateClub={handleUpdateClub}
            onAnnouncementsChange={setAnnouncements}
          />
        )}
        {route === "calendar" && (
          <CalendarView club={activeClub} allClubs={clubs} />
        )}
        {route === "reports" && <ReportsView club={activeClub} />}
        {route === "profile" && (
          <ProfileView
            club={activeClub}
            onClearRecords={() => {
              const memberCount = activeClub.members.length;
              const eventCount = activeClub.events.length;
              handleUpdateClub({ ...activeClub, members: [], events: [] });
              setRoute("overview");
              void recordAuditLog({
                actor: activeClub.account.application.adviserEmail,
                actorRole: "club_officer",
                console: "Club Console",
                clubId:
                  activeClub.account.officialClubId ||
                  activeClub.account.application.appId,
                clubName: activeClub.account.application.clubName,
                action: "PROFILE_DATA_RESET",
                targetType: "profile",
                targetId:
                  activeClub.account.officialClubId ||
                  activeClub.account.application.appId,
                result: "success",
                summary: `Cleared ${memberCount} members and ${eventCount} events for "${activeClub.account.application.clubName}".`,
                details: { clearedMembers: memberCount, clearedEvents: eventCount },
              });
            }}
          />
        )}
        </div>
      </main>
      <ConfirmModal
        open={confirmLogout}
        title="Log out of Club Console?"
        message="You will be returned to the public campus bulletin board. Any unsaved changes in open forms will be lost."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        onConfirm={performLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
}

export function ClubConsole() {
  return (
    <ToastProvider>
      <ClubConsoleInner />
    </ToastProvider>
  );
}

"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  isSuspended,
  readSessionEmail,
  Store,
} from "@/lib/store";
import { Announcement, Club } from "@/types/club";
import { CampusEventsBoard } from "@/components/CampusEventsBoard";
import { ScreenLoader } from "@/components/Loading";
import { ToastProvider } from "@/components/ToastProvider";

const emptySubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function ExternalEventsInner() {
  const ready = useIsClient();
  const [clubs, setClubs] = useState<Club[]>(() => Store.read().clubs);
  const [standing, setStanding] = useState<Record<string, string>>(
    () => Store.read().standing
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    () => Store.read().announcements || []
  );
  const [sessionEmail] = useState<string | null>(() => readSessionEmail());

  useEffect(() => {
    return Store.subscribe(() => {
      const db = Store.read();
      setClubs(db.clubs);
      setStanding(db.standing);
      setAnnouncements(db.announcements || []);
    });
  }, []);

  if (!ready) {
    return <ScreenLoader label="Loading campus events…" />;
  }

  const activeClub = sessionEmail
    ? clubs.find(
        (c) =>
          c.account.application.adviserEmail === sessionEmail &&
          c.account.status === "approved"
      ) || null
    : null;
  const suspended = isSuspended(activeClub, standing);

  return (
    <div className="view-enter" style={{ minHeight: "100vh" }}>
      <CampusEventsBoard
        clubs={clubs}
        announcements={announcements}
        viewerRole={activeClub ? "club" : "guest"}
        activeClub={activeClub}
        suspended={suspended}
        standalone
        backHref="/"
        backLabel={activeClub ? "Club Console" : "Club Sign In"}
        onAnnouncementsChange={setAnnouncements}
      />
    </div>
  );
}

export function ExternalEventsPage() {
  return (
    <ToastProvider>
      <ExternalEventsInner />
    </ToastProvider>
  );
}

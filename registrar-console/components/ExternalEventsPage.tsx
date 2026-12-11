"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { loadRegistrarState } from "@/lib/registrarStore";
import { Store } from "@/lib/store";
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
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    () => Store.read().announcements || []
  );
  const [isAdmin] = useState<boolean>(() => loadRegistrarState().auth.loggedIn);

  useEffect(() => {
    return Store.subscribe(() => {
      const db = Store.read();
      setClubs(db.clubs);
      setAnnouncements(db.announcements || []);
    });
  }, []);

  if (!ready) {
    return <ScreenLoader label="Loading campus events…" />;
  }

  return (
    <div className="view-enter" style={{ minHeight: "100vh" }}>
      <CampusEventsBoard
        clubs={clubs}
        announcements={announcements}
        viewerRole={isAdmin ? "admin" : "guest"}
        standalone
        backHref="/"
        backLabel={isAdmin ? "Registrar Console" : "Staff Sign In"}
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

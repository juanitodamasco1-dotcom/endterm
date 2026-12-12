import { SESSION_KEY, STORE_KEY } from "@/lib/constants";
import { getDefaultAnnouncements } from "@/lib/defaultAnnouncements";
import { getDefaultClubs } from "@/lib/defaultClubs";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { Announcement, Club, SharedDb } from "@/types/club";

const LEGACY_KEYS = [
  "campus_shared_v1",
  "campus_shared_v2",
  "campus_admin_state_v4",
  "campus_club_session_v5",
];

type CampusRecordRow = {
  kind: "club" | "announcement" | "standing";
  id: string;
  data: unknown;
};

let clearedLegacy = false;
function clearLegacyOnce() {
  if (clearedLegacy || typeof window === "undefined") return;
  clearedLegacy = true;
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

const listeners = new Set<() => void>();
let remoteSynced = false;
let syncInFlight: Promise<void> | null = null;
let realtimeStarted = false;
let lastSnapshot: SharedDb | null = null;

function notifyListeners() {
  listeners.forEach((cb) => cb());
}

function readLocalCache(): SharedDb {
  clearLegacyOnce();
  if (typeof window === "undefined") {
    return {
      clubs: getDefaultClubs(),
      standing: {},
      announcements: getDefaultAnnouncements(),
    };
  }
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SharedDb;
      if (parsed && Array.isArray(parsed.clubs) && parsed.clubs.length > 0) {
        parsed.standing = parsed.standing || {};
        if (!Array.isArray(parsed.announcements)) {
          parsed.announcements = getDefaultAnnouncements();
          try {
            localStorage.setItem(STORE_KEY, JSON.stringify(parsed));
          } catch {
            // ignore storage errors
          }
        }
        return parsed;
      }
    }
  } catch {
    // ignore parse errors
  }
  const db: SharedDb = {
    clubs: getDefaultClubs(),
    standing: {},
    announcements: getDefaultAnnouncements(),
  };
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage errors
  }
  return db;
}

function writeLocalCache(db: SharedDb, onError?: (msg: string) => void) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    onError?.("Couldn't save — your browser storage may be full or blocked.");
  }
}

function toRecordRows(db: SharedDb): CampusRecordRow[] {
  const rows: CampusRecordRow[] = [];
  for (const club of db.clubs) {
    rows.push({ kind: "club", id: club.account.application.appId, data: club });
  }
  for (const ann of db.announcements || []) {
    rows.push({ kind: "announcement", id: ann.id, data: ann });
  }
  for (const [clubId, value] of Object.entries(db.standing || {})) {
    rows.push({ kind: "standing", id: clubId, data: { clubId, value } });
  }
  return rows;
}

async function pushChangedRows(prev: SharedDb | null, next: SharedDb) {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const prevRows = prev ? toRecordRows(prev) : [];
  const nextRows = toRecordRows(next);

  const prevMap = new Map<string, string>();
  for (const r of prevRows) {
    prevMap.set(`${r.kind}:${r.id}`, JSON.stringify(r.data));
  }

  const nextMap = new Map<string, CampusRecordRow>();
  const toUpsert: CampusRecordRow[] = [];
  for (const r of nextRows) {
    const key = `${r.kind}:${r.id}`;
    nextMap.set(key, r);
    if (prevMap.get(key) !== JSON.stringify(r.data)) {
      toUpsert.push(r);
    }
  }

  const toDelete: { kind: string; id: string }[] = [];
  for (const r of prevRows) {
    const key = `${r.kind}:${r.id}`;
    if (!nextMap.has(key)) {
      toDelete.push({ kind: r.kind, id: r.id });
    }
  }

  if (toUpsert.length > 0) {
    await supabase
      .from("campus_records")
      .upsert(toUpsert, { onConflict: "kind,id" });
  }

  for (const del of toDelete) {
    await supabase
      .from("campus_records")
      .delete()
      .eq("kind", del.kind)
      .eq("id", del.id);
  }
}

async function syncFromRemote(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from("campus_records")
        .select("kind, id, data")
        .in("kind", ["club", "announcement", "standing"]);

      if (error || !data) return;

      const local = readLocalCache();

      if (data.length === 0) {
        // First sync on empty remote: seed Supabase with local cache
        const seedRows = toRecordRows(local);
        if (seedRows.length > 0) {
          await supabase
            .from("campus_records")
            .upsert(seedRows, { onConflict: "kind,id" });
        }
        lastSnapshot = structuredClone(local);
        remoteSynced = true;
        return;
      }

      const remoteClubs: Club[] = [];
      const remoteAnnouncements: Announcement[] = [];
      const remoteStanding: SharedDb["standing"] = {};

      for (const row of data as CampusRecordRow[]) {
        if (row.kind === "club" && row.data) {
          remoteClubs.push(row.data as Club);
        } else if (row.kind === "announcement" && row.data) {
          remoteAnnouncements.push(row.data as Announcement);
        } else if (row.kind === "standing" && row.data) {
          const s = row.data as {
            clubId?: string;
            value?: SharedDb["standing"][string];
          };
          if (s.clubId && s.value) {
            remoteStanding[s.clubId] = s.value;
          }
        }
      }

      // On first sync, upload any local-only clubs/events/announcements/standing
      const toUpload: CampusRecordRow[] = [];
      if (!remoteSynced) {
        const remoteByAppId = new Map(
          remoteClubs.map((c) => [c.account.application.appId, c])
        );
        for (const c of local.clubs) {
          const appId = c.account.application.appId;
          const existingRemote = remoteByAppId.get(appId);
          if (!existingRemote) {
            remoteClubs.push(c);
            toUpload.push({ kind: "club", id: appId, data: c });
          } else {
            const remoteEvIds = new Set(
              (existingRemote.events || []).map((ev) => ev.id)
            );
            const missingLocalEvents = (c.events || []).filter(
              (ev) => !remoteEvIds.has(ev.id)
            );
            if (missingLocalEvents.length > 0) {
              existingRemote.events = [
                ...(existingRemote.events || []),
                ...missingLocalEvents,
              ];
              toUpload.push({ kind: "club", id: appId, data: existingRemote });
            }
          }
        }

        const remoteAnnIds = new Set(remoteAnnouncements.map((a) => a.id));
        for (const a of local.announcements || []) {
          if (!remoteAnnIds.has(a.id)) {
            remoteAnnouncements.push(a);
            toUpload.push({ kind: "announcement", id: a.id, data: a });
          }
        }

        for (const [clubId, val] of Object.entries(local.standing || {})) {
          if (!remoteStanding[clubId]) {
            remoteStanding[clubId] = val;
            toUpload.push({
              kind: "standing",
              id: clubId,
              data: { clubId, value: val },
            });
          }
        }

        if (toUpload.length > 0) {
          await supabase
            .from("campus_records")
            .upsert(toUpload, { onConflict: "kind,id" });
        }
      }

      const merged: SharedDb = {
        clubs: remoteClubs.length > 0 ? remoteClubs : local.clubs,
        announcements:
          remoteAnnouncements.length > 0
            ? remoteAnnouncements
            : local.announcements,
        standing: remoteStanding,
      };

      const changed = JSON.stringify(merged) !== JSON.stringify(local);
      lastSnapshot = structuredClone(merged);
      remoteSynced = true;

      if (changed) {
        writeLocalCache(merged);
        notifyListeners();
      }
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

function ensureRealtime() {
  if (realtimeStarted || typeof window === "undefined") return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  realtimeStarted = true;

  void syncFromRemote();

  supabase
    .channel("campus_records_sync")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "campus_records" },
      () => {
        void syncFromRemote();
      }
    )
    .subscribe();
}

export const Store = {
  read(): SharedDb {
    const db = readLocalCache();
    if (!lastSnapshot && typeof window !== "undefined") {
      lastSnapshot = structuredClone(db);
    }
    return db;
  },

  write(db: SharedDb, onError?: (msg: string) => void) {
    if (typeof window === "undefined") return;
    const prev = lastSnapshot ?? readLocalCache();
    writeLocalCache(db, onError);
    lastSnapshot = structuredClone(db);
    notifyListeners();
    void pushChangedRows(prev, db);
  },

  update(fn: (db: SharedDb) => void, onError?: (msg: string) => void): SharedDb {
    const db = Store.read();
    fn(db);
    Store.write(db, onError);
    return db;
  },

  subscribe(cb: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    listeners.add(cb);
    ensureRealtime();

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY) cb();
    };
    const onFocus = () => {
      void syncFromRemote();
      cb();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncFromRemote();
      }
    };
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncFromRemote();
      }
    }, 6000);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      listeners.delete(cb);
      clearInterval(poll);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  },
};

export function readSessionEmail(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(SESSION_KEY) || null;
  } catch {
    return null;
  }
}

export function writeSessionEmail(email: string | null) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SESSION_KEY, email || "");
  } catch {
    // ignore
  }
}

export function isSuspended(club: Club | null, standing?: Record<string, string>): boolean {
  const id = club?.account?.officialClubId;
  if (!id) return false;
  const map = standing ?? Store.read().standing ?? {};
  return map[id] === "suspended";
}

export function saveClubRecord(
  mine: Club,
  sessionEmail: string | null,
  onError?: (msg: string) => void,
  previousEmail?: string | null
): Club[] {
  writeSessionEmail(sessionEmail);
  const updated = Store.update((db) => {
    const key = mine.account.application.adviserEmail;
    const prevKey = previousEmail || key;
    const idx = db.clubs.findIndex(
      (c) =>
        c.account.application.adviserEmail === prevKey ||
        c.account.application.adviserEmail === key
    );
    if (idx === -1) {
      db.clubs.push(mine);
      return;
    }
    const f = db.clubs[idx];
    const clonedMine: Club = JSON.parse(JSON.stringify(mine));
    if (
      f.account.application.appId === clonedMine.account.application.appId &&
      f.account.status !== "pending" &&
      clonedMine.account.status === "pending"
    ) {
      clonedMine.account = {
        ...clonedMine.account,
        status: f.account.status,
        officialClubId: f.account.officialClubId,
        approvedAt: f.account.approvedAt,
        rejectionReason: f.account.rejectionReason,
      };
    }
    (clonedMine.events || []).forEach((ev) => {
      const fe = (f.events || []).find((x) => x.id === ev.id);
      const lt = ev.review ? ev.review.decidedAt || ev.review.submittedAt || "" : "";
      if (fe?.review?.decidedAt && fe.review.decidedAt > lt) {
        ev.review = fe.review;
      }
    });
    db.clubs[idx] = clonedMine;
  }, onError);
  return updated.clubs;
}


export function saveAnnouncement(
  ann: Announcement,
  onError?: (msg: string) => void
): Announcement[] {
  const updated = Store.update((db) => {
    const list = Array.isArray(db.announcements)
      ? db.announcements.slice()
      : getDefaultAnnouncements();
    const idx = list.findIndex((x) => x.id === ann.id);
    if (idx === -1) {
      list.unshift(ann);
    } else {
      list[idx] = ann;
    }
    db.announcements = list;
  }, onError);
  return updated.announcements || [];
}

export function removeAnnouncement(
  id: string,
  onError?: (msg: string) => void
): Announcement[] {
  const updated = Store.update((db) => {
    db.announcements = (db.announcements || []).filter((x) => x.id !== id);
  }, onError);
  return updated.announcements || [];
}

export function toggleAnnouncementPin(
  id: string,
  onError?: (msg: string) => void
): Announcement[] {
  const updated = Store.update((db) => {
    db.announcements = (db.announcements || []).map((x) =>
      x.id === id ? { ...x, pinned: !x.pinned } : x
    );
  }, onError);
  return updated.announcements || [];
}

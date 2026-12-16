import { pendingSnapshot } from "@/lib/pendingSnapshot";
import { PendingWrites } from "@/lib/pendingWrites";
import { SESSION_KEY, STORE_KEY } from "@/lib/constants";
import { getDefaultAnnouncements } from "@/lib/defaultAnnouncements";
import { getDefaultClubs } from "@/lib/defaultClubs";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { fromRows, rowKey, TABLES, TableName, TableRows, toRows } from "@/lib/tables";
import { Announcement, Club, SharedDb } from "@/types/club";

const LEGACY_KEYS = [
  "campus_shared_v1",
  "campus_shared_v2",
  "campus_admin_state_v4",
  "campus_club_session_v5",
];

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
let writeQueue: Promise<void> = Promise.resolve();
let writeCount = 0;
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
      if (parsed && Array.isArray(parsed.clubs)) {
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

const SAVE_ERROR = "Changes are saved on this browser and waiting to sync. Reconnect or sign in again, then retry.";
const pending = new PendingWrites<SharedDb>(STORE_KEY + ":pending:",
  ({ before, after }) => pushChangedRows(before, after));


function enqueue(task: () => Promise<void>, onError?: (msg: string) => void) {
  writeCount++;
  writeQueue = writeQueue.then(task).catch((e) => {
    console.error("Database write failed", e);
    onError?.(SAVE_ERROR);
  });
}

function check({ error }: { error: unknown }) {
  if (error) throw error;
}

async function pushChangedRows(prev: SharedDb | null, next: SharedDb) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Database unavailable");

  const before: TableRows = prev
    ? toRows(prev)
    : { clubs: [], club_members: [], club_events: [], announcements: [] };
  const after = toRows(next);

  // Passwords for new sign-ups must be saved before their club row exists.
  const known = new Set(before.clubs.map((r) => r.adviser_email));
  for (const club of next.clubs) {
    const email = club.account.application.adviserEmail;
    if (process.env.NEXT_PUBLIC_EMAIL_ENABLED !== "true" && email && club.passwordHash && !known.has(email)) {
      check(
        await supabase.rpc("register_club_password", {
          p_email: email,
          p_hash: club.passwordHash,
        })
      );
    }
  }

  // Parents (clubs) come first in TABLES, so inserts satisfy the foreign keys.
  const tables = Object.keys(TABLES) as TableName[];
  for (const table of tables) {
    const old = new Map(before[table].map((r) => [rowKey(table, r), JSON.stringify(r)]));
    const changed = after[table]
      .filter((r) => old.get(rowKey(table, r)) !== JSON.stringify(r))
      .map((r) => ({ ...r, updated_at: new Date().toISOString() }));
    if (changed.length > 0) {
      check(await supabase.from(table).upsert(changed, { onConflict: TABLES[table].join(",") }));
    }
  }

  for (const table of [...tables].reverse()) {
    const kept = new Set(after[table].map((r) => rowKey(table, r)));
    for (const row of before[table]) {
      if (kept.has(rowKey(table, row))) continue;
      let query = supabase.from(table).delete();
      for (const column of TABLES[table]) query = query.eq(column, row[column]);
      check(await query);
    }
  }
}

async function fetchRows(): Promise<TableRows | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const rows: TableRows = { clubs: [], club_members: [], club_events: [], announcements: [] };
  const PAGE = 1000; // Supabase returns at most this many rows per request
  for (const table of Object.keys(TABLES) as TableName[]) {
    for (let from = 0; ; from += PAGE) {
      let query = supabase.from(table).select("*");
      for (const column of TABLES[table]) query = query.order(column);
      const { data, error } = await query.range(from, from + PAGE - 1);
      if (error || !data) return null;
      rows[table].push(...data);
      if (data.length < PAGE) break;
    }
  }
  return rows;
}

async function syncFromRemote(): Promise<void> {
  if (!getSupabaseClient()) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      // Don't read while our own writes are still on their way.
      await writeQueue;
      try { await pending.flush(); } catch { return; }
      if (pending.entries().length) return;
      const writesBefore = writeCount;
      const rows = await fetchRows();
      if (!rows || writeCount !== writesBefore || pending.entries().length) return;

      const local = readLocalCache();

      if (process.env.NEXT_PUBLIC_EMAIL_ENABLED !== "true" &&
          Object.values(rows).every((list) => list.length === 0)) {
        // Preserve optional demo seeding only in the legacy local-auth mode.
        // An empty production response is authoritative, including after deletions.
        if (!remoteSynced) {
          remoteSynced = true;
          lastSnapshot = structuredClone(local);
          enqueue(() => pushChangedRows(null, local));
        }
        return;
      }

      const remote: SharedDb = fromRows(rows);
      const changed = JSON.stringify(remote) !== JSON.stringify(local);
      lastSnapshot = structuredClone(remote);
      remoteSynced = true;

      if (changed) {
        writeLocalCache(remote);
        notifyListeners();
      }
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export async function checkClubPassword(club: Club, hash: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return hash === club.passwordHash;
  await writeQueue;
  const { data, error } = await supabase.rpc("check_club_login", {
    p_email: club.account.application.adviserEmail,
    p_hash: hash,
  });
  if (error) console.error("Sign-in check failed", error);
  return data === true;
}

function ensureRealtime() {
  if (typeof window === "undefined") return;
  if (realtimeStarted) {
    void syncFromRemote();
    return;
  }
  const supabase = getSupabaseClient();
  if (!supabase) return;
  realtimeStarted = true;

  void syncFromRemote();

  if (!window.location.pathname.startsWith("/events")) return;
  const channel = supabase.channel("campus_tables_sync");
  for (const table of Object.keys(TABLES)) {
    channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
      void syncFromRemote();
    });
  }
  channel.subscribe();
}

export const Store = {
  async refresh() {
    if (!getSupabaseClient()) throw new Error("Database connection is unavailable.");
    await syncInFlight;
    await writeQueue;
    await pending.flush(true);
    if (pending.entries().length) throw new Error("Finish syncing pending saves before refreshing.");
    const generation = writeCount;
    const rows = await fetchRows();
    if (!rows) throw new Error("Could not load new data. Check your connection and sign-in.");
    if (generation !== writeCount || pending.entries().length) {
      throw new Error("A save is in progress. Try refreshing again when it finishes.");
    }
    const remote = fromRows(rows);
    writeLocalCache(remote);
    lastSnapshot = structuredClone(remote);
    remoteSynced = true;
    notifyListeners();
    window.dispatchEvent(new Event("console-data-refreshed"));
  },
  pendingCount() { return pending.entries().length; },
  async retryPending() {
    await pending.flush(true);
    await syncFromRemote();
  },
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
    const next = structuredClone(db);
    try {
      pending.add(pendingSnapshot(prev, next));
    } catch {
      onError?.("Cannot save recovery data. Free browser storage before trying again.");
      return;
    }
    writeLocalCache(db, onError);
    lastSnapshot = structuredClone(db);
    notifyListeners();
    enqueue(() => pending.flush(), onError);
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
    window.addEventListener("online", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      listeners.delete(cb);
      clearInterval(poll);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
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
  const newEmail = mine.account.application.adviserEmail;
  const supabase = getSupabaseClient();
  if (supabase && previousEmail && previousEmail !== newEmail) {
    // Queued ahead of the club rows, while the old club still exists.
    enqueue(async () => {
      check(await supabase.rpc("move_club_password", { p_old: previousEmail, p_new: newEmail }));
    }, onError);
  }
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

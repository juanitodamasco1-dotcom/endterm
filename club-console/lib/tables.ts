// Converts between the app's SharedDb shape and the Supabase tables.
// Columns are the source of truth; `data` holds the fields that have no column.
import { Announcement, Club, ClubEvent, Member, SharedDb } from "@/types/club";

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const TABLES = {
  clubs: ["adviser_email"],
  club_members: ["club_email", "id"],
  club_events: ["club_email", "id"],
  announcements: ["id"],
} as const;

export type TableName = keyof typeof TABLES;
export type TableRows = Record<TableName, Row[]>;

const time = (v?: string | null) => (v ? new Date(v).toISOString() : null);
const fullName = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ");

export function rowKey(table: TableName, row: Row): string {
  return JSON.stringify(TABLES[table].map((c) => row[c]));
}

export function toRows(db: SharedDb): TableRows {
  const out: TableRows = { clubs: [], club_members: [], club_events: [], announcements: [] };
  const seen = new Set<string>();
  const add = (table: TableName, row: Row) => {
    const key = table + rowKey(table, row);
    if (seen.has(key)) return;
    seen.add(key);
    out[table].push(row);
  };

  for (const club of db.clubs) {
    const acc = club.account;
    const ap = acc.application;
    const email = ap.adviserEmail;
    if (!email || seen.has("clubs" + JSON.stringify([email]))) continue;
    const officialId = acc.officialClubId;

    add("clubs", {
      adviser_email: email,
      official_club_id: officialId,
      club_name: ap.clubName || "",
      category: ap.category || "Academic",
      status: acc.status,
      standing: officialId && db.standing?.[officialId] === "suspended" ? "suspended" : "active",
      adviser_name: fullName(ap.adviserFirstName, ap.adviserMiddleName, ap.adviserLastName, ap.adviserExtName),
      description: ap.description || "",
      rejection_reason: acc.rejectionReason ?? null,
      submitted_at: time(ap.submittedAt),
      approved_at: time(acc.approvedAt),
      data: { account: acc, ...(club.branding ? { branding: club.branding } : {}) },
    });

    (club.members || []).forEach((m, position) =>
      add("club_members", {
        id: m.id,
        club_email: email,
        club_name: ap.clubName || "",
        full_name: fullName(m.firstName, m.middleName, m.lastName, m.extName),
        email: m.email || "",
        program: m.program || "",
        year_level: m.year || "",
        role: m.role || "Member",
        joined_at: m.joinedAt || "",
        data: { ...m, position },
      })
    );

    (club.events || []).forEach((ev, position) =>
      add("club_events", {
        id: ev.id,
        club_email: email,
        club_name: ap.clubName || "",
        name: ev.name || "",
        category: ev.category || "Academic",
        description: ev.description || "",
        event_date: ev.date || "",
        start_time: ev.startTime || "",
        end_time: ev.endTime || "",
        venue: ev.venue || "",
        target_participants: ev.targetParticipants == null ? null : Math.round(ev.targetParticipants),
        status: ev.status || "auto",
        review_status: ev.review?.status || "draft",
        review_note: ev.review?.note || "",
        submitted_at: time(ev.review?.submittedAt),
        decided_at: time(ev.review?.decidedAt),
        data: { ...ev, position },
      })
    );
  }

  for (const a of db.announcements || []) {
    add("announcements", {
      id: a.id,
      author_type: a.authorType,
      club_id: a.clubId,
      author_name: a.authorName || "",
      category: a.category || "Academic",
      title: a.title || "",
      body: a.body || "",
      event_date: a.date || "",
      start_time: a.startTime || "",
      end_time: a.endTime || "",
      venue: a.venue || "",
      pinned: !!a.pinned,
      created_at: time(a.createdAt) || new Date(0).toISOString(),
      data: a,
    });
  }

  return out;
}

const byPosition = (a: Row, b: Row) =>
  (a.data?.position ?? Number.MAX_SAFE_INTEGER) - (b.data?.position ?? Number.MAX_SAFE_INTEGER) ||
  String(a.id).localeCompare(String(b.id));

function toMember(r: Row): Member {
  const d: Row = { ...(r.data || {}) };
  delete d.position;
  return {
    firstName: r.full_name, middleName: "", lastName: "", extName: "",
    ...d,
    id: r.id,
    email: r.email,
    program: r.program,
    year: r.year_level,
    role: r.role,
    joinedAt: r.joined_at,
  } as Member;
}

function toEvent(r: Row): ClubEvent {
  const d: Row = { ...(r.data || {}) };
  delete d.position;
  const ev = {
    photos: [], collaborators: [], externalPartners: [],
    ...d,
    id: r.id,
    name: r.name,
    category: r.category,
    description: r.description,
    date: r.event_date,
    startTime: r.start_time,
    endTime: r.end_time,
    venue: r.venue,
    targetParticipants: r.target_participants,
    status: r.status,
  } as unknown as ClubEvent;
  if (d.review || r.review_status !== "draft") {
    ev.review = {
      ...(d.review || {}),
      status: r.review_status,
      ...(r.review_note || d.review?.note !== undefined ? { note: r.review_note } : {}),
      ...(r.submitted_at ? { submittedAt: time(r.submitted_at)! } : {}),
      ...(r.decided_at ? { decidedAt: time(r.decided_at)! } : {}),
    };
  }
  return ev;
}

export function fromRows(rows: TableRows): Required<SharedDb> {
  const standing: SharedDb["standing"] = {};
  const clubs: Club[] = [...rows.clubs]
    .sort((a, b) => String(a.adviser_email).localeCompare(String(b.adviser_email)))
    .map((c) => {
      const email = c.adviser_email;
      if (c.official_club_id && c.standing === "suspended") standing[c.official_club_id] = "suspended";
      const acc = c.data?.account || {};
      const ap = acc.application || {};
      const mine = (r: Row) => r.club_email === email;
      return {
        passwordHash: "", // never downloaded; sign-in is checked in the database
        ...(c.data?.branding ? { branding: c.data.branding } : {}),
        account: {
          lastAppCode: null,
          lastApprovalCode: null,
          ...acc,
          status: c.status,
          officialClubId: c.official_club_id,
          approvedAt: time(c.approved_at),
          rejectionReason: c.rejection_reason,
          application: {
            appId: email,
            adviserFirstName: c.adviser_name, adviserMiddleName: "",
            adviserLastName: "", adviserExtName: "",
            accreditationPhotos: [], accreditationProof: null,
            ...ap,
            clubName: c.club_name,
            category: c.category,
            description: c.description,
            adviserEmail: email,
            submittedAt: time(c.submitted_at) || "",
          },
        },
        members: rows.club_members.filter(mine).sort(byPosition).map(toMember),
        events: rows.club_events.filter(mine).sort(byPosition).map(toEvent),
      } as Club;
    });

  const announcements: Announcement[] = [...rows.announcements]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((r) => ({
      photos: [], collaborators: [],
      ...(r.data || {}),
      id: r.id,
      authorType: r.author_type,
      clubId: r.club_id,
      authorName: r.author_name,
      category: r.category,
      title: r.title,
      body: r.body,
      date: r.event_date,
      startTime: r.start_time,
      endTime: r.end_time,
      venue: r.venue,
      pinned: r.pinned,
      createdAt: time(r.created_at)!,
    }));

  return { clubs, announcements, standing };
}

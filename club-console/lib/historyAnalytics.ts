export const HISTORY_DATASET_ID = "synthetic-club-history-2022-2026-v1";
export type HistoryBucket = {
  month: string; clubId: string; events: number; completed: number; cancelled: number;
  target: number; attendance: number; issues: number; resolved: number;
  transactions: number; logs: number; approvals: number;
};
export type HistoryClub = { id: string; name: string; category: string; members: number };
export type HistoryAnalytics = {
  id: string; synthetic: true; from: string; through: string;
  clubs: HistoryClub[]; buckets: HistoryBucket[];
};
type Row = Record<string, unknown>;
function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error("Invalid sample history");
  return value.filter((row): row is Row => !!row && typeof row === "object" && row.is_synthetic === true && row.dataset_id === HISTORY_DATASET_ID);
}
const text = (value: unknown) => typeof value === "string" ? value : "";
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

/** Return aggregate sample statistics only, never account or audit payloads. */
export function summarizeHistory(value: unknown): HistoryAnalytics {
  const data = value as Row;
  if (!data || data.is_synthetic !== true) throw new Error("Sample history is not labelled");
  const coverage = data.coverage as Row;
  if (!coverage || !/^\d{4}-\d{2}-\d{2}$/.test(text(coverage.from)) || !/^\d{4}-\d{2}-\d{2}$/.test(text(coverage.through))) throw new Error("Invalid history dates");
  const clubs = new Map<string, HistoryClub>();
  for (const row of rows(data.club_records)) {
    const id = text(row.club_id);
    if (id) clubs.set(id, { id, name: text(row.club_name), category: text(row.category), members: 0 });
  }
  for (const row of rows(data.member_records)) {
    const club = clubs.get(text(row.club_id));
    if (club) club.members++;
  }
  const buckets = new Map<string, HistoryBucket>();
  function bucket(row: Row, field: string) {
    const month = text(row[field]).slice(0, 7), clubId = text(row.club_id);
    if (!/^\d{4}-\d{2}$/.test(month) || !clubs.has(clubId)) return null;
    const key = month + ":" + clubId;
    if (!buckets.has(key)) buckets.set(key, { month, clubId, events: 0, completed: 0, cancelled: 0, target: 0, attendance: 0, issues: 0, resolved: 0, transactions: 0, logs: 0, approvals: 0 });
    return buckets.get(key)!;
  }
  for (const row of rows(data.events)) {
    const b = bucket(row, "event_date"); if (!b) continue;
    b.events++; b.completed += row.status === "completed" ? 1 : 0;
    b.cancelled += row.status === "cancelled" ? 1 : 0;
    b.target += number(row.target_participants); b.attendance += number(row.actual_attendance);
  }
  for (const row of rows(data.issues)) {
    const b = bucket(row, "reported_at"); if (b) b.issues++;
    if (row.status === "resolved") { const resolved = bucket(row, "resolved_at"); if (resolved) resolved.resolved++; }
  }
  for (const row of rows(data.workflow_transactions)) { const b = bucket(row, "occurred_at"); if (b) b.transactions++; }
  for (const row of rows(data.audit_logs)) { const b = bucket(row, "created_at"); if (b) b.logs++; }
  for (const row of rows(data.club_records)) { const b = bucket(row, "approved_at"); if (b) b.approvals++; }
  return { id: HISTORY_DATASET_ID, synthetic: true, from: text(coverage.from), through: text(coverage.through), clubs: [...clubs.values()], buckets: [...buckets.values()].sort((a,b) => a.month.localeCompare(b.month) || a.clubId.localeCompare(b.clubId)) };
}

export function selectHistory(data: HistoryAnalytics, from: string, through: string, clubId = "", category = "") {
  const clubs = data.clubs.filter(club => (!clubId || club.id === clubId) && (!category || club.category === category));
  const ids = new Set(clubs.map(club => club.id));
  const validRange = /^\d{4}-(0[1-9]|1[0-2])$/.test(from) && /^\d{4}-(0[1-9]|1[0-2])$/.test(through) && from <= through;
  const buckets = validRange ? data.buckets.filter(row => row.month >= from && row.month <= through && ids.has(row.clubId)) : [];
  const totals = buckets.reduce((sum, row) => {
    for (const key of ["events", "completed", "cancelled", "target", "attendance", "issues", "resolved", "transactions", "logs", "approvals"] as const) sum[key] += row[key];
    return sum;
  }, { events: 0, completed: 0, cancelled: 0, target: 0, attendance: 0, issues: 0, resolved: 0, transactions: 0, logs: 0, approvals: 0 });
  return { clubs, buckets, totals };
}

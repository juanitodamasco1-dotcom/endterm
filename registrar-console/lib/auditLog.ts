import { getSupabaseClient } from "@/lib/supabaseClient";

export type ActorRole = "club_officer" | "club_admin" | "registrar" | "superadmin";
export type ConsoleSource = "Club Console" | "Registrar Console";
export type LogResult = "success" | "failed";

export interface AuditLogEntry {
  id: string;
  created_at: string;
  actor: string;
  actor_role: ActorRole;
  console: ConsoleSource;
  club_id?: string | null;
  club_name?: string | null;
  action: string;
  target_type?: string | null;
  target_id?: string | null;
  result: LogResult;
  reason?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  summary: string;
  details: Record<string, unknown>;
}

const LOCAL_LOG_KEY = "campus_audit_logs_v1";
const MAX_LOCAL_LOGS = 300;

function readLocalLogs(): AuditLogEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditLogEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalLogs(logs: AuditLogEntry[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      LOCAL_LOG_KEY,
      JSON.stringify(logs.slice(0, MAX_LOCAL_LOGS))
    );
  } catch {
    // ignore storage errors
  }
}

export async function recordAuditLog(input: {
  actor: string;
  actorRole?: ActorRole;
  console?: ConsoleSource;
  clubId?: string | null;
  clubName?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  result?: LogResult;
  reason?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const entry: AuditLogEntry = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date().toISOString(),
    actor: input.actor || "registrar",
    actor_role: input.actorRole || "registrar",
    console: input.console || "Registrar Console",
    club_id: input.clubId ?? null,
    club_name: input.clubName ?? null,
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    result: input.result || "success",
    reason: input.reason ?? null,
    old_value: input.oldValue ?? null,
    new_value: input.newValue ?? null,
    summary: input.summary,
    details: input.details ?? {},
  };

  const existing = readLocalLogs();
  writeLocalLogs([entry, ...existing]);

  const supabase = getSupabaseClient();
  if (!supabase) return;

  await supabase.from("audit_logs").insert(entry);
}

export interface AuditLogQuery {
  from?: string;
  /** Exclusive upper timestamp bound. */
  through?: string;
  offset?: number;
  search?: string;
  console?: ConsoleSource;
}

export async function fetchAuditLogs(limit = 200, options?: AuditLogQuery): Promise<AuditLogEntry[]> {
  const size = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
  const offset = Math.max(0, Math.floor(options?.offset || 0));
  const search = (options?.search || "").trim().slice(0, 256);
  if ([options?.from, options?.through].some(value => value && !Number.isFinite(Date.parse(value)))) throw new Error("Choose a valid log date range.");
  const local = () => readLocalLogs().filter(entry =>
    (!options?.from || Date.parse(entry.created_at) >= Date.parse(options.from)) &&
    (!options?.through || Date.parse(entry.created_at) < Date.parse(options.through)) &&
    (!options?.console || entry.console === options.console) &&
    (!search || [entry.actor, entry.action, entry.summary, entry.club_name, entry.club_id, entry.reason].some(value => (value || "").toLowerCase().includes(search.toLowerCase())))
  ).sort((a,b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)).slice(offset, offset+size);
  const supabase = getSupabaseClient();
  if (!supabase) return local();
  let query = supabase.from("audit_logs").select(
    "id, created_at, actor, actor_role, console, club_id, club_name, action, target_type, target_id, result, reason, old_value, new_value, summary, details"
  ).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (options?.from) query = query.gte("created_at", options.from);
  if (options?.through) query = query.lt("created_at", options.through);
  if (options?.console) query = query.eq("console", options.console);
  if (search) {
    // Quote each PostgREST pattern so commas/parentheses cannot add filter clauses.
    const pattern = "%" + search.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_").replace(/"/g, '\\"') + "%";
    query = query.or(["actor", "action", "summary", "club_name", "club_id", "reason"].map(column => column + '.ilike."' + pattern + '"').join(","));
  }
  const { data, error } = await query.range(offset, offset + size - 1);
  if (error || !data) {
    if (options) throw new Error("Could not load activity logs. Refresh to try again.");
    return local();
  }
  return data as AuditLogEntry[];
}

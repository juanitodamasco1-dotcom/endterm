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

export async function fetchAuditLogs(limit = 200): Promise<AuditLogEntry[]> {
  const local = readLocalLogs();
  const supabase = getSupabaseClient();
  if (!supabase) return local.slice(0, limit);

  const { data, error } = await supabase
    .from("audit_logs")
    .select(
      "id, created_at, actor, actor_role, console, club_id, club_name, action, target_type, target_id, result, reason, old_value, new_value, summary, details"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    return local.slice(0, limit);
  }

  return data as AuditLogEntry[];
}

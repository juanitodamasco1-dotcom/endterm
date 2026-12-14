import { createClient } from "@supabase/supabase-js";
import { scheduleDelivery } from "./email";

type EventRow = Record<string, unknown>;

function eventData(row: EventRow): EventRow {
  return row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data as EventRow : {};
}

function validEventRow(row: EventRow) {
  const count = row.target_participants;
  if (count != null && (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || count > 2147483647)) return false;
  if (row.data != null && (typeof row.data !== "object" || Array.isArray(row.data))) return false;
  const data = eventData(row);
  if (data.photos != null && (!Array.isArray(data.photos) || data.photos.some(photo => typeof photo !== "string"))) return false;
  if (data.externalPartners != null && (!Array.isArray(data.externalPartners) || data.externalPartners.some(partner => typeof partner !== "string"))) return false;
  if (data.collaborators != null && (!Array.isArray(data.collaborators) || data.collaborators.some(partner => !partner || typeof partner !== "object" || typeof partner.clubId !== "string" || typeof partner.clubName !== "string"))) return false;
  return typeof row.id === "string" && !!row.id.trim();
}

// Match toEvent: normalized columns win over mirrored data fields. Uploaded
// pictures and partners live in data, so they must participate in the guard.
function materialEvent(row: EventRow) {
  const data = eventData(row);
  return JSON.stringify({
    name: row.name || "", category: row.category || "Academic", description: row.description || "",
    date: row.event_date || "", startTime: row.start_time || "", endTime: row.end_time || "",
    venue: row.venue || "", targetParticipants: row.target_participants ?? null,
    status: row.status || "auto", photos: data.photos || [],
    collaborators: data.collaborators || [], externalPartners: data.externalPartners || [],
  });
}

export async function writeRecords(request: Request, table: string, adviser?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 503 });
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-console-actor": adviser ? "club" : "staff" } },
  });
  const events = table === "club_events";
  const owner = events ? "club_email" : "adviser_email";
  const reject = () => new Response(null, { status: 403 });
  if (!events && table !== "clubs") return reject();
  if (request.method === "DELETE") {
    const id = new URL(request.url).searchParams.get("id");
    if (!events || !adviser || !id?.startsWith("eq.")) return reject();
    const { error } = await db.from(table).delete().eq(owner, adviser).eq("id", id.slice(3));
    return new Response(null, { status: error ? 409 : 204 });
  }
  if (request.method !== "POST") return reject();
  const rows = await request.json().catch(() => null);
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !row || typeof row[owner] !== "string" ||
      (adviser && row[owner] !== adviser))) return reject();
  if (events) {
    if (rows.some(row => !validEventRow(row))) return new Response(null, { status: 400 });
    if (adviser) {
      const ids = rows.map(row => row.id as string);
      if (new Set(ids).size !== ids.length) return new Response(null, { status: 400 });
      const { data: previous, error: lookupError } = await db.from(table).select("*").eq(owner, adviser).in("id", ids);
      if (lookupError || !Array.isArray(previous)) return new Response(null, { status: 503 });
      const existing = new Map(previous.map(row => [row.id, row as EventRow]));
      for (const row of rows) {
        const prior = existing.get(row.id);
        const nextStatus = row.review_status || "draft";
        if (nextStatus !== "draft" && nextStatus !== "pending") {
          if (!prior || nextStatus !== prior.review_status || (row.review_note || "") !== (prior.review_note || "")) return reject();
          if (nextStatus === "approved" && materialEvent(row) !== materialEvent(prior)) return reject();
        }
      }
    }
  }
  const { error } = await db.from(table).upsert(rows, { onConflict: events ? "club_email,id" : owner });
  if (error) return new Response(null, { status: 409 });
  scheduleDelivery();
  return new Response(null, { status: 204 });
}

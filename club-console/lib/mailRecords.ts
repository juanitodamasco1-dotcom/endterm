import { createClient } from "@supabase/supabase-js";
import { scheduleDelivery } from "./email";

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
  const { error } = await db.from(table).upsert(rows, { onConflict: events ? "club_email,id" : owner });
  if (error) return new Response(null, { status: 409 });
  scheduleDelivery();
  return new Response(null, { status: 204 });
}

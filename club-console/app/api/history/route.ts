import { enabled, sessionEmail } from "@/lib/email";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { HISTORY_DATASET_ID, summarizeHistory } from "@/lib/historyAnalytics";

const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  try {
    if (!enabled || !await sessionEmail("club")) return Response.json({ error: "Sign in to view sample history." }, { status: 401, headers });
    const db = getSupabaseAdmin();
    if (!db) throw new Error("Database unavailable");
    const { data, error } = await db.from("history_datasets").select("dataset").eq("id", HISTORY_DATASET_ID).maybeSingle();
    if (error) throw error;
    if (!data) return Response.json({ error: "The sample history dataset is not available." }, { status: 404, headers });
    return Response.json(summarizeHistory(data.dataset), { headers });
  } catch {
    return Response.json({ error: "Sample history could not be loaded. Please try again." }, { status: 503, headers });
  }
}

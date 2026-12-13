import { enabled, sessionEmail } from "@/lib/email";
import { NextResponse } from "next/server";
import { verifyAdmin } from "@/lib/jdjsAuth";
import { readCookieSession } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const STORE_ROW_ID = "main";

async function authorize() {
  if (process.env.JDJS_BASE_URL) {
    const admin = await verifyAdmin();
    return admin instanceof Response ? admin : null;
  }
  if (enabled) return await sessionEmail("staff") ? null : new Response(null, { status: 401 });
  const session = await readCookieSession("registrar_session");
  return session?.role === "registrar" ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function GET() {
  if (enabled || process.env.JDJS_BASE_URL) {
    const error = await authorize();
    if (error) return error;
  }
  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ store: null, mode: "local" });
  }

  const { data, error } = await admin
    .from("campus_records")
    .select("data")
    .eq("kind", "store")
    .eq("id", STORE_ROW_ID)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const store = (data?.data as Record<string, unknown> | undefined) ?? null;
  if (store && Array.isArray(store.clubs)) {
    store.clubs = store.clubs.map((c: Record<string, unknown>) => {
      const rest = { ...c };
      delete rest.passwordHash;
      return rest;
    });
  }

  return NextResponse.json({ store, mode: "supabase" });
}

export async function POST(req: Request) {
  const failure = await authorize();
  if (failure) return failure;
  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ ok: true, mode: "local" });
  }

  const body = (await req.json().catch(() => null)) as {
    store?: Record<string, unknown>;
  } | null;

  if (!body?.store || typeof body.store !== "object") {
    return NextResponse.json({ error: "Invalid store payload." }, { status: 400 });
  }

  const { error } = await admin.from("campus_records").upsert(
    {
      kind: "store",
      id: STORE_ROW_ID,
      data: body.store,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "kind,id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, mode: "supabase" });
}

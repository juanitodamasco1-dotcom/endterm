import { NextResponse } from "next/server";
import { getClubAdmin } from "@/lib/jdjsAuth";
import { readCookieSession } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const STORE_ROW_ID = "main";

export async function GET() {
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
  const session = await readCookieSession("registrar_session");
  if (!session || session.role !== "registrar") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (process.env.JDJS_BASE_URL) {
    if (!session.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const clubAdmin = await getClubAdmin(session.accessToken);
    if (!clubAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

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

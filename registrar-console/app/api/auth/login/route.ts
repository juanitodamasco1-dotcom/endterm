import { enabled, accountRequest } from "@/lib/email";
import { NextRequest, NextResponse } from "next/server";
import { signIn, denied } from "@/lib/jdjsAuth";
import {
  DEFAULT_ADMIN_PASSWORD_HASH,
  DEFAULT_ADMIN_USERNAME,
} from "@/lib/registrarStore";
import { cookieOptions, sha256Server, signSession } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const COOKIE_NAME = "registrar_session";

export async function POST(req: NextRequest) {
  try {
    if (enabled && !process.env.JDJS_BASE_URL) return accountRequest(req, "staff");
    const body = await req.json().catch(() => null);
    const username = body?.email ?? body?.username;
    const password = body?.password;
    if (typeof username !== "string" || !username.trim() ||
        typeof password !== "string" || !password) return denied(400);
    const normUser = username.trim().toLowerCase();
    if (process.env.JDJS_BASE_URL) return signIn(normUser, password, body.code);

    const pw = password.trim();
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ mode: "local" }, { status: 200 });
    }

    const hash = sha256Server(pw);
    let { data: acct } = await sb
      .from("admin_accounts")
      .select("username, password_hash, role")
      .eq("username", normUser)
      .maybeSingle();

    if (!acct && normUser === DEFAULT_ADMIN_USERNAME) {
      await sb.from("admin_accounts").upsert(
        {
          username: DEFAULT_ADMIN_USERNAME,
          password_hash: DEFAULT_ADMIN_PASSWORD_HASH,
          role: "superadmin",
          display_name: "Office of the Registrar",
        },
        { onConflict: "username" }
      );
      acct = {
        username: DEFAULT_ADMIN_USERNAME,
        password_hash: DEFAULT_ADMIN_PASSWORD_HASH,
        role: "superadmin",
      };
    }

    if (!acct || acct.password_hash !== hash) {
      return NextResponse.json(
        { error: "Incorrect username or password." },
        { status: 401 }
      );
    }

    const role = acct.role === "superadmin" ? "superadmin" : "registrar";
    const token = signSession({ sub: acct.username, role });
    const res = NextResponse.json({
      ok: true,
      username: acct.username,
      role,
    });
    res.cookies.set(COOKIE_NAME, token, cookieOptions());
    return res;
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Login failed." },
      { status: 500 }
    );
  }
}

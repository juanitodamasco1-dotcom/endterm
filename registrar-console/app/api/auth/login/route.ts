import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getClubAdmin } from "@/lib/jdjsAuth";
import {
  DEFAULT_ADMIN_PASSWORD_HASH,
  DEFAULT_ADMIN_USERNAME,
} from "@/lib/registrarStore";
import { cookieOptions, sha256Server, signSession } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const COOKIE_NAME = "registrar_session";

export async function POST(req: NextRequest) {
  try {
    const { username, password } = (await req.json()) as {
      username?: string;
      password?: string;
    };
    const rawUser = (username || "").trim();
    const normUser = rawUser.toLowerCase();
    const pw = (password || "").trim();
    if (!normUser || !pw) {
      return NextResponse.json(
        { error: "Enter your email/username and password." },
        { status: 400 }
      );
    }

    // 1. JDJS Connected Site Admin flow (when JDJS_BASE_URL is configured)
    const jdjsBase = process.env.JDJS_BASE_URL;
    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const sbAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (jdjsBase && sbUrl && sbAnon) {
      const authClient = createClient(sbUrl, sbAnon, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authErr } =
        await authClient.auth.signInWithPassword({
          email: rawUser,
          password: pw,
        });

      if (authErr || !authData.session?.access_token) {
        return NextResponse.json(
          { error: authErr?.message || "Invalid email or password." },
          { status: 401 }
        );
      }

      const accessToken = authData.session.access_token;
      const admin = await getClubAdmin(accessToken);
      if (!admin) {
        return NextResponse.json(
          {
            error:
              "This account has no active Club Event Facilitation admin access.",
          },
          { status: 403 }
        );
      }

      const token = signSession({
        sub: admin.id,
        role: "registrar",
        displayName: admin.displayName,
        accessToken,
      });
      const res = NextResponse.json({
        ok: true,
        username: admin.displayName || rawUser,
        role: "registrar",
      });
      res.cookies.set(COOKIE_NAME, token, cookieOptions());
      return res;
    }

    // 2. Standalone admin_accounts table fallback (when JDJS_BASE_URL is not set)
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

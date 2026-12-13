import "server-only";
import { challenge, enabled } from "./email";
import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabaseAdmin";

export const sessionCookie = "jdjs_club_session";
export const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, path: "/",
};

type Session = { user_id: string; access_token: string; expires_at: string };
type Admin = { id: string; displayName: string; role: "admin"; site: "clubs" };

function validAdmin(value: Partial<Admin> | undefined): value is Admin {
  return value?.site === "clubs" && value.role === "admin" &&
    typeof value.id === "string" && !!value.id.trim() &&
    typeof value.displayName === "string";
}

const errors: Record<number, string> = {
  400: "Enter a valid email and a password of at most 72 UTF-8 bytes.",
  413: "The sign-in request is too large.",
  401: "Sign in again with your JDJS email and password.",
  403: "This account has no active Club admin access.",
  404: "Check the configured JDJS portal address.",
  429: "Too many attempts. Wait before signing in again.",
  503: "JDJS access is unavailable. Please try again.",
};

export function denied(status = 503, reason?: string) {
  const code = Object.hasOwn(errors, status) ? status : 503;
  const error = reason === "SIGN_IN_FAILED"
    ? "JDJS did not approve sign-in. In JDJS Connected site admins, confirm Club Event Facilitation access is active and use Set password for migrated accounts."
    : errors[code];
  return NextResponse.json({ error, code: reason || (code === 401 ? "SESSION_REQUIRED" : "ADMIN_ACCESS_UNAVAILABLE") }, {
    status: code, headers: { "Cache-Control": "private, no-store" },
  });
}

async function requestAuth(init: RequestInit) {
  const url = new URL("/api/connected-sites/clubs/auth", process.env.JDJS_BASE_URL);
  if (url.protocol !== "https:") throw new Error("Invalid JDJS origin");
  return fetch(url, {
    ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
}

// Single-process development can run without a database.
const runtime = globalThis as typeof globalThis & { clubSessions?: Map<string, Session> };
const local = runtime.clubSessions ??= new Map<string, Session>();

function sessionTable() {
  const db = getSupabaseAdmin();
  if (!db && process.env.NODE_ENV === "production") throw new Error("Session storage unavailable");
  return db?.from("jdjs_sessions");
}

function digest(id: string) {
  return createHash("sha256").update(id).digest("hex");
}

export async function endSession() {
  const id = (await cookies()).get(sessionCookie)?.value;
  if (!id) return;
  const key = digest(id);
  const table = sessionTable();
  if (table) {
    const { error } = await table.delete().eq("id", key);
    if (error) throw error;
  } else local.delete(key);
}

export async function signIn(email: string, password: string, code?: string) {
  try {
    const started = Date.now();
    const response = await requestAuth({
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const payload = await response.json().catch(() => null);
    if (response.status !== 200) {
      const upstreamCode = ["INVALID_SIGN_IN_REQUEST", "SIGN_IN_FAILED", "SITE_ACCESS_DENIED", "UNKNOWN_SITE", "SIGN_IN_RATE_LIMITED", "AUTH_UNAVAILABLE", "SITE_ACCESS_UNAVAILABLE"].includes(payload?.code) ? payload.code : undefined;
      console.info("Admin sign-in denied", { stage: "jdjs_credentials", endpoint: new URL("/api/connected-sites/clubs/auth", process.env.JDJS_BASE_URL).href, status: response.status, code: upstreamCode || "UNEXPECTED_RESPONSE" });
      return denied(response.status, upstreamCode || (response.status === 401 ? "SIGN_IN_FAILED"
        : response.status === 403 ? "SITE_ACCESS_DENIED" : undefined));
    }
    const { admin, accessToken, expiresIn } = payload || {};
    if (!validAdmin(admin) || typeof accessToken !== "string" || !accessToken.trim() ||
        !Number.isSafeInteger(expiresIn) || expiresIn <= 0) return denied();

    if (enabled) {
      const result = await challenge(email, "jdjs.login", code);
      if (result?.status === 401) {
        console.info("Admin sign-in denied", { stage: "email_code", status: 401 });
        return NextResponse.json({
          error: "The email code is invalid or expired. Request a new code and try again.",
          code: "INVALID_EMAIL_CODE",
        }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
      }
      if (result) return result;
    }
    const expires = started + Math.min(expiresIn, 3600) * 1000;
    if (expires <= Date.now()) return denied();
    const session = {
      user_id: admin.id, access_token: accessToken, expires_at: new Date(expires).toISOString(),
    };
    const id = randomBytes(32).toString("hex");
    const key = digest(id);
    const table = sessionTable();
    if (table) {
      const { error } = await table.insert({ id: key, ...session });
      if (error) return denied();
    } else {
      local.set(key, session);
      setTimeout(() => local.delete(key), expiresIn * 1000).unref();
    }
    // Keep an existing session usable until replacement storage has succeeded.
    await endSession();
    const result = NextResponse.json({ username: admin.displayName, id: admin.id, expires },
      { headers: { "Cache-Control": "private, no-store" } });
    result.cookies.set(sessionCookie, id, { ...cookieOptions, expires: new Date(expires) });
    return result;
  } catch {
    return denied();
  }
}

export async function verifyAdmin() {
  try {
    const id = (await cookies()).get(sessionCookie)?.value;
    if (!id) return denied(401);
    const key = digest(id);
    const table = sessionTable();
    let session = local.get(key);
    if (table) {
      const { data, error } = await table.select("user_id,access_token,expires_at").eq("id", key).maybeSingle();
      if (error) return denied();
      session = data ?? undefined;
    }
    if (!session || !(Date.parse(session.expires_at) > Date.now())) return denied(401);
    const response = await requestAuth({
      headers: { Accept: "application/json", Authorization: "Bearer " + session.access_token },
    });
    if (response.status !== 200) return denied(response.status);
    const { admin } = await response.json();
    if (!validAdmin(admin) || admin.id !== session.user_id) return denied(403);
    return { username: admin.displayName, id: admin.id, expires: Date.parse(session.expires_at) };
  } catch {
    return denied();
  }
}

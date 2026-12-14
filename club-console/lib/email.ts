import "server-only";
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { NextResponse, after } from "next/server";
import { getSupabaseAdmin } from "./supabaseAdmin";
import { sendNotice } from "./mailer";

export const enabled = process.env.NEXT_PUBLIC_EMAIL_ENABLED === "true";
type Account = "club" | "staff";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const derive = promisify(scrypt);

export function failure(status = 503) {
  const error = status === 429 ? "Wait a minute before requesting another code."
    : status === 401 ? "Invalid credentials or code. Check the code or request a new one."
    : status === 400 ? "Enter a valid email and a password of at least six characters."
    : "Email service unavailable. Please try again later.";
  return NextResponse.json({ error }, { status });
}

export async function drainQueue() {
  const db = getSupabaseAdmin();
  if (!db) throw new Error("Missing mail database");
  for (let i = 0; i < 10; i++) {
    const { data, error } = await db.rpc("claim_email");
    if (error) throw error;
    const item = data?.[0];
    if (!item) return;
    const staff = item.recipient === "@registrar";
    const to = staff || item.recipient === process.env.REGISTRAR_USERNAME?.trim().toLowerCase()
      ? process.env.REGISTRAR_EMAIL : item.recipient;
    try {
      if (!to) throw new Error("Missing registrar inbox");
      await sendNotice(to, staff ? { ...item.notice, kind: "review" } : item.notice);
      const result = await db.from("email_queue").update({ sent_at: new Date().toISOString() }).eq("id", item.id);
      if (result.error) throw result.error;
    } catch {
      console.error("Email delivery deferred", item.id);
    }
  }
}

export function scheduleDelivery() {
  after(async () => {
    try { await drainQueue(); } catch { console.error("Email queue unavailable"); }
  });
}

export async function sessionEmail(kind: Account) {
  const token = (await cookies()).get(kind + "_mail_session")?.value;
  const db = getSupabaseAdmin();
  if (!token || !db) return null;
  const { data, error } = await db.from("email_sessions").select("email").eq("id", hash(token))
    .eq("kind", kind).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw new Error("Session storage unavailable");
  return (data?.email as string | undefined) ?? null;
}

export async function logout(kind: Account) {
  const jar = await cookies();
  const name = kind + "_mail_session";
  const token = jar.get(name)?.value;
  if (token) {
    const result = await getSupabaseAdmin()?.from("email_sessions").delete().eq("id", hash(token));
    if (!result || result.error) return failure();
  }
  jar.delete(name);
  return new Response(null, { status: 204 });
}

function completed(email: string, action: string, token: string) {
  if (action === "jdjs.login") return null;
  if (action.endsWith(".reset")) {
    scheduleDelivery();
    return NextResponse.json({ reset: true }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const result = NextResponse.json({ id: email, username: email, expires: Date.now() + 43200000 },
    { headers: { "Cache-Control": "private, no-store" } });
  result.cookies.set(action.split(".")[0] + "_mail_session", token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 43200,
  });
  return result;
}

async function sessionExists(id: string) {
  const { data } = await getSupabaseAdmin()!.from("email_sessions").select("id").eq("id", id)
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  return !!data;
}

function retryToken(values: unknown[]) {
  return createHmac("sha256", process.env.EMAIL_CODE_SECRET!).update(JSON.stringify(values)).digest("hex");
}

export async function challenge(email: string, action: string, code: unknown, credential = "", recipient = email, retry?: string) {
  const db = getSupabaseAdmin();
  const secret = process.env.EMAIL_CODE_SECRET;
  if (!db || !secret || secret.length < 32) return failure();
  const issuing = !code;
  const value = issuing ? String(randomInt(100000, 1000000)) : code;
  if (typeof value !== "string" || !/^\d{6}$/.test(value)) return failure(401);
  const proof = createHmac("sha256", secret).update(JSON.stringify([email, action, value])).digest("hex");
  const params = { address: email, action, proof };
  if (issuing) {
    const { data, error } = await db.rpc("issue_email_code", params);
    if (error) return failure();
    if (!data) return failure(429);
    const kind = action.endsWith(".reset") ? "reset" : action.endsWith(".register") ? "verification" : "otp";
    try {
      await sendNotice(recipient, { kind, code: value });
    } catch {
      // Only remove this attempt, so a newer challenge cannot be accidentally erased.
      await db.from("email_codes").delete().eq("email", email).eq("purpose", action).eq("digest", proof);
      return failure();
    }
    return NextResponse.json({ pending: true });
  }
  const token = retry || retryToken([email, action, proof]);
  const { data, error } = await db.rpc("confirm_email_code_retry", { ...params, credential, session_key: hash(token) });
  if (error) return failure();
  if (!data) return failure(401);
  return completed(email, action, token);
}

export async function accountRequest(request: Request, kind: Account) {
  try {
    const db = getSupabaseAdmin();
    if (!enabled || !db || (kind === "staff" && process.env.JDJS_BASE_URL)) return failure();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return failure(400);
    const { email: input, password, currentPassword, action, code } = body;
    const email = typeof input === "string" ? input.trim().toLowerCase() : "";
    const staffAlias = kind === "staff" && email === process.env.REGISTRAR_USERNAME?.trim().toLowerCase();
    const recipient = staffAlias ? process.env.REGISTRAR_EMAIL || "" : email;
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient) || recipient.length > 254 || !email || email.length > 254 ||
        !["register", "login", "reset", "change"].includes(action) || (kind === "staff" && action === "register")) return failure(400);
    const pw = typeof password === "string" ? password.trim() : "";
    if ((action !== "reset" || code) && (!pw || pw.length > 1024 || (action !== "login" && pw.length < 6))) return failure(400);
    // Bind recovery to the exact original code and credentials without storing either.
    // This check must precede account-exists and current-session checks: a successful
    // registration creates the account and a successful reset revokes that session.
    const purpose = kind + "." + (action === "change" ? "reset" : action);
    const retry = code && typeof code === "string" && /^\d{6}$/.test(code) &&
      process.env.EMAIL_CODE_SECRET?.length && process.env.EMAIL_CODE_SECRET.length >= 32
      ? retryToken([email, action, code, pw, typeof currentPassword === "string" ? currentPassword.trim() : ""])
      : undefined;
    if (retry) {
      const { data: receipt, error: receiptError } = await db.from("email_receipts")
        .select("id").eq("id", hash(retry)).eq("email", email).eq("purpose", purpose)
        .gt("expires_at", new Date().toISOString()).maybeSingle();
      if (receiptError) return failure();
      if (receipt && (purpose.endsWith(".reset") || await sessionExists(hash(retry)))) {
        return completed(email, purpose, retry) ?? failure();
      }
    }
    if (action === "change" && (kind !== "club" || await sessionEmail("club") !== email ||
        typeof currentPassword !== "string" || !currentPassword.trim() || currentPassword.length > 1024)) return failure(401);
    const club = kind === "club";
    const { data, error } = await db.from(club ? "club_accounts" : "admin_accounts")
      .select("password_hash").eq(club ? "email" : "username", email).maybeSingle();
    if (error) return failure();
    if (action === "reset" && !data) return code ? failure(401) : NextResponse.json({ pending: true });
    if (action === "register" && data) return failure(401);
    let credential = "";
    if (action === "login" || action === "change") {
      if (!data) return failure(401);
      credential = data.password_hash;
      const supplied = action === "change" ? currentPassword.trim() : pw;
      const [scheme, salt] = credential.split("$");
      const candidate = scheme === "scrypt" ? "scrypt$" + salt + "$" +
        (await derive(supplied, salt, 64) as Buffer).toString("hex") : hash(supplied);
      if (!timingSafeEqual(Buffer.from(hash(candidate)), Buffer.from(hash(credential)))) return failure(401);
    }
    if (kind === "club" && action === "login") {
      const token = randomBytes(32).toString("hex");
      // Check the password again inside the insert statement to close a reset race.
      const { data: created, error: sessionError } = await db.rpc("create_club_password_session", {
        address: email, credential, session_key: hash(token),
      });
      if (sessionError) return failure();
      if (!created) return failure(401);
      return completed(email, "club.login", token) ?? failure();
    }
    if (action !== "login" && code) {
      const salt = randomBytes(16).toString("hex");
      credential = "scrypt$" + salt + "$" + (await derive(pw, salt, 64) as Buffer).toString("hex");
    }
    return await challenge(email, kind + "." + (action === "change" ? "reset" : action), code, credential, recipient, retry) ?? failure();
  } catch {
    return failure();
  }
}

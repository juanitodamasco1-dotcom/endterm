import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyAdmin, sessionCookie, cookieOptions } from "@/lib/jdjsAuth";

const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
const failure = (status: number) => reply({ error: status === 401 || status === 403 ? "Sign in again with your JDJS account."
  : status === 429 ? "Too many attempts. Wait before trying again."
  : status === 409 ? "The request has changed or this retry differs. Check its status."
  : status === 400 ? "Check the code and password requirements, then try again."
  : "JDJS password-change service is unavailable. Try again later." }, [400,401,403,409,429].includes(status) ? status : 503);
const statuses = new Set(["pending","approved","rejected","expired","completed"]);
function publicRequest(value: Record<string, unknown>) {
  if (typeof value?.id !== "string" || !statuses.has(String(value.status))) throw Error("Invalid request");
  return Object.fromEntries(["id","status","createdAt","expiresAt","reason","decisionReason","decidedAt","completedAt"]
    .filter(key => value[key] === null || typeof value[key] === "string").map(key => [key,value[key]]));
}
async function session() {
  const token = (await cookies()).get(sessionCookie)?.value;
  const db = getSupabaseAdmin();
  if (!token || !db) return null;
  const id = createHash("sha256").update(token).digest("hex");
  const { data, error } = await db.from("jdjs_sessions").select("access_token,expires_at,password_approval")
    .eq("id",id).maybeSingle();
  if (error) throw Error("Session storage unavailable");
  return data && Date.parse(data.expires_at)>Date.now() ? { ...data, id, db } : null;
}
async function upstream(token: string, suffix: string, body?: unknown, key?: string) {
  const url = new URL("/api/connected-sites/clubs/password-change-requests" + suffix, process.env.JDJS_BASE_URL);
  if (url.protocol !== "https:") throw Error("Invalid origin");
  return fetch(url, { method: body === undefined ? "GET" : "POST", cache:"no-store", redirect:"error",
    signal: AbortSignal.timeout(20000), headers: { Accept:"application/json", Authorization:"Bearer "+token,
      ...(body === undefined ? {} : {"Content-Type":"application/json"}), ...(key ? {"Idempotency-Key":key} : {}) },
    ...(body === undefined ? {} : { body:JSON.stringify(body) }) });
}
export async function GET() {
  try {
    const auth = await verifyAdmin(); if (auth instanceof Response) return auth;
    const stored = await session(); if (!stored) return failure(401);
    const result = await upstream(stored.access_token,"/current");
    if (!result.ok) return failure(result.status);
    const body = await result.json();
    const current = body.request;
    const approval = current?.status === "approved" && typeof current.approvalCapability === "string"
      ? { id:current.id, capability:current.approvalCapability, expiresAt:current.expiresAt } : null;
    const { error } = await stored.db.from("jdjs_sessions").update({password_approval:approval}).eq("id",stored.id);
    if (error) return failure(503);
    return reply({request:current ? publicRequest(current) : null});
  } catch { return failure(503); }
}
export async function POST(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) return failure(403);
    const raw = await request.text(); if (Buffer.byteLength(raw)>8192) return failure(400);
    let body; try { body=JSON.parse(raw); } catch { return failure(400); }
    if (!body || !["request","code","complete"].includes(body.action)) return failure(400);
    const stored = await session(); if (!stored) return failure(401);
    // Completion alone forwards the original token for JDJS's narrowly scoped
    // exact-retry exception after revocation. JDJS still authenticates every call.
    if (body.action !== "complete") {
      const auth = await verifyAdmin(); if (auth instanceof Response) return auth;
    }
    const key = request.headers.get("Idempotency-Key");
    if (body.action !== "code" && (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key))) return failure(400);
    let suffix="", payload: unknown;
    if (body.action === "request") {
      if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.length>1000) return failure(400);
      payload={reason:body.reason};
    } else {
      const approval=stored.password_approval;
      if (!approval || approval.id!==body.id || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) return failure(409);
      if (body.action === "code") {
        if (!(Date.parse(approval.expiresAt)>Date.now())) return failure(409);
        suffix="/"+body.id+"/email-code"; payload={approvalCapability:approval.capability};
      } else {
        const pw=body.password;
        if (typeof pw!=="string" || pw.length<12 || Buffer.byteLength(pw)>72 ||
          !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw) ||
          typeof body.code!=="string" || !/^\d{6}$/.test(body.code)) return failure(400);
        suffix="/"+body.id+"/complete"; payload={password:pw,code:body.code,approvalCapability:approval.capability};
      }
    }
    const result=await upstream(stored.access_token,suffix,payload,body.action==="code" ? undefined : key!);
    if (!result.ok) return failure(result.status);
    const data=await result.json();
    if (body.action==="code") return data.sent===true ? reply({sent:true}) : failure(503);
    if (body.action==="request") return reply({request:publicRequest(data)},result.status);
    if (data.status!=="completed" || data.id!==body.id || data.requiresSignIn!==true) return failure(503);
    const response=reply({id:data.id,status:"completed",requiresSignIn:true});
    // Retain only token+capability until original session expiry for a lost-response
    // retry. Ordinary access fails JDJS verification after password revocation.
    response.cookies.set(sessionCookie,"",{...cookieOptions,maxAge:0});
    return response;
  } catch { return failure(503); }
}

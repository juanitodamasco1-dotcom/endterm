import { signIn, denied } from "@/lib/jdjsAuth";

export async function POST(request: Request) {
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 8192) return denied(413, "INVALID_SIGN_IN_REQUEST");
  let body;
  try { body = JSON.parse(raw); } catch { return denied(400, "INVALID_SIGN_IN_REQUEST"); }
  if (!body || typeof body.email !== "string" || !body.email.trim() ||
      typeof body.password !== "string" || !body.password || Buffer.byteLength(body.password, "utf8") > 72 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return denied(400);
  if (!process.env.JDJS_BASE_URL) return denied(503);
  return signIn(body.email.trim().toLowerCase(), body.password, body.code);
}

import { signIn, denied } from "@/lib/jdjsAuth";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.email !== "string" || !body.email.trim() ||
      typeof body.password !== "string" || !body.password ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return denied(400);
  if (!process.env.JDJS_BASE_URL) return denied(503);
  return signIn(body.email.trim().toLowerCase(), body.password, body.code);
}

import { drainQueue, enabled } from "@/lib/email";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!enabled || !secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return new Response(null, { status: 401 });
  }
  await drainQueue();
  return new Response(null, { status: 204 });
}

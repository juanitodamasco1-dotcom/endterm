import { connection } from "next/server";

export async function GET() {
  await connection();
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const url = new URL(process.env.JDJS_RECOVERY_URL || process.env.JDJS_BASE_URL || "");
    if (url.protocol === "https:") return new Response(null, {
      status: 303, headers: { ...headers, Location: url.toString() },
    });
  } catch {
    // Only the server-configured HTTPS portal may receive the redirect.
  }
  return new Response("JDJS recovery is unavailable.", { status: 503, headers });
}

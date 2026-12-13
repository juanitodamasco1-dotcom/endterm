export async function GET() {
  try {
    const url = new URL(process.env.JDJS_RECOVERY_URL || process.env.JDJS_BASE_URL || "");
    if (url.protocol === "https:") return Response.redirect(url, 303);
  } catch {
    // An invalid portal configuration must never redirect to a user-supplied URL.
  }
  return new Response("JDJS recovery is unavailable.", { status: 503 });
}

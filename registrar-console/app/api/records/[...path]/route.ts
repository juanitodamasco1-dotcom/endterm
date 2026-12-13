import { enabled, sessionEmail } from "@/lib/email";
import { writeRecords } from "@/lib/mailRecords";
import { verifyAdmin } from "@/lib/jdjsAuth";
import { TABLES } from "@/lib/tables";

const resources = new Set([...Object.keys(TABLES), "audit_logs"]);

async function records(request: Request) {
  const url = new URL(request.url);
  const resource = url.pathname.slice("/api/records/".length);
  if (!resources.has(resource) || request.headers.get("x-registrar-request") !== "1") {
    return new Response(null, { status: 400 });
  }
  if (process.env.JDJS_BASE_URL) {
    const admin = await verifyAdmin();
    if (admin instanceof Response) return admin;
  }
  if (enabled && !process.env.JDJS_BASE_URL && !await sessionEmail("staff")) {
    return new Response(null, { status: 401 });
  }
  if (enabled && request.method !== "GET" && (resource === "clubs" || resource === "club_events")) {
    return writeRecords(request, resource);
  }
  // Preserve the application's existing database permissions for console records.
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!origin || !key) return new Response(null, { status: 503 });
  const headers = new Headers({ apikey: key, Authorization: "Bearer " + key });
  for (const name of ["content-type", "accept", "prefer", "range", "range-unit"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const upstream = await fetch(new URL("/rest/v1/" + resource + url.search, origin), {
    method: request.method, headers, cache: "no-store", redirect: "error",
    body: request.body ? await request.text() : undefined,
  });
  const result = new Headers({ "Cache-Control": "private, no-store" });
  for (const name of ["content-type", "content-range", "preference-applied"]) {
    const value = upstream.headers.get(name);
    if (value) result.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: result });
}

export { records as GET, records as POST, records as DELETE, records as PATCH };

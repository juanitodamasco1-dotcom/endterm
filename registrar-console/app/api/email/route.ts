// Staff credentials and recovery belong to JDJS, never the local admin_accounts table.
export async function POST() {
  return Response.json({ error: "Use JDJS to manage your admin account and password." }, { status: 403 });
}
export async function GET() {
  return Response.json({ email: null }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function DELETE() { return new Response(null, { status: 204 }); }

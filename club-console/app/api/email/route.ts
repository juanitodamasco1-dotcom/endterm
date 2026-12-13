import { accountRequest, logout, sessionEmail, enabled, failure } from "@/lib/email";

export async function POST(request: Request) {
  return accountRequest(request, "club");
}

export async function GET() {
  try { return Response.json({ email: enabled ? await sessionEmail("club") : null }, {
    headers: { "Cache-Control": "private, no-store" },
  }); } catch { return failure(); }
}

export async function DELETE() {
  return logout("club");
}

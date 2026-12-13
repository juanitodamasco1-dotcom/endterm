import { accountRequest, logout, sessionEmail, enabled } from "@/lib/email";

export async function POST(request: Request) {
  return accountRequest(request, "club");
}

export async function GET() {
  return Response.json({ email: enabled ? await sessionEmail("club") : null }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function DELETE() {
  return logout("club");
}

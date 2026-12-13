import { enabled, sessionEmail, logout } from "@/lib/email";
import { NextResponse } from "next/server";
import { verifyAdmin, endSession, sessionCookie, cookieOptions, denied } from "@/lib/jdjsAuth";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (enabled && !process.env.JDJS_BASE_URL) {
    const email = await sessionEmail("staff");
    return NextResponse.json({ mode: "staff", id: email, username: email, expires: Date.now() + 43200000 }, { headers });
  }
  if (!process.env.JDJS_BASE_URL) return NextResponse.json({ mode: "local" }, { headers });
  const admin = await verifyAdmin();
  if (admin instanceof Response) return admin;
  return NextResponse.json(admin, { headers });
}

export async function DELETE() {
  try {
    if (enabled && !process.env.JDJS_BASE_URL) return logout("staff");
    await endSession();
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch {
    return denied();
  }
}

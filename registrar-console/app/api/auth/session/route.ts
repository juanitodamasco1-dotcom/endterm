import { NextResponse } from "next/server";
import { verifyAdmin, endSession, sessionCookie, cookieOptions, denied } from "@/lib/jdjsAuth";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!process.env.JDJS_BASE_URL) return denied(503);
  const admin = await verifyAdmin();
  if (admin instanceof Response) return admin;
  return NextResponse.json(admin, { headers });
}

export async function DELETE() {
  try {
    await endSession();
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch {
    return denied();
  }
}

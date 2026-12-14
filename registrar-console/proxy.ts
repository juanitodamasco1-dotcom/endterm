import { NextRequest, NextResponse } from "next/server";

// A full opening or reload starts signed out. API calls and in-app updates
// preserve a session established by an explicit sign-in.
export function proxy(request: NextRequest) {
  if (request.method !== "GET" || request.headers.get("sec-fetch-dest") !== "document") return NextResponse.next();
  const names = ["jdjs_club_session","staff_mail_session","registrar_session"];
  const headers = new Headers(request.headers);
  headers.set("cookie", request.cookies.getAll().filter(cookie => !names.includes(cookie.name))
    .map(cookie => cookie.name + "=" + cookie.value).join("; "));
  const response = NextResponse.next({ request: { headers } });
  for (const name of names) response.cookies.set(name, "", { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 0 });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = { matcher: ["/"] };

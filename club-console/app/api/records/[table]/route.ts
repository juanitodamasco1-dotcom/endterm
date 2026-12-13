import { enabled, sessionEmail } from "@/lib/email";
import { writeRecords } from "@/lib/mailRecords";

async function records(request: Request) {
  const email = enabled && await sessionEmail("club");
  if (!email || request.headers.get("x-club-request") !== "1") return new Response(null, { status: 401 });
  const table = new URL(request.url).pathname.split("/").pop() || "";
  return writeRecords(request, table, email);
}

export { records as POST, records as DELETE };

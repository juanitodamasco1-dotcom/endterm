import "server-only";
import nodemailer from "nodemailer";

export type Notice =
  | { kind: "registration"; club: string }
  | { kind: "accreditation"; club: string; approved: boolean; note?: string }
  | { kind: "event"; club: string; event: string; approved: boolean; note?: string }
  | { kind: "standing"; club: string; suspended: boolean }
  | { kind: "reset"; link: string }
  | { kind: "verification"; code: string };

export function renderNotice(n: Notice): { subject: string; text: string } {
  switch (n.kind) {
    case "registration": return { subject: "Club application received", text: `We received the application for ${n.club}. Please await registrar review.` };
    case "accreditation": return { subject: `Club application ${n.approved ? "approved" : "rejected"}`, text: `Your application for ${n.club} was ${n.approved ? "approved" : "rejected"}.\n${n.note || ""}` };
    case "event": return { subject: `Event ${n.approved ? "approved" : "declined"}`, text: `${n.event} (${n.club}) was ${n.approved ? "approved" : "declined"}.\n${n.note || ""}` };
    case "standing": return { subject: `Club ${n.suspended ? "suspended" : "reinstated"}`, text: `${n.club} has been ${n.suspended ? "suspended" : "reinstated"} by the registrar.` };
    case "reset": return { subject: "Password reset request", text: `Use this link to reset your password: ${n.link}\nIf you did not request this, ignore this email.` };
    case "verification": return { subject: "Email verification code", text: `Your verification code is ${n.code}. Do not share it with anyone.` };
  }
}

// Only call from trusted server code after authorization and validation.
// Never expose a generic public email-sending endpoint.
export async function sendNotice(to: string, notice: Notice) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || SMTP_SECURE !== "true") {
    throw new Error("Secure SMTP configuration is missing");
  }
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) throw new Error("Invalid recipient");
  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP port");
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port, secure: true,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
  return transport.sendMail({
    from: { name: "JDJS University", address: SMTP_USER },
    to: { name: "", address: to },
    ...renderNotice(notice),
  });
}

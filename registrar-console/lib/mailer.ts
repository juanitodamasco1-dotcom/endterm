import "server-only";
import nodemailer from "nodemailer";

export type Notice =
  | { kind: "registration"; club: string }
  | { kind: "accreditation"; club: string; approved: boolean; note?: string }
  | { kind: "event"; club: string; event: string; status: "approved" | "declined" | "missing" | "pending"; note?: string }
  | { kind: "standing"; club: string; suspended: boolean }
  | { kind: "review"; club: string; event?: string }
  | { kind: "changed" }
  | { kind: "reset" | "otp"; code: string }
  | { kind: "verification"; code: string };

export function renderNotice(n: Notice): { subject: string; text: string } {
  switch (n.kind) {
    case "registration": return { subject: "Club application received", text: `We received the application for ${n.club}. Please await registrar review.` };
    case "accreditation": return { subject: `Club application ${n.approved ? "approved" : "rejected"}`, text: `Your application for ${n.club} was ${n.approved ? "approved" : "rejected"}.\n${n.note || ""}` };
    case "review": return { subject: "New submission for review", text: [n.club, n.event, "Open the Registrar Console to review this submission."].filter(Boolean).join("\n") };
    case "event": {
      const status = { missing: "needs more information", pending: "submitted for review", approved: "approved", declined: "declined" }[n.status];
      return { subject: "Event " + status, text: [n.event, n.club, status, n.note].filter(Boolean).join("\n") };
    }
    case "standing": return { subject: `Club ${n.suspended ? "suspended" : "reinstated"}`, text: `${n.club} has been ${n.suspended ? "suspended" : "reinstated"} by the registrar.` };
    case "changed": return { subject: "Password changed", text: "Your password has been reset. Contact the registrar if you did not request this." };
    case "reset":
    case "otp":
    case "verification": {
      const subject = { reset: "Password reset code", otp: "Sign-in code", verification: "Email verification code" }[n.kind];
      return { subject, text: subject + " for Registrar Console: " + n.code + ". This code expires in 10 minutes. Never share it. Ignore this email if you did not request it." };
    }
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

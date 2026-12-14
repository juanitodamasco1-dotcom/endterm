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

export function renderNotice(n: Notice): { subject: string; text: string; html?: string } {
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
      const intro = n.kind === "verification" ? "Verify your email to finish creating your Club account." : n.kind === "reset" ? "Enter this code to verify your inbox and reset your Club account password." : "Enter this code to verify your inbox and finish signing in.";
      const code = n.code.replace(/[^0-9]/g, "");
      const ending = "The code expires in 10 minutes. If you did not request this, do not share the code and contact your JDJS administrator.";
      return { subject: "JDJS Club " + subject.toLowerCase(), text: intro + "\n\n" + code + "\n\n" + ending,
        html: '<!doctype html><html><body style="margin:0;background:#fff;color:#172638;font:16px Arial,sans-serif"><main style="max-width:600px;margin:32px auto;padding:24px"><p style="font-weight:bold">JDJS University</p><h1 style="font-size:22px">'+subject+'</h1><p style="line-height:1.6">'+intro+'</p><p>Use the code below to continue:</p><p style="font:bold 36px monospace;letter-spacing:8px;margin:40px 0">'+code+'</p><p style="line-height:1.6">'+ending+'</p></main></body></html>' };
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

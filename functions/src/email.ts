// Transactional email via Resend, triggered by Firestore writes.
//
// Both triggers are graceful no-ops when RESEND_API_KEY is not configured:
// they log the intent and exit, so local/emulator runs never fail on email.
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

const resendApiKey = defineSecret("RESEND_API_KEY");

function getResendKey(): string {
  try {
    return resendApiKey.value() || process.env.RESEND_API_KEY || "";
  } catch {
    return process.env.RESEND_API_KEY || "";
  }
}

async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const apiKey = getResendKey();
  if (!apiKey) {
    logger.info("RESEND_API_KEY not configured; skipping email", { to, subject });
    return false;
  }
  const from = process.env.RESEND_FROM || "Flow-sync <onboarding@resend.dev>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    logger.error("Resend send failed", { status: response.status, detail });
    return false;
  }
  logger.info("Email sent via Resend", { to, subject });
  return true;
}

// Notification docs may carry an optional `email_to`; without it there is
// nobody to email (in-app notification only) and the trigger exits quietly.
export const onNotificationCreated = onDocumentCreated(
  { document: "notifications/{id}", secrets: [resendApiKey] },
  async (event) => {
    const data = event.data?.data() as
      | { email_to?: string; title?: string; body?: string; message?: string }
      | undefined;
    if (!data) return;
    logger.info("Notification created", { id: event.params.id });
    if (!data.email_to) {
      logger.info("Notification has no email_to; in-app only", { id: event.params.id });
      return;
    }
    const subject = data.title || "You have a new notification in Flow-sync";
    const text = data.body || data.message || subject;
    await sendEmail(data.email_to, subject, text);
  }
);

// HTTP endpoint the web client can call (db.invites posts here when
// VITE_FUNCTIONS_BASE_URL is configured). Honest result: without a Resend
// key it reports { sent: false } instead of pretending delivery.
// NOTE: functions/src/index.ts must re-export this for deployment.
export const sendInviteEmail = onRequest(
  { secrets: [resendApiKey] },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ sent: false, error: "Method not allowed" });
      return;
    }
    const { email, name, link } = (req.body ?? {}) as {
      email?: string;
      name?: string;
      link?: string;
    };
    if (!email) {
      res.status(400).json({ sent: false, error: "Missing invitee email" });
      return;
    }
    const greeting = name ? `Hi ${name},` : "Hi,";
    const sent = await sendEmail(
      email,
      "You've been invited to a Flow-sync workspace",
      `${greeting}\n\nYou have been invited to join a workspace on Flow-sync.` +
        (link ? `\nAccept your invitation here: ${link}` : "\nOpen Flow-sync and sign in with this email address to accept the invitation.")
    );
    res.status(200).json({ sent });
  }
);

// Workspace invite docs carry `email` (the invitee) — see workspace_invites.
export const onInviteCreated = onDocumentCreated(
  { document: "workspace_invites/{id}", secrets: [resendApiKey] },
  async (event) => {
    const data = event.data?.data() as
      | { email?: string; workspace_name?: string; invited_by_name?: string }
      | undefined;
    if (!data) return;
    logger.info("Workspace invite created", { id: event.params.id });
    if (!data.email) {
      logger.info("Invite has no email; skipping", { id: event.params.id });
      return;
    }
    const workspace = data.workspace_name || "a workspace";
    const inviter = data.invited_by_name ? ` by ${data.invited_by_name}` : "";
    await sendEmail(
      data.email,
      `You've been invited to ${workspace} on Flow-sync`,
      `You have been invited${inviter} to join ${workspace} on Flow-sync. Open Flow-sync and sign in with this email address to accept the invitation.`
    );
  }
);

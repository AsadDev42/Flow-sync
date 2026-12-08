// Browser-driven mail delivery is deliberately disabled until an authorized
// server-side queue can validate workspace role, recipients and deduplication.
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onRequest } from "firebase-functions/v2/https";

// Keep the deployed export names stable so applying this change replaces
// previous triggers. These handlers never invoke a mail provider.
export const onNotificationCreated = onDocumentCreated("notifications/{id}", () => {});
export const onInviteCreated = onDocumentCreated("workspace_invites/{id}", () => {});

export const sendInviteEmail = onRequest((req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ sent: false, error: "Method not allowed" });
    return;
  }
  res.status(403).json({ sent: false, error: "Hosted invitation email is not enabled." });
});

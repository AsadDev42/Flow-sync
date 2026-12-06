// Health check endpoint: GET /health -> { ok: true, service: 'flowsync-functions' }
import { onRequest } from "firebase-functions/v2/https";

export const health = onRequest((req, res) => {
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "method_not_allowed" });
    return;
  }
  res.status(200).json({ ok: true, service: "flowsync-functions" });
});

import { HttpsError, onCall } from "firebase-functions/v2/https";

// Hosted inference stays closed until server-verified workspace entitlement,
// a server-selected model, bounded usage and tests exist. The public demo
// answers locally and never calls this function.
export const aiChat = onCall((request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign-in required.");
  }
  throw new HttpsError("failed-precondition", "Hosted AI is not enabled.");
});

// AI chat proxy.
//
// The OpenAI API key lives ONLY on the server (Firebase secret). Clients call
// this function with a chat history; the key never reaches the browser.
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

const openaiApiKey = defineSecret("OPENAI_API_KEY");

interface ChatMessage {
  role: string;
  content: string;
}

export const aiChat = onCall({ secrets: [openaiApiKey] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign-in required.");
  }

  const apiKey = openaiApiKey.value() || process.env.OPENAI_API_KEY || "";
  if (!apiKey) {
    throw new HttpsError(
      "failed-precondition",
      "AI provider not configured"
    );
  }

  const data = (request.data ?? {}) as {
    messages?: ChatMessage[];
    model?: string;
  };
  const messages = Array.isArray(data.messages) ? data.messages : [];
  if (messages.length === 0) {
    throw new HttpsError("invalid-argument", "messages must be a non-empty array.");
  }
  if (messages.length > 20 || messages.some(m => !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 200000)) {
    throw new HttpsError('invalid-argument', 'Invalid or oversized conversation.');
  }
  const model = typeof data.model === "string" && data.model ? data.model : "gpt-4o-mini";

  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages }),
    });
  } catch (err) {
    logger.error("OpenAI request failed", err);
    throw new HttpsError("unavailable", "AI provider unreachable.");
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    logger.error("OpenAI returned an error", { status: response.status, detail });
    throw new HttpsError("internal", `AI provider error (${response.status}).`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content ?? "";
  return { content };
});

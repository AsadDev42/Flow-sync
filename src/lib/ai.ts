import { db as client } from './backend';
import { backendMode } from './backend';
import { db } from './db';

/**
 * Model access for the AI Assistant (Phase 4i).
 *
 * There is exactly ONE model path: the `aiChat` Cloud Function
 * (functions/src/ai.ts), which holds the OpenAI key as a server-side
 * secret. API keys are NEVER stored in the browser — the pre-4i settings
 * dialog that accepted any key into localStorage (and marked 7 providers
 * "connected" without a test call) is gone (AUDIT B37).
 *
 * In local/demo mode there is no model at all: generateAIResponse throws
 * AiNotConnectedError, and the assistant UI answers from real workspace
 * data instead (src/lib/aiAssistant.ts) with that limitation stated
 * plainly. Nothing in this module fabricates a model answer.
 */

export class AiNotConnectedError extends Error {
  constructor(
    message = 'No AI model is connected. The assistant runs on workspace data only until Flow-sync is connected to Firebase with an OpenAI key on the server.',
  ) {
    super(message);
    this.name = 'AiNotConnectedError';
  }
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export const AI_SYSTEM_PROMPT =
  'You are the Flow-sync AI Assistant, an intelligent workspace assistant. ' +
  'Answer questions based ONLY on the provided workspace context. ' +
  'If the user asks to create a task, schedule a meeting, create a reminder, or perform an action, ' +
  'respond normally AND append a JSON block at the very end of your message wrapped in ```json ... ``` ' +
  'with the action details. For example: {"action": "create_task", "payload": {"title": "New Task", "description": "..."}} ' +
  'or {"action": "create_reminder", "payload": {"title": "Pay hosting", "due_date": "2023-12-01"}}. ' +
  'Keep answers concise and helpful.';

/** True when a real model call can be attempted (Firebase backend mode). */
export function isModelAvailable(): boolean {
  return backendMode === 'firebase';
}

/**
 * Calls the aiChat callable Cloud Function. The function requires a real
 * Firebase Auth session (request.auth) — until the auth phase replaces the
 * demo identity, a signed-in demo session will be rejected by the function
 * and that error is surfaced as-is rather than hidden.
 */
async function callAiChatFunction(messages: AiChatMessage[]): Promise<string> {
  if (import.meta.env.VITE_PAGES_DEMO === 'true') {
    throw new AiNotConnectedError('The public demo does not connect to a hosted AI model.');
  }
  const { firebaseApp } = await import('./firebase');
  if (!firebaseApp) {
    throw new AiNotConnectedError('Firebase is not configured, so the AI model cannot be reached.');
  }
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const fn = httpsCallable(getFunctions(firebaseApp), 'aiChat');
  try {
    const res = await fn({ messages });
    const content = (res.data as { content?: string } | undefined)?.content;
    if (!content) throw new Error('The AI model returned an empty response.');
    return content;
  } catch (err: any) {
    if (err instanceof AiNotConnectedError) throw err;
    const code = typeof err?.code === 'string' ? err.code.replace('functions/', '') : '';
    if (code === 'unauthenticated') {
      throw new AiNotConnectedError(
        'The AI service rejected the request: it needs a real Firebase sign-in, and this app still uses the demo identity. AI answers stay in workspace-data mode until real sign-in lands.',
      );
    }
    if (code === 'failed-precondition') {
      throw new AiNotConnectedError(
        'The AI service is deployed but no OpenAI key is configured on the server (OPENAI_API_KEY secret).',
      );
    }
    throw new Error(err?.message || 'The AI request failed.');
  }
}

/**
 * Workspace grounding context for the model, assembled from the real
 * repositories. Payroll data is deliberately never included: salary data
 * is Owner/Admin-only and must not leak into assistant context.
 */
export const getWorkspaceContext = async (workspaceId: string) => {
  try {
    const projectsList = await db.projects.list(workspaceId).catch(() => []);
    const tasksList = await db.tasks.listWorkspaceTasks(workspaceId).catch(() => []);
    const channelsList = await db.channels.list(workspaceId).catch(() => []);
    const meetingsList = await db.calendar.list(workspaceId).catch(() => []);
    const filesList = await db.files.list(workspaceId).catch(() => []);

    let remindersList: any[] = [];
    const { data: user } = await client.auth.getUser();
    if (user?.user) {
      remindersList = await db.reminders.list(workspaceId, user.user.id).catch(() => []);
    }

    return `
Workspace Context:
Projects: ${JSON.stringify(projectsList.map((p: any) => ({ id: p.id, name: p.name, status: p.status })))}
Tasks: ${JSON.stringify(tasksList.map((t: any) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.due_date })))}
Channels: ${JSON.stringify(channelsList.map((c: any) => ({ id: c.id, name: c.name })))}
Meetings: ${JSON.stringify(meetingsList.map((m: any) => ({ title: m.title, time: m.start_time, status: m.status })))}
Files: ${JSON.stringify(filesList.map((f: any) => ({ name: f.name, size: f.size_bytes, date: f.created_at })))}
Reminders: ${JSON.stringify(remindersList.map((r: any) => ({ title: r.title, due: r.due_date, status: r.status })))}
`;
  } catch (e) {
    console.error('Error fetching workspace context:', e);
    return 'Error fetching workspace context.';
  }
};

/**
 * Free-form generation against the connected model (Firebase mode only).
 * Used by the assistant chat (via aiAssistant.askAssistant) and the
 * generative helpers in Tasks/Calendar/Channels/Dashboard. In local/demo
 * mode it throws AiNotConnectedError — callers surface that honestly.
 */
export const generateAIResponse = async (
  prompt: string,
  workspaceId: string,
  systemPrompt: string = '',
  history: AiChatMessage[] = [],
): Promise<string> => {
  if (!isModelAvailable()) {
    throw new AiNotConnectedError();
  }
  const context = workspaceId ? await getWorkspaceContext(workspaceId) : '';
  const system = [AI_SYSTEM_PROMPT, systemPrompt, context].filter(Boolean).join('\n\n');
  const messages: AiChatMessage[] = [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: prompt },
  ];
  return callAiChatFunction(messages);
};

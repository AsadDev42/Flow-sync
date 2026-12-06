# AI Assistant

Phase 4i module. One assistant engine behind two surfaces — the `/ai`
page and the global ⌘K overlay — with conversations persisted as real
records and answers grounded in the workspace's own data. Spec:
`REQUIREMENTS.md` §13 (planning docs); flows: FLOWS §15. This phase
closes AUDIT **B37** (provider "Connect" accepted any key unvalidated,
6 of 7 providers could never generate, the default-provider choice was
neither saved nor used) and **B38** (global overlay: suggestion chips
sent stale/empty input, ⌘K opened nothing, no history or loading state).

## Where things live

| Piece | Location |
|---|---|
| Engine (mode routing, snapshot, responder) | `src/lib/aiAssistant.ts` |
| Model path (Cloud Function client, context) | `src/lib/ai.ts` |
| Server function | `functions/src/ai.ts` (`aiChat`, callable) |
| Repository (`db.ai`) | `src/lib/db.ts` (AI section) |
| Types | `src/lib/database.types.ts` (`AIConversation`, `AIMessage`) |
| Page | `src/pages/AIAssistant.tsx` (route `/ai`, sidebar "AI Assistant") |
| Global overlay | `src/components/GlobalAIAssistant.tsx` (mounted in `Layout`, ⌘K / Ctrl+K) |
| Dashboard widget | `src/pages/Dashboard.tsx` (`AIWidget` — "AI Workspace Summary") |
| Components | `src/components/ai/` (`AiMessageBubble`, `AiSuggestionChips`, `AssistantStatusBanner` — all with Storybook stories) |
| Tests | `src/lib/backend/phase4i.test.ts` |
| Security rules | `firestore.rules` — `ai_conversations` / `ai_messages` blocks (owner-only) |

## The two modes — and the honesty rule

The assistant's mode follows the **backend mode** (`src/lib/backend`);
there is no settings toggle and no per-user provider choice anymore.

- **Firebase mode (`model`)** — questions go to the `aiChat` callable
  Cloud Function, which holds the OpenAI key as a server secret
  (`OPENAI_API_KEY`). The client grounds the model with a workspace
  context assembled from the real repositories (`getWorkspaceContext`
  in `src/lib/ai.ts`) and passes recent conversation history. Model
  replies may end with a ` ```json ` action block; `parseModelAction`
  extracts it and the UI asks for confirmation before executing.
- **Local/demo mode (`local-demo`)** — there is **no model**, and the UI
  says so: an `AssistantStatusBanner` is always visible, assistant
  messages carry a "Computed from workspace data · demo assistant"
  caption, and `AiNotConnectedError` is the only thing free-form
  generation entry points (Task AI description/subtasks, Calendar
  meeting summary, Channels channel summary) can produce — they toast
  its message instead of faking output. The chat itself stays useful:
  `answerQuestion` answers from a live snapshot of the workspace's real
  data (below). Nothing is canned prose pretending to be a model.

## What the demo responder can answer (all computed, nothing invented)

`buildWorkspaceSnapshot` fetches, in parallel and failure-isolated,
through the existing repositories: workspace tasks
(`db.tasks.listWorkspaceTasks`), projects, approved leave, my leave,
my leave balances (`db.leaveBalances.forUser`), leave requests awaiting
my decision, my time entries, calendar events, my reminders.
`answerQuestion(question, snapshot, userId, now)` is a pure function
over that snapshot (unit-tested) and handles:

- **Tasks** — overdue list, due today, due this week (Mon–Sun), my open
  tasks, a by-status overview.
- **Leave** — who is on approved leave today / this week, my balances
  (from the computed Phase 4f summaries, including no-cap types), my
  requests, approvals waiting for me.
- **Time** — tracked today / this week / this month, summed with the
  Phase 4e time helpers.
- **Meetings** — today's and upcoming calendar events.
- **Projects** — active list, and past-due projects for
  "delayed/at-risk" questions.
- **Reminders** — my open reminders, overdue flagged.
- **Daily summary** — "What needs my attention today?" composes
  overdue + due today + meetings + on-leave + pending approvals + time
  tracked. The Dashboard AI widget asks exactly this question.
- **Action commands** — "Create a task: …" and "Remind me to … tomorrow /
  on friday" return a proposed action (see below); they never execute
  directly.
- Anything else gets the **honest fallback**: it states that no model is
  connected and lists what it *can* answer.

## Permission boundary — payroll is never read

The snapshot builder and the model context **never touch payroll data**
(`db.payroll`, pay profiles, runs, payslips). Salary data is
Owner/Admin-only (Phase 4g); excluding it from the assistant entirely —
for every role — is the simplest boundary that cannot leak. Asking the
assistant about salaries gets the standard fallback.

## Actions (confirmation-first, both surfaces)

A reply may carry one proposed action: `create_task`,
`create_reminder`, or `schedule_meeting`. On the page it opens a
confirmation dialog with a readable summary; in the overlay it renders
as an inline Confirm/Dismiss row. Execution goes through the normal
repositories (`db.tasks.create`, `db.reminders.create`,
`db.calendar.create`) — the same paths the UI uses, with the same
validation. A `create_task` with no project attaches to the first
project; with no projects at all it fails honestly ("Create a project
first") instead of writing a broken row.

## Data model

- `ai_conversations` — `id`, `workspace_id`, `user_id` (owner),
  `title`, `model?`, `is_pinned?`, `created_at`, `updated_at`. The repo
  stamps `updated_at` explicitly (the local backend doesn't) and the
  list orders by it.
- `ai_messages` — `id`, `conversation_id`, **`user_id`** (denormalized
  owner — `firestore.rules` scopes messages by it; the repo's callers
  always write it), `role` (`user` | `assistant`), `content`,
  `created_at`. Deleting a conversation deletes its messages first
  (repo-level cascade in `db.ai.deleteConversation`).

History is per user per workspace, shared by both surfaces: the overlay
opens the most recent conversation, so a chat started on `/ai`
continues under ⌘K and vice versa.

## Removed in this phase

- The provider settings dialog (7 providers, paste-a-key "Connect",
  default-provider selector) — B37. Browser-stored API keys
  (`onehive_ai_providers`) and localStorage chat history
  (`onehive_ai_chats`) are gone; keys live only in the Cloud Function
  secret.
- The "OneHive AI" branding in both surfaces — the assistant is
  "Flow-sync AI Assistant" (one product name).
- The global overlay's emoji suggestion chips (Lucide only now) and its
  stale-state send bug — B38. The overlay is also actually mounted now
  (it previously existed as an unmounted component).

## Known limits

- **Firebase mode is code-complete but not verified live.** There is
  still no Firebase project/keys (the standing Phase 2 blocker), and
  `aiChat` requires a real Firebase Auth session (`request.auth`) while
  the app still uses the demo identity in Firebase mode — the function
  will reject calls until the auth phase lands, and the client surfaces
  that rejection honestly rather than falling back silently.
- The demo responder understands the intent patterns listed above, not
  free-form language; anything outside them gets the honest fallback.
  Meeting creation is not parsed from chat in demo mode (use the
  Calendar) — only task and reminder commands are.
- Generative helpers elsewhere (Task description/subtask generation,
  Calendar meeting summary, Channels summary) need the model; in demo
  mode they report the not-connected state. The Dashboard summary
  widget is the exception — it asks the data-grounded daily-summary
  question, so it works in both modes.

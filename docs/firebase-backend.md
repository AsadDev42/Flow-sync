# Flow-sync Backend — Google Cloud / Firebase

Phase 2 foundation. The backend platform is **Firebase / Google Cloud**
(Firestore, Cloud Storage, Cloud Functions, Firebase Auth). There is no
Supabase code or SQL in the new backend; the legacy SQL lives in
`archive/sql/` and `archive/supabase-legacy/` for reference only.

The frontend still uses the demo user in this phase; wiring the frontend to
Firebase Auth/Firestore happens behind `VITE_BACKEND_MODE` (see Local dev).

## Firestore collection model

All collections are **top-level**, named after the legacy tables they replace
(same name in almost every case). Documents denormalize `organization_id`
and/or `workspace_id` so security rules and queries stay simple. Child docs
(subtasks, comments, reactions, …) carry the parent chain's `workspace_id`
denormalized onto them.

| Collection | Replaces legacy table | Key fields |
|---|---|---|
| `profiles` | `profiles` | doc id = auth uid; `email`, `full_name`, `avatar_url`, `organization_ids[]` |
| `organizations` | `organizations` | `name`, `slug`, `logo_url`, `industry`, `size`, `created_by` |
| `organization_members` | `organization_members` | doc id = `{userId}_{organizationId}`; `user_id`, `organization_id`, `role` (`Owner`/`Admin`/`Member`) |
| `workspaces` | `workspaces` | `organization_id`, `name`, `description`, `icon`, `color`, `is_private`, `created_by` |
| `workspace_members` | `workspace_members` | `workspace_id`, `user_id`, `role` (roster/display; access derives from org membership) |
| `workspace_settings` | `workspace_settings` | doc id = workspace id; settings fields |
| `workspace_invites` | `workspace_invites` | `workspace_id`, `email`, `role`, `invited_by`, `status` |
| `projects` | `projects` | `workspace_id`, `organization_id`, `name`, `status`, `created_by` |
| `project_members` | `project_members` | `project_id`, `workspace_id`, `user_id`, `role` |
| `tasks` | `tasks` | `project_id`, `workspace_id`, `title`, `status`, `priority`, `assignee_id`, `due_date`, `position` |
| `subtasks` | `subtasks` | `task_id`, `workspace_id`, `title`, `is_done`, `position` |
| `task_comments` | `task_comments` | `task_id`, `workspace_id`, `user_id`, `content` |
| `task_attachments` | `task_attachments` | `task_id`, `workspace_id`, `file_id`/`storage_path`, `name` |
| `channels` | `channels` | `workspace_id`, `name`, `is_private`, `created_by` |
| `channel_members` | `channel_members` | `channel_id`, `workspace_id`, `user_id` |
| `messages` | `messages` | `channel_id`, `workspace_id`, `user_id`, `content`, `created_at` |
| `message_reactions` | `message_reactions` | `message_id`, `channel_id`, `workspace_id`, `user_id`, `emoji` |
| `folders` | `folders` | `workspace_id`, `name`, `parent_id` |
| `files` | `files` | `workspace_id`, `folder_id`, `name`, `storage_path`, `size`, `mime_type`, `uploaded_by` |
| `calendar_events` | `calendar_events` | `workspace_id`, `title`, `starts_at`, `ends_at`, `created_by` |
| `calendar_event_participants` | `calendar_event_participants` | `event_id`, `workspace_id`, `user_id`, `response` |
| `reminders` | `reminders` | `workspace_id`, `user_id`, `title`, `remind_at`, `is_done` |
| `reminder_schedules` | `reminder_schedules` | `workspace_id`, `user_id`, `cron`/`rrule`, `title` |
| `notifications` | `notifications` | `user_id` (recipient), `type`, `title`, `body`, `is_read`, optional `email_to`, `created_at` |
| `activity_logs` | `activity_logs` | `workspace_id`, `organization_id`, `user_id`, `action`, `entity`, `created_at` (append-only) |
| `ai_conversations` | `ai_conversations` | `user_id`, `title`, `model`, `created_at` |
| `ai_messages` | `ai_messages` | `conversation_id`, `user_id` (owner, denormalized), `role`, `content` |
| `screen_recordings` | `screen_recordings` | `user_id`, `workspace_id`, `storage_path`, `duration`, `created_at` |
| `sop_documents` | `sop_documents` | `workspace_id`, `title`, `content`, `updated_by` |
| `integrations` | `integrations` | `workspace_id`, `provider`, `config` (admin-write only) |
| `time_entries` | `time_entries` | `user_id`, `workspace_id`, `project_id`, `task_id`, `started_at`, `ended_at` |
| `leave_types` | `leave_types` | `workspace_id`, `organization_id`, `name`, `days_per_year`, `is_paid` |
| `leave_balances` | `leave_balances` | `user_id`, `leave_type_id`, `workspace_id`, `balance_days`, `used_days` |
| `leave_requests` | `leave_requests` | `user_id`, `workspace_id`, `leave_type_id`, `start_date`, `end_date`, `status`, `approver_id` |
| `pay_profiles` | `pay_profiles` | `user_id`, `organization_id`, `basic_salary`, `currency`, `effective_from` |
| `salary_components` | `salary_components` | `organization_id`, `name`, `kind` (earning/deduction), `type` (fixed/percent_of_basic), `amount` |
| `payroll_runs` | `payroll_runs` | `organization_id`, `workspace_id`, `period_start`, `period_end`, `status` |
| `payroll_items` | `payroll_items` | `payroll_run_id`, `user_id`, `organization_id`, `gross`, `total_deductions`, `net` |
| `payslips` | `payslips` | `payroll_item_id`, `user_id`, `organization_id`, `storage_path` |
| `advances` | `advances` | `user_id`, `organization_id`, `amount`, `status`, `requested_at` |

Composite indexes live in `firestore.indexes.json` (messages by channel +
time, tasks by project + position, notifications by user + time, leave
requests by workspace + status, plus a few reporting indexes).

## Security model (summary)

Full rules: `firestore.rules`, `storage.rules`. Deny-by-default everywhere.

- **Org-scoped access.** A user can touch a doc only if they are a member of
  the organization that owns it — directly via `organization_id`, or via the
  `workspace_id` → workspace doc → its `organization_id`. Membership is the
  `organization_members/{userId}_{organizationId}` doc.
- **Profiles.** Own doc read/write; profiles are readable between users who
  share an organization (via `organization_ids` on the profile).
- **Payroll is admin-only.** `pay_profiles`, `salary_components`,
  `payroll_runs`, `payroll_items`, `payslips`, `advances` require the
  caller's org role to be `Owner` or `Admin`. Sole exception: a member may
  **read their own payslips** (`payslips.user_id == uid`).
- **Leave.** Requesters create/read their own `leave_requests`; the doc's
  `approver_id` and org admins can read and update (approve/reject).
- **Activity logs** are append-only (create/read for members, no update/delete).
- **Storage** is private by default: `/users/{uid}/**` is owner-only;
  `/workspaces/{workspaceId}/**` currently requires sign-in only — org
  membership for bytes is enforced in this phase via the `files` Firestore
  rules plus signed URLs issued by Cloud Functions, and will be hardened with
  cross-service Firestore lookups in Storage rules before launch (noted in
  `storage.rules`).

## Cloud Functions (`functions/`)

TypeScript, Node 20, firebase-functions v6 (v2 API) + firebase-admin.

| Function | Type | Purpose |
|---|---|---|
| `health` | HTTPS `onRequest` | Returns `{ ok: true, service: "flowsync-functions" }`. |
| `aiChat` | Callable | Proxies chat to OpenAI server-side using the `OPENAI_API_KEY` secret; throws `failed-precondition` ("AI provider not configured") when the secret is unset. |
| `payrollCompute` | Callable | Validates the payload and returns `computePayrollItem(...)` — the pure payroll math (fixed / %-of-basic components, unpaid-leave per-day deduction, overtime), unit-testable without Firebase. |
| `onNotificationCreated` | Firestore trigger (`notifications/{id}`) | Emails the recipient via Resend when the doc carries `email_to`; no-ops gracefully without `RESEND_API_KEY`. |
| `onInviteCreated` | Firestore trigger (`workspace_invites/{id}`) | Sends the invite email via Resend; same graceful no-op behavior. |

Secrets are declared with `defineSecret` and must be set with
`firebase functions:secrets:set OPENAI_API_KEY` / `RESEND_API_KEY`.
No secret ever reaches the client bundle.

## Local development

Prerequisites: Firebase CLI, Java (for the Firestore emulator), Node 20.

```bash
cd functions && npm install && npm run build   # compile functions once
firebase emulators:start                        # from repo root
```

Emulator ports (from `firebase.json`): Firestore **8085** (8080 is the Vite
dev server), Auth **9099**, Storage **9199**, Functions **5001**. Emulator UI
is disabled.

Frontend env (`.env.local`, not committed):

```
VITE_BACKEND_MODE=firebase        # or "demo" for the mock/demo-user mode
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

## What Asad must provide later

1. **A Firebase project** (Google Cloud) — project id, and a registered **Web
   app** in it, giving the `VITE_FIREBASE_*` config values above.
2. **Billing enabled** on the project (Blaze plan) — Cloud Functions and
   scheduled/egress usage require it.
3. **Secrets**: OpenAI API key (`OPENAI_API_KEY`) for `aiChat`, Resend API
   key (`RESEND_API_KEY`) plus a verified sending domain (and `RESEND_FROM`)
   for email. Until then both features degrade gracefully as described above.
4. Later hardening decisions: enabling cross-service rules for Storage,
   App Check, and the production hosting target (Vercel — intentionally not
   configured in `firebase.json`).

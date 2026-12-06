# Integrations

Phase 4j module. The `/integrations` page rebuilt on a real repository
(`db.integrations` / `db.apiKeys`) with an honesty rule that replaces
the old demo catalogue: **an integration is only shown as connected
when a real configuration record exists, and only shown as verified
when a real connection check has passed.** Spec: `REQUIREMENTS.md`
§13 (planning docs); flows: FLOWS §16. This phase closes AUDIT
**B40** (all 25 catalogue entries were demo records — the OAuth dialog
admitted "for demo purposes, we'll record the connection", Sync only
bumped `last_synced`, API keys were stored unvalidated in plaintext).

## Where things live

| Piece | Location |
|---|---|
| Catalogue + pure helpers (status mapping, verification checks, secret generation/hashing) | `src/lib/integrations.ts` |
| Repositories (`db.integrations`, `db.apiKeys`) | `src/lib/db.ts` (Integrations section) |
| Types | `src/lib/database.types.ts` (`IntegrationRecord`, `ApiKeyRecord`) |
| Page | `src/pages/Integrations.tsx` (route `/integrations`, sidebar "Integrations") |
| Card component | `src/components/integrations/IntegrationCard.tsx` (+ Storybook stories) |
| Calendar banner | `src/pages/Calendar.tsx` ("External calendar sync" — state-driven, see below) |
| Tests | `src/lib/backend/phase4j.test.ts` |
| Security rules | `firestore.rules` — `integrations` / `api_keys` blocks (members read, admins write) |

## The catalogue — fewer, real

The catalogue is a typed constant (`INTEGRATION_CATALOGUE` in
`src/lib/integrations.ts`), not a hardcoded page list. Seven providers:

| Provider | Type | Availability in demo mode | Check |
|---|---|---|---|
| Slack | OAuth | **Requires live backend** — notifications bridge; OAuth + server-side posting can't run in demo mode | — |
| Google Calendar | OAuth | **Requires live backend** — two-way sync needs Google OAuth | — |
| Google Drive | OAuth | **Requires live backend** — file picker needs Google OAuth | — |
| GitHub | API token | Connectable — admin pastes a personal access token | **Real**: `GET api.github.com/user` |
| Zoom | API credentials | Connectable as configuration (Server-to-Server OAuth account id / client id / secret) | None in demo mode — Zoom calls run from the live backend; the card says so |
| Resend (email) | API key | Connectable — API key + from address/name | **Attempted**: `GET api.resend.com/domains` (may be browser-unreachable → inconclusive, never faked) |
| Stripe | — | **Coming soon** — arrives with the Billing phase (Phase 4l), where its keys are configured; listed so the catalogue is complete, with no connect action | — |

The rest of the old 25-item catalogue (Discord, Teams, Figma, Jira,
Zapier, …) is **gone**, not relabelled — per §13, the catalogue ships
fewer, real integrations. **GoHighLevel is not in the catalogue and
never will be**: it was removed entirely in Phase 2.

OAuth providers have **no Connect button at all** in demo mode. The
card shows what is needed (live Firebase backend + OAuth) instead of
recording a fake connection.

## Status model

One stored row per (workspace, provider) in `integrations`; no row
means **Not connected**. Stored rows map to display status through
`effectiveStatus` (`src/lib/integrations.ts`):

- `configured` — a credentials/config record exists; no successful
  check yet. Legacy pre-4j rows (stored status `active`, written by
  the old fake flow) also map here — they were never verified, and
  are never surfaced as verified.
- `verified` — a real check (below) passed; the card shows the check
  detail and "Last checked …".
- `error` — the last check definitively failed (e.g. GitHub rejected
  the token, HTTP 401); the failure detail is shown.

Connecting **never auto-verifies**: `db.integrations.connect` only
stores the record (validating required fields first, and refusing
providers whose catalogue availability is not `connectable`).
Verification is the separate explicit `db.integrations.verify` step;
editing a config (`updateConfig`) resets verification to `not_run`
and status to `configured`. An inconclusive re-check never downgrades
a previously `verified` record.

There is **no Sync button and no `last_synced` fiction** anymore —
nothing in this phase moves data for any provider, so the UI doesn't
claim to. What the old UI called sync is now the honest Verify step.

## Verification checks (`runVerification`)

Pure, never throws; returns `verified` / `failed` / `inconclusive`
with a human-readable detail that is persisted on the record
(`config.verification = { status, checked_at, detail }`):

- **github** — `GET https://api.github.com/user` with the stored
  token. 200 → verified (detail names the account login). 401/403 →
  failed. Network/CORS failure → inconclusive ("could not reach
  GitHub from the browser").
- **resend** — `GET https://api.resend.com/domains` with the stored
  key. 200 → verified. 401/403 → failed. Unreachable → inconclusive,
  with copy that says the API may not be reachable from a browser.
- **webhook_post** — POSTs a real `{ type: 'flowsync.test', … }`
  payload to the webhook URL. 2xx → verified. Other HTTP status →
  failed with the status. Network/CORS failure → inconclusive (the
  copy notes this does not prove the URL is wrong).
- **none** (Zoom) — no check is defined; the card states plainly that
  no automatic check runs for this integration in demo mode.

## Developer tier — webhooks + API keys

Per §13 ("Webhooks + REST API tokens as a developer tier"), both live
on the same page, below the catalogue:

**Outgoing webhooks** are `integrations` rows with
`provider = 'webhook'` (multiple per workspace, user-named). Config:
`{ url, events, signing_secret_hash, signing_secret_prefix,
verification }`. Events come from `WEBHOOK_EVENTS` (task.created,
task.completed, message.sent, leave.requested, leave.approved,
payroll.finalised, sop.published). Creating a webhook generates a
`whsec_…` signing secret: **only its SHA-256 hash and a 12-char
prefix are stored**; the plaintext is shown **once** in a
shown-once dialog. "Send test event" runs the `webhook_post` check
for real. Honest limit, stated on the page: in demo mode webhooks
are registered records — **event delivery runs from the live
backend**, so no events are delivered until Firebase mode exists.

**REST API keys** live in their own `api_keys` collection:
`{ name, key_prefix, key_hash, status: 'active' | 'revoked',
created_by, created_at, last_used_at, revoked_at }`. Creating a key
returns a `fsk_live_…` secret **once**; only its SHA-256 hash is
stored. Revoking marks the row `revoked` (kept for audit, never
deleted). Regenerating revokes the old row and issues a new active
key with a new secret — the old secret is invalidated by the
revocation, and the UI says so. (There is no public REST API
consumer in demo mode; keys are the stored credential records the
live API will check hashes against.)

## Email state (Resend)

The Resend record *is* the workspace's email configuration state —
`db.integrations.emailStatus(workspaceId)` derives it from the same
record the catalogue card manages, and the page's email callout shows
it. Copy is consistent with the Phase 4a invite stub:

- Not configured → invites and notification emails are not
  configured; **invites use shareable copy-links** (the working
  path since Phase 4a).
- Configured/verified → the configuration is recorded, **and** the
  copy still states that actual sending runs server-side (the
  `onInviteCreated` Cloud Function in `functions/src/email.ts`,
  using its Resend secret) in live mode — recording a key here does
  not make demo-mode invites send email, and the UI never claims it
  does.

## Calendar banner

The Phase 4c placeholder ("External calendar sync isn't connected
yet — it arrives with the Integrations phase", with a disabled
button) is replaced by a state-driven banner that reads the real
`google_calendar` record via `db.integrations.get`: not connected
(the demo-mode truth, with the OAuth/live-backend explanation and a
working link to `/integrations`), configured-but-unverified, or
verified — each with copy that matches the record, and no text
promising a future phase.

Settings → Integrations is now just an honest pointer card to
`/integrations` (react-router navigation); the dead fake
"Custom App Connected" handler and its localStorage catalogue state
were removed from `Settings.tsx`.

## Data model

- `integrations` — `id`, `workspace_id`, `name`, `provider`,
  `status` (`configured` | `verified` | `error`), `config` (provider
  fields + `verification`; webhook rows add `url`, `events`,
  `signing_secret_hash`, `signing_secret_prefix`), `created_by`,
  `created_at`, `updated_at`. Singleton per provider except
  `webhook`, which is multi-row.
- `api_keys` — see above. Hash-only storage.

## Security

`firestore.rules`: `integrations` and `api_keys` are members-read /
admins-write (unchanged model from Phase 2; the `api_keys` block is
new in this phase). Only hashes of API keys and webhook signing
secrets are ever stored. Provider credentials (GitHub token, Resend
key, Zoom secret) sit in the integration record's `config`, readable
by workspace members under the Phase 2 rules model — the UI only
ever displays them masked (`maskSecret`). Tightening config reads
to admins is a recorded follow-up for the live-backend phase, not
silently changed here.

## Removed in this phase

- The 25-item hardcoded catalogue with brandfetch hotlink icons,
  the "For demo purposes, we'll record the connection" OAuth
  dialog, the fake Sync button, the "Custom Integration" flow, and
  the plaintext unvalidated API-key storage — B40.
- The old page's raw-palette styling (`glass-panel`, green/red
  utility classes) — the page and card use M3 semantic tokens and
  Lucide icons only.
- Settings' dead localStorage integrations catalogue + fake
  custom-app connect handler.

## Known limits

- **OAuth integrations cannot connect in demo mode** — Slack,
  Google Calendar and Google Drive need the live Firebase backend
  (still blocked on a Firebase project + keys from Asad, the
  standing Phase 2 blocker) plus real OAuth apps. Their cards say
  exactly this; no connection state is faked meanwhile.
- **No data sync exists yet for any provider.** GitHub/Resend
  verification proves the credential works; it does not import
  anything. Sync that moves data lands with the live backend.
- **Webhook delivery and REST API request handling are live-backend
  work.** This phase ships the records, secrets lifecycle and test
  event; delivery/consumption need the Cloud Functions runtime.
- **Zoom is configuration-only** until the live backend can run its
  Server-to-Server OAuth flow.
- **Stripe is deliberately untouched** — it is configured in the
  Billing phase (Phase 4l), per the spec's billing section.
- Browser-side checks are subject to CORS: a provider whose API
  isn't browser-reachable yields an *inconclusive* result, recorded
  as such — never upgraded to verified.

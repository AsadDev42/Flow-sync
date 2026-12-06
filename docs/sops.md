# SOPs & Knowledge

Phase 4h module. The workspace's standard operating procedures and policy
documents: a searchable library, a real reading view, and share links that
open the document itself. Spec: `REQUIREMENTS.md` §13 (in the planning
docs); flows: FLOWS §14. This phase closes AUDIT **B42** (SOPs had no
reading view; Share copied the page URL instead of a document link).

## Where things live

| Piece | Location |
|---|---|
| Repository (`db.sops`) | `src/lib/db.ts` (SOPs section) |
| Content parsing + helpers (pure) | `src/lib/sopContent.ts` |
| Types | `src/lib/database.types.ts` (`SopDocument`) |
| Library page | `src/pages/SOPs.tsx` (route `/sops`, sidebar "SOPs") |
| Reading view | `src/pages/SopReader.tsx` (route `/sops/:sopId`) |
| Components | `src/components/sops/` (`SopDocumentCard`, `SopContentView`, `SopEditorDialog`, `sopUtils` — all with Storybook stories) |
| Tests | `src/lib/backend/phase4h.test.ts` |
| Security rules | `firestore.rules` — `sop_documents` block |

## Data model (Firestore collection `sop_documents`)

One document per SOP, scoped by `workspace_id`:

- `title` — required; blank titles are rejected by the repo.
- `category` — free text. Five defaults are offered in the editor
  (`Company SOPs`, `Privacy Policies`, `Terms & Conditions`,
  `Job Descriptions`, `Onboarding Documents` — `DEFAULT_SOP_CATEGORIES` in
  `src/lib/sopContent.ts`), and editors can create new categories; the
  library sidebar is the union of the defaults and the categories actually
  present, each with a real count.
- `content` — the procedure body as plain text with a light authoring
  convention (below). There is deliberately no rich-text/HTML storage.
- `created_by` — the author's profile id. The repo enriches list/detail
  reads with the author's profile (`profiles`: name, avatar) client-side —
  no embedded joins.
- `version` — starts at **1** on create and increments by 1 on **every**
  repo update. `version_note` — what changed in that version (the editor
  asks for it on each save; a create without one records
  `Initial version`). The reader shows the current version and its note
  ("Latest change: …").
- `created_at` / `updated_at` — the library sorts by
  `updated_at ?? created_at`, newest first.

## Authoring convention & the reading view

`parseSopContent()` (pure, unit-tested) turns the plain-text body into
structured blocks that `SopContentView` renders as a calm, Notion-like
reading page:

| You type | It renders as |
|---|---|
| `# Title` | Level-1 heading |
| `## Section` (or `###`) | Level-2 heading |
| Consecutive `1.` / `2.` … lines | A step-by-step list with numbered markers |
| Consecutive `- ` / `• ` lines | A bulleted list |
| Any other consecutive lines | One paragraph |

The reader (`/sops/:sopId`) shows the category, author (avatar + name),
last-updated date, version, and an estimated reading time
(`sopReadingMinutes`, words ÷ 200). A document with no body shows an
honest "no written procedure" state rather than a blank page.

## Repository API (`db.sops`)

- `list(workspaceId)` — all SOPs in the workspace, newest-updated first,
  authors enriched.
- `getById(id)` — one enriched SOP, or `null` when it doesn't exist (the
  reader turns that into its not-found state).
- `create({ workspace_id, title, category, content, created_by, version_note? })`
  — sets `version: 1`.
- `update(id, { title?, category?, content?, version_note? })` — patches
  only the given fields, bumps `version`, refreshes `updated_at`; throws
  `SOP not found` for a missing id.
- `delete(id)`.

## Sharing

Share (on the library card, in its menu, and in the reader) copies
`{origin}/sops/{documentId}` — a deep link that opens **that document's**
reading view. This is the B42 fix: the old behaviour copied the library
page URL. Links are workspace-internal: the reader route sits behind the
app's normal auth/workspace checks, so a link only opens for signed-in
members of the workspace — there is no public/anonymous SOP access.

## Permissions & security

- **UI gate:** create/edit/delete controls are shown only to
  `Super Admin`, `Owner`, `Admin`, and `Manager` workspace roles
  (`canEditSops` in `sopUtils.ts`). Everyone else gets a read-only
  library and reader.
- **Firestore rules:** `sop_documents` reads are org/workspace-scoped
  (`existingInScope()`); writes are **admin-scoped**
  (`incomingAdminScoped()` / `existingAdminScoped()`), per REQUIREMENTS
  §13's "Admin roles" CRUD — the same pattern as `integrations`. Note the
  Phase 2 membership convention: at the org level the rules know
  Owner/Admin/Member, so in a live Firebase deployment SOP writes require
  an org Owner/Admin; the richer workspace roles apply in the UI and in
  local demo mode.

## Deliberately NOT built (not in the spec)

- **Read acknowledgements** ("I have read this SOP" tracking) —
  REQUIREMENTS §13 does not ask for them, so they were not invented. If
  they are ever specified, they belong in a separate `sop_acknowledgements`
  collection computed from real records.
- **Attachments** — §13 does not call for SOP attachments (unlike leave
  requests, §11). If specified later, uploads must use the Phase 4d
  storage scheme (`workspaces/{workspaceId}/…` via
  `src/lib/storagePaths.ts`).
- **Full version history** — only the current version number and its note
  are kept; past bodies are not retained.

## Known limits

- Content is plain text with the heading/step/list convention above — no
  WYSIWYG editor, tables, or inline images in v1.
- The category sidebar always lists the five default categories (with
  real counts, including 0) alongside any custom categories in use.
- For Client-role users the sidebar hides the SOPs item (the Layout's
  existing client-role filter allows Messages/Calendar/Files only); the
  `/sops` route itself remains reachable by direct link.

## Review plan (browser-local pilot)

Open an existing SOP and choose **Set review plan** to assign an active workspace member and a review-by date. The assigned owner uses **Mark reviewed** after reading the current version and chooses the next review date. The SOP list shows the date and status and can filter to **Needs review**, which includes overdue and due-today plans. A content update invalidates the previous version’s reviewed status; it does not remove the prior review date from the reader.

The plan is saved with the same SOP record in this browser’s demo database. The reader can still open overdue content; review does not publish, unpublish, hide, approve, or send a notification. Review writes are disabled in Firebase pending a production schema, authentication, and authorization review.

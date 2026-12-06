# FlowSync: usable at 300 people

Release scope is the sample workspace, separate from staging or production. Tests exercise records, not 300 simultaneous browser sessions. Product name and mark are consistent across the site, sign-in entry, workspace header and browser tab; Material components and real workspace logos are preserved.

## Release behavior

- Quick find opens exact projects and tasks, limits results, and respects the current workspace and visible projects. It is not a private-message, file or people index.
- Reactions work in channels, thread drawers, and DMs; selecting again removes your own reaction. Following a channel thread shows new reply counts in that channel and clears them on open. These are demo browser flows, not push notification/cross-device proof.
- Board calendar and list agree on local due dates; keyboard can open a list row and expand the day's extra tasks. Renaming a display column does not change the status used by the Review queue.
- Task details show Waiting on and Blocking. Adding a link rejects cycles, self-links and duplicates. The demo task-detail advance guard is not a board-wide or server-side workflow rule.
- Request form captures a bug, creative brief, or help request and creates one task in the chosen visible project. It does not advertise a public or configurable form builder.
- Old and overnight time entries can be opened, edited, and reconciled with reports/CSV. Report UI limits team attendance/reporting to eligible roles; this is not production authorization.
- Recording library accepts MP4, exposes visible playback, and copies a workspace file link, not an expiring preview URL.
- Team invite/action recovery and mobile assistant history actions are tested; no real email, payments or providers were activated.

## Approved follow-on work

| Work | Proper end-to-end bar |
|---|---|
| Workspace-wide search | Add authorized file, person, and message search; prove private records don't leak in results or direct links; include useful filters. |
| Follow thread and delayed messages | Add secure cross-device state and delivery; delayed messages need time zone, edit/reschedule/cancel, status, retries and a permission recheck at send time. |
| Task dependencies and intake | Enforce key workflow changes across views and server; offer project-owned configurable forms with duplicate prevention and explicit confirmation. |
| Rule automation | Explicit triggers, conditions, action preview, permission checks, run history and retry; no background or unbounded demo automation. |
| Chat Catch-up | Consolidate mentions/DMs/unread channel activity; jump to first unread and return to the same queue position; keep read/unread state predictable. |
| My Approvals | Assign leave/timesheet items to eligible approvers only; preview change, approve or return with a reason, and lock approved timesheet version. |
| Safe bulk task updates | Preview exact changes and excluded records, require confirmation, provide a per-task result and safe reversal where possible. |
| Verified SOPs | Keep published instructions readable until an assigned reviewer approves the draft; show owner, last verified date and overdue queue. |
| Guided offboarding | Preview and reassign open work before suspension; preserve past authorship and record who made the change. |

Real identity/permission tests, payment sandbox, load testing and provider delivery need an authorized staging target with test accounts and clean sample data.

## Follow-up: clearer pages and Chat Catch-up

In the sample, **Chat Catch-up** opens the exact first unread item in an allowed channel or DM and relies on the existing read flow. It is not a server-synchronized queue. Keep one overview link on the Dashboard; the attention preview shows how many items it lists. Empty/filtered Projects has one create action and a separate recovery path. Reports keeps the global tracker action rather than repeating it inside the empty card. Video Recording keeps its own Record Screen button; global recording already in progress is not discarded. The AI assistant keeps its demo disclaimer next to the composer.

Weekly timesheet review has a tested domain model for locked snapshots, assigned decisions and preserved revisions. The persistent adapter and employee/manager screens are still pending, so this is not **My Approvals** yet.

# FlowSync: one company workspace, with different starting points

## The product decision

Keep all modules. Connect the workflows instead of turning the sidebar into a list of unrelated pages. Use one record for a task whether it is shown in a project, list, board, calendar or review queue. A channel message can create work, but chat is not the only place to find that work later. Documents and files can be referenced at the point of work without being cloned into threads.

| Sidebar group | Preserved modules | What belongs here |
|---|---|---|
| Work | Dashboard, Projects, Tasks, Task Board | How work is assigned, delivered and reviewed. |
| Chat | Channels, Messages | Conversation and collaboration, with tasks linked from a message. |
| Knowledge & files | SOPs, Files, Video Recording | Read, find, author or review reusable company context. |
| Daily tools | Calendar, Reminders, AI Assistant | Lightweight actions during the workday. |
| Operations | Time Tracker, Reports, Leave, Payroll | Personal records, manager approvals and permitted admin workflows. |
| Administration / settings | Team, Integrations, Billing, Settings | Workspace configuration, access, connections and commercial controls. |
| Global tools | Notifications, Workspace Guide, Quick AI, account menu | Available without losing the current work context. |

## What to borrow, and what to avoid

These are qualitative patterns from a small set of firsthand reviews, not frequency estimates or a claim that FlowSync outperforms either product.

- [ClickUp user reviews](https://www.capterra.com/p/158833/ClickUp/reviews/) value switching among work views, custom workflow organization and linked docs. They also describe visual clutter, steep onboarding and slower use of large, complex views. Keep List and Board as views of one task, default to simple role-specific starting points, and defer advanced controls until needed. Measure large views before promising scale.
- [Slack user reviews](https://www.capterra.com/p/135003/Slack/reviews/) value organized, searchable channels and threads. Reviews also describe notification noise and trouble finding context or action items once discussion gets busy. Keep an inbox for actual events, separate read state from action state, link to the source and destination rather than sending people to a generic page, and put mentions or assigned decisions ahead of ambient activity.
- [ClickUp workspace roles](https://help.clickup.com/hc/en-us/articles/25710132309655-Owner-admin-and-member-type-user-roles), [Slack roles](https://slack.com/help/articles/360018112273-Types-of-roles-in-Slack), and [Notion sharing](https://www.notion.com/help/sharing-and-permissions) separate organization administration from daily collaboration. Apply that distinction to FlowSync: role presets determine where users start; workspace, project, channel and document relationships determine what they may access. Hiding links is not a security boundary.

## Who sees the next step

The **product model** below is the permission design to enforce on the server before real teams are onboarded. The current Pages site exercises role layouts and sample workflows, not actual independent memberships or authorizations.

| Role | Default experience | Receives or acts on | What must not become an automatic grant |
|---|---|---|---|
| Platform Super Admin | Platform health, tenant operations and access audits; current demo still uses a sample workspace Super Admin | Tenant setup and exceptional operational escalation | Customer content, payroll, messages or files. Use separately approved, audited support access if ever needed. |
| Workspace Owner | Organization control, Team, billing, workspace administration | Ownership actions, policy and unresolved operational escalations | A bypass of auditing or approval flows. |
| Workspace Admin | Team directory, membership and operational controls | Workspace invites, role assignments and configured policies; payroll only with explicit scoped permission | Another workspace’s records or a direct transfer of ownership. |
| Manager / Team Lead | Projects, task review, assigned approvals and team reports | Work routed to that manager and their assigned leave queue | Salaries, bank data and private requests unrelated to the reporting line. |
| Member | My Work, Channels, Messages, own time and requests | Assigned tasks, review feedback, mentions, decisions on their leave and their payslips | Team-wide configuration or colleagues’ private records. |
| Client / Guest | Explicitly shared projects, conversations, documents and calendar events | Updates on the work they were invited into | Internal team, operations, payroll or tenant-wide search. |

### Workflow acceptance

| Workflow | Start → hand-off → completion | Acceptance before calling it production-ready |
|---|---|---|
| Message → task | A teammate chooses a project and title; the task goes to a permitted assignee; review/result lives on the task; source is shown only when the viewer may open it. | Reload both records, test across authorized and non-member accounts, ensure private text never becomes public by default. |
| Task review | Assigned person starts, attaches evidence and sends to review; reviewer opens Queue, returns feedback or completes; board and list agree. | Verify queue, code/storage permission, comments, files, notifications, review decision and reload across devices. |
| Leave | Employee requests; persisted approver receives it; decision updates balances and sends a result to requester. No self-approval affordance. | Read [Leave role flow](leave-role-flow.md). Verify employee/manager identities, fallback/absence, audit, and private record access. |
| Time and reports | Employee starts/stops timer, saves entry, sees own timeline/report; permitted manager reviews totals or exports. | Test access to individual time and team exports separately; timezone, paused timer, duplicate sessions and reload. |
| Payroll | Payroll operator drafts, verifies hours/leave/adjustments, approves/finalises, employee sees own payslip. | Separate prepare/finalise capabilities, log amendments, keep payments independently verified and payout/bank data segregated. |
| Knowledge and media | Author creates, reviewer checks and publishes; people find or download what’s shared with them. | Test revision history, viewer permissions, revoked links, storage rules and sharing on both mobile and PC. |
| Notifications | Event resolves workspace and recipient; users see inbox/bell and open a permitted destination; read/unread sticks. | Treat read status as personal. Verify mention, assignment, review, leave and payroll notification templates, missing targets, deduplication, quiet hours and real delivery. |
| Integrations and MCP | Admin sees available connectors and prerequisites. Local demo MCP reads an explicit one-workspace snapshot. | Live credentials stay server-side. Require OAuth and permission approval, scoped tokens, audited calls, per-tenant limits, retries, and revoke. |

## Connectors and technical direction

There are **seven** provider entries in the current catalogue: Slack, Google Calendar, Google Drive, GitHub, Zoom, Resend and Stripe. A catalogue entry is not a working connection. Build Google Workspace and GitHub server-side first for scheduling/document/development hand-offs. Add Slack migration or bridge by tenant opt-in; avoid duplicate chat notifications. Resend handles transactional email when a sender is verified; Stripe is billing, not payroll payout. Zoom is optional. See [local FlowSync MCP](../mcp/README.md) for read-only task/project tools; do not use the demo for sensitive data.

Keep React/TypeScript and the current component tokens while the team verifies the workflow and measures bottlenecks. Swapping the entire stack doesn't resolve authorization, stale states or notification routing. Use authenticated domain APIs and queued notification work with deduplication. Keep list payloads paginated; virtualize dense work and chat views; add indexes around workspace, recipient, project and last-activity. Revisit the backend if transaction consistency, tenant isolation or measured query latency require it.

Do separate seeded runs for 5, 10, 100, 200 and 1,000 members. Measure task list, inbox and chat p95, concurrent edits and paginated export; include role fixtures, negative permission assertions and cross-device persistence. Ramp slowly on a staging backend, not the public demo. Numbers are verification targets, not capacity claims. Use [the launch checklist](launch-checklist.md) before onboarding real teams.

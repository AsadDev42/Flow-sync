# FlowSync product workflow audit

Review of the public Pages demo and source routes. The demo runs on browser-local,
fictional data. It is not a hosted identity, payroll, billing, AI, email or
integration deployment. A visible route or control alone does not count as a
working workflow. We used the following release rules:

1. Give each view a clear next action and keep it near the context it uses.
2. Keep permission checks, selection and workspace scoping intact. Do not add a
   mock action where the persistence or provider connection does not exist.
3. Design empty, filtered, unavailable and failed states separately. A failed
   read is not an empty workspace. Destructive controls require confirmation.
4. Preserve the existing graphite rail, neutral shared surfaces and logo violet.
   Use readable focus indicators, full accessible names, mobile-safe wrapping and
   sufficiently spaced targets. Keep layouts usable under reduced motion.
5. Motion should communicate a state change, not decorate every screen.

## Product references and what to use

- [Asana project overview](https://help.asana.com/s/article/project-overview-tab?language=en_US)
  and [Linear project updates](https://linear.app/docs/initiative-and-project-updates):
  trust a project overview when it explains progress and lets the team act.
  Model milestones and published status history before exposing them.
- [ClickUp views control bar](https://help.clickup.com/hc/en-us/articles/35368731425175-The-views-control-bar)
  and [creating tasks from views](https://help.clickup.com/hc/en-us/articles/31463619842711-Create-a-task-from-views):
  make filters predictable and keep quick create in the current view's context.
- [Slack threads](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions)
  and [Linear Inbox](https://linear.app/docs/inbox):
  make conversation resources and triage actions easy to reopen, without copying
  Slack's channel layout or implying cross-workspace integrations.
- [Google Drive file search](https://support.google.com/drive/answer/2375114)
  and [Notion wiki controls](https://www.notion.com/help/wikis-and-verified-pages):
  combine filters with meaningful scope and identity. Do not conflate a document
  creator with a designated review owner.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and
  [Atlassian design tokens](https://atlassian.design/components/tokens/):
  use focus, spacing and short, state-specific motion; interactions still
  work without animation.

## Control and workflow inventory

| Surface | Review focus and existing behavior | Important boundaries |
|---|---|---|
| Dashboard | Personal work, project cards, recent activity and first steps; distinguish load error from no assignments. | An overview must not infer real throughput from seeded data. |
| Projects / project detail | Open, create, search, members, task handoff, discussion, lifecycle and finances. | Portfolio milestone and published project-status history need explicit persisted models. |
| Tasks / Kanban | Open from the row/card; create within context; reconcile dates, stages and filters; maintain accessibility and saved values across views. | Keep status/lane permissions and task records authoritative. |
| Channels / Messages | Switch, search, send, attach, react, reply, save and reopen contextual messages. | Workspace/participant scope is mandatory. Do not present Slack Connect or external delivery as linked. |
| Alerts / Reminders | Open the target, distinguish read and unread, and manage or duplicate reminders. | In-app state is not an operating-system push or email guarantee. |
| Calendar | Month, Week, Day, Agenda; previous/next and Today; open an event, calendar reminder or permitted leave. View/day deep links survive reload. | Google Calendar connection is not implied by in-app event creation. |
| Files | Upload, create folders, preview, download, rename, move, copy scoped link and confirm delete. Search now distinguishes workspace vs current folder and files vs folders, includes result paths, and retries on failed loads. | File links still require workspace access. Upload is not a public share. |
| Video Recording | Capture source picker, supported-container selection, stop/review/download, uploaded clips, and workspace sharing. | Capture needs browser permission; MP4 fallback is not a claim that all Safari/device combinations were physically tested. |
| SOPs / reader | Search title/content, category, sorting, review queue, created-by-me filter, read/share and role-limited edit/review. | Creator is distinct from review owner. Public publishing and outsourced approvals are not implied. |
| Time Tracker / Timesheets / Attendance | Timer, manual time, weekly review/correction and attendance entry points; date and role boundaries. | No cross-tool accounting or attendance sync assumed. |
| Leave | Request, review, approval and calendar handoff; reason privacy and approved/unapproved distinctions. | Policy configuration is not an automatic compliance check. |
| Payroll | Active pay profiles, draft, review, finalize, record payment, payslip, advances. | No transfer, real salary storage or payslip email in Pages. Hosted setup remains unverified. |
| Reports | Date filters, rollups and export must follow the explicitly requested dates. | Exports aren't authoritative finance statements. |
| Billing | Catalogue, current plan, billing period, sample changes and display of provider availability. | Never claim live charges from the demo. |
| Settings / Integrations | Profile, workspace, role-specific controls and provider setup affordances. | Admin restrictions, verified backend credentials and sender setup are prerequisites. |
| AI Assistant | Prompt, history and error/availability guidance. | Model calls and connector actions depend on a separately configured provider. |
| Login / Onboarding | Honest demo entry, invite and first workspace; check the actor's active membership. | The Pages demo is not sign-in or a multi-tenant production deployment. |

## Release gate

Run the broad browser suite, route/theme checks, targeted tests for each changed
workflow, and role/scope negative cases. Keep future provider integrations and
data-model additions distinct from this release. Do not call it deployed before
the expected public artifact is visible and the user has authorized rollout.

Further details: [operations audit](./enterprise-operations-audit.md),
[admin/readiness audit](./admin-readiness-audit.md), and
[shared motion rules](./interaction-motion.md). The fixture scripts cover
real browser interactions with disposable data. Do not use the 1,000/2,000
person local sample as evidence of hosted concurrency, usage, or isolation.

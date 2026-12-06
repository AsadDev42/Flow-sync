# Tasks and Projects: depth audit and acceptance checks

Compare the ways people use work, not the number of controls. ClickUp distinguishes [checklists from full subtasks](https://help.clickup.com/hc/en-us/articles/34958820098839-Custom-Fields-subtasks-relationships-and-attachments), supports [custom fields by location or task type](https://help.clickup.com/hc/en-us/articles/30976239926167-Intro-to-Custom-Fields-by-task-type), and [creates detailed tasks](https://help.clickup.com/hc/en-us/articles/6309647350807-Create-a-task) with dates, estimates, relationships and templates.

## Verified gaps at the start of this work

| Area | Already available | What is missing or incomplete |
| --- | --- | --- |
| Task details | Title, description, status/review, priority, due date, assignee, comments and attachments; the same detail opens from Tasks and Board. | Existing Subtasks panel is a flat checklist, not separately assignable work. Add, reorder and edit must be discoverable on touch. Completion values differ between existing UI and MCP writes. Tags are visible in task details but not editable there. |
| Custom fields | Existing starter notes and standard fields. | Project-defined reusable field definitions and typed values per task; then task types, field columns and filters, and reusable templates that include field defaults. |
| Project workspace | Project metadata, member picker, task preview and deep links in the Projects drawer; full-screen Project workspace also exists. | Full workspace has a second, title-and-assignee task form. Large task lists render every row; bounded rendering is distinct from server pagination. |
| Project planning | Basic project lifecycle, task board/list/calendar/timeline and some demo task dependencies. | Project milestones, reusable project templates with related work, and consistent server-side dependency checks are not shipped. Duplicating a project is not a reusable project template. |
| Enterprise scale | Fixture workspaces and repeatable browser QA. | An actual hosted roster with several independent users, permissions, multi-device sync, server pagination and realistic load must be tested separately. A 300-person fixture does not establish 300 simultaneous users. |

## A–Z release checks

- **Steps:** Open the same task from Tasks and Board; add, rename, reorder and complete items; refresh and open both ways. Older rows should remain present. Check touch-sized controls and read-only behavior with applicable roles. Checklists must not be described as independently assignable subtasks.
- **Typed fields:** Set a reusable definition within one project and see it on another task in that project. Validate text/number/date inputs and cleared values; test reload, cannot edit, archived definition behavior if offered, and isolation from other projects and workspaces. State exactly where data persists.
- **Create within a project:** Open the full workspace, start New task, verify the intended project and the full form, create using dates and priority, reopen the exact task after refresh, and check cancel, permission, wrong project and large-list behavior.
- **Next independent work:** Assignable nested subtasks, task types/templates, milestones and cross-module approval handoffs. Test each new option from entry to result with error, retry, reload and role checks. Use the [platform flow checklist](end-to-end-flow-checklist.md) for modules outside Tasks and Projects.

## High-impact gaps outside Tasks and Projects

| Flow | Next real check or change |
| --- | --- |
| Channels and messages | Guard a send already in progress for the same conversation. Test two rapid activations, text typed while saving, switch to another conversation, failed send, and successful retry. UI protection is not server idempotency. |
| Leave and timesheets | One assigned approval list with direct links to the exact Leave request or timesheet revision. Verify with independent hosted employee/reviewer accounts before claiming cross-device approvals. |
| Team invitations | Verify delivery, exact link, accept/revoke, and permissions with two real staging accounts; the current verification uses a local demonstration. |
| SOPs | Owner and review date exist, but draft → review → publish and notifying watchers are separate missing workflows. |
| Search and notifications | Verify scope and exact destinations before adding hosted file, people, message and calendar search or deeper notification links. |
| Reports and scale | Custom ranges and export work; report datasets are currently loaded before in-page filtering. Check bounded server queries, pagination and export equality against realistic staging volumes. |

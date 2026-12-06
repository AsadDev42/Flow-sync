# Workflow polish and QA

This release improves the current FlowSync demo without replacing its design system, removing modules, or changing the look of Task Board's view controls, New Task, and Add Column. It uses the existing components, typography, colors and spacing tokens. All test writes described here use fictional, browser-local data.

## What to try

| Area | Journey |
| --- | --- |
| Dashboard | Open a card in Project Health for its actual project, not just the project list. My Work, Schedule, Reminders, recent direct messages, and recent files link to their actual records. Customize Widgets remains available. |
| Sidebar | The desktop header button collapses navigation into labeled icons and remembers the preference. Workspace switching, Scale demo, and Workspace guide remain available. On narrow screens the navigation still opens as a drawer. |
| Projects | Open a project for its purpose, client, dates, members, progress and linked tasks. Follow an individual task or open filtered Tasks. |
| My Tasks | Switch between List and Grid. Filters, task actions, and pagination apply to both. Task Board is still a separate view. |
| Task Board | Board, List, Calendar and Timeline retain their controls. Existing icon buttons have accessible names. |
| Channels / Messages | Narrow the conversation list with Unread; save a message for later and reopen the original in its conversation. Saved messages are private to the current demo browser/profile. |
| Calendar / Reminders | Open a selected event or reminder; use the paired Calendar/Reminders action to reach the exact same record. Edit, snooze, complete or review it without losing the context. |
| Files / SOPs | Open an exact file preview or return to its folder. SOP viewers can read company knowledge without receiving editing controls. A scoped link must still match the active workspace and visible data. |
| Video / Integrations | Existing pages remain available; a successful page check does not mean external device permissions or connected provider credentials were verified. |
| Payroll | Prepare → review → finalize → optionally record a payment already made. Paid and outstanding are separate from run finalization. The demo does not transmit money. |
| Reports / Time Tracker | Start, pause/resume, stop, and export time. The tracker links to today's own start/end-of-day reports; the CSV exports the full selected date range, not just visible rows. |
| AI Assistant | Open or search conversation history, send a prompt, rename or delete a thread, and reload to verify persistence. The demo's answer mode remains labeled. |
| Team / Settings | Current-workspace membership, role boundaries and security controls are distinct from account-level authentication. The demo does not claim working real password/2FA management. |

## Verification and boundaries

Browser regression scripts in `scripts/` cover workspace routes and navigation, the project-to-task handoff, channel/DM, timers/reports/payroll/leave, reminders/calendar, Files/SOPs/Settings scope, notifications, and large sample workspaces. Core flows are exercised on real Chromium viewports, not only by checking page URLs. A route check does not exercise every combination of button state, permissions or provider error.

GitHub Pages is a sample-data demo, not a production authorization or load test. Real authentication and independent users, server-side role enforcement, actual payroll transfers, browser/OS capture permissions, background push, external provider credentials, and concurrent traffic are outside this validation.

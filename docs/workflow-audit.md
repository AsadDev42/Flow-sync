# FlowSync public demo workflow audit

This audit covers the sample-data, browser-local app. A passing demo is not a certification of live authentication, access controls, provider integrations, email, or payments.

## Browser coverage

- Route smoke at 390 px and 1440 px: landing and demo entry; login, auth, onboarding, expired invite; dashboard, Projects, Tasks, Kanban, Channels and Messages; Calendar, Video Recording, Files, AI, Reminders, Notifications; Settings and Team, Integrations, Billing, SOPs and missing SOP; Reports, Time Tracker, Leave, Payroll, and 404. No uncaught page errors or document-level horizontal overflow in the smoke pass. Project and board grids can still scroll inside their own viewport.
- Verified interaction: create a client and linked project, filter by client and My projects, create a task with the project already selected, reload it, and open the same project on the board and back in the list. Marking the task Done in the list moves it to the board’s Done column.
- Verified interaction: start a demo direct message, send and search a message, and return to the inbox on a phone.
- Verified interaction: create a folder and immediately reopen the Files menu, go to the screen recorder, author and read an SOP, and create a reminder that persists on reload.
- Verified interaction: ask “What tasks do I have?” via the AI button and receive an answer scoped to the sample user; regression tests cover task ownership and calendar questions.
- Verified interaction: dashboard overdue shortcut keeps its filter on reload; mobile app navigation closes when a route is selected; Team tab respects browser back; Integrations links to AI/SOPs; the monthly payroll draft opens and toggles overtime.
- CI: `npm test`, TypeScript, ESLint, and the Pages build. Existing lint warnings do not block CI.

## Remaining production checks

See [Launch Checklist](launch-checklist.md). Before entering real data, configure Firebase, replace the demo identity with authenticated users, and verify workspace and role boundaries with separate test accounts. Then verify cross-device invites and storage, AI and third-party integrations, payroll access, email delivery, and billing. Do not use real credentials or sensitive client/payroll data in the public demo.

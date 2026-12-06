# Workflow and responsive UX pass

## Reference patterns

- [Linear: Display options](https://linear.app/docs/display-options) — the list and board are two ways of seeing the same work; filters shouldn't change the underlying task.
- [ClickUp: Mobile tasks](https://help.clickup.com/hc/en-us/articles/15147409985559-Intro-to-mobile-tasks) — prioritize status, assignee and due date, with activity separate from task details on a phone.
- [Slack: Mobile navigation](https://slack.com/help/articles/29788684062739-Customize-the-Slack-mobile-app/) — open a conversation from a visible channel list and give it a clear way back.
- FlowSync keeps its existing colors and components. The landing page now uses a clearly labeled interactive example; motion shows a state change and respects reduced motion.

## Workflow acceptance

- **Tasks:** Project → task creation with project preselected → Start work → upload evidence/post a comment → Send to review → Review queue → download the same file after reload → Send back → review again → Done → board matches. Tasks are readable cards on phones/tablets and a table on wide screens.
- **Channels:** find or create a channel → send a message → reload the same channel → check the report count → go back and find the channel. Direct messages do not appear in the channel list.
- **Operations:** start/pause/resume/reload a timer → report/CSV; submit and cancel leave → pending balance refreshes; sample pay profile → monthly draft → review/finalise → payslip/reload. These tests use local sample data and do not send money.
- **Integrations:** browse the catalogue without providing credentials, generating keys, registering/testing webhooks or calling provider APIs. The demo sign-in page does not accept account credentials, and demo payroll does not ask for bank/IBAN details. These UI protections are not production authorization.
- **Production not verified:** real login, separate users and roles, server-side credentials, cross-device data, external integrations, email, and payment depend on [the launch checklist](launch-checklist.md). The Pages build remains a browser-local demo.

## Repeat locally

```sh
VITE_PAGES_DEMO=true VITE_BACKEND_MODE=local npm run build -- --base /Flow-sync/ --outDir /tmp/flow-preview/Flow-sync
python scripts/smoke_workflows.py --root /tmp/flow-preview --loops 3
python scripts/smoke_channels.py --root /tmp/flow-preview
```

The browser tests use Python Playwright with Chromium installed. See `python scripts/smoke_operations.py --help` for the operations runner. The task repeat suite uses 390, 768 and 1440 px and a fresh demo session for each loop.

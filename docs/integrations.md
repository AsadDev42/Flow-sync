# Integrations

`/integrations` is a searchable catalogue and a directory of built-in workspace tools. **External connections are not enabled.** This also applies to a build with Firebase settings: a database configuration alone does not provide real sign-in, authenticated server-side credential management, or a verified connection.

## Available now

- Open **AI Assistant** to ask supported questions about sample workspace data. The local demo does not send those questions to an external model.
- Open **SOPs & knowledge** for workspace procedures, subject to the workspace's existing permissions.
- The provider catalogue can be searched and filtered by category. A listed provider is not connected.
- Developer-only local MCP setup appears in a Vite development session. It is separate from third-party OAuth and public REST access; see the instructions and limits on that page.
- In demo mode, Team settings can create a sample invitation link scoped to the browser where it was created. That is not email delivery or a shareable hosted invitation.

Do not enter real keys, tokens, secrets, employee data, or customer data into the demo. The page does not accept provider credentials, issue API keys, send test events, verify providers, synchronize data, or deliver webhooks or automated email. Older records and repository helpers are not evidence that any of those services is enabled.

## Before enabling a provider in a hosted deployment

1. Verify real authentication and workspace role checks on the server, separately from the browser demo.
2. Keep secrets on the server, isolate them per workspace, and scope each integration to the minimum access it needs.
3. Present provider name, scopes, and workspace before an authorized owner confirms setup. Validate connection health and expose a meaningful failure or revoked state.
4. Add a workspace audit trail and verify revocation, expiry, rotation, webhook delivery and incident recovery before exposing the relevant UI.

Design precedent: [Slack's workspace app approval documentation](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace). This is a benchmark for approval and scope disclosure, not a claim that FlowSync currently implements that capability.

# Workspace-role verification in the client

The workspace context derives its displayed/actionable role from exactly one recognized active membership for the current account and workspace. It does not trust the browser's previous role or substitute an organization roster role when a workspace lookup fails. Old local demo roster statuses have a confined compatibility path; non-demo membership must explicitly be Active. Only a verified owner or admin-level role loads pending invites in the shared context. Demo role previews are still a presentation tool, not access grants.

## Verification boundary

- Unit checks cover active, missing, pending, suspended, unknown, stale-scope and duplicate membership records, plus legacy demo status handling.
- The public demo remains browser-local. Client-only role checks do not enforce production authorization.
- Before enabling real authentication, provision authoritative membership IDs and lifecycle data, connect the real auth session, and run permission tests using separate staging accounts: legitimate Member/Owner paths, workspace changes, account/session changes, suspension and reactivation, and denial for records not assigned to the current workspace. Confirm server-side enforcement on callable code, Rules and workspace files. The organization-wide roster model and server-side storage authorization still require decisions and staging verification.

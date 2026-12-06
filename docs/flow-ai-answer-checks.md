# FlowSync assistant grounding and regression checks

## Before release

1. Restrict data reads to the active workspace and action's purpose. Personal queries require the active user; do not substitute a default employee.
2. Separate a successful empty collection from a failed/unavailable read. In a partial summary, identify missing sources and show only verified records from the sources that worked. Never convert a failed query to zero meetings/tasks/hours.
3. Use deterministic counts for factual dashboard metrics; identify sample data. Workspace snapshots do not establish any real-time presence, throughput or independent-user access claims.
4. If an action feature is not implemented, show that clearly. A suggestion or a failed request is not a completed action. Do not turn on external model accounts, credentials, emails, webhooks or payroll from this demo.
5. Write down the negative cases: absent session ID, request denied or failed, malformed response, genuine empty data, stale response after switching workspace, and retry returning verified records. Cover permission and real identity separately in authorized staging.
6. Build the exact GitHub candidate, pass browser and role/workflow regressions, deploy only the tested head, and verify the public version stamp. If a gate fails, keep the last working release live.

## Current scope

The sample assistant makes local, deterministic workspace answers. Failed reads now stay unknown instead of becoming claimed zeros; the Dashboard task summary displays only counts for the current user and can retry. This does not guarantee every future model answer or authorize a production AI integration. For any future model path, require grounded citations or record references, explicit uncertainty, tests for fabricated state and source access, and server-side role enforcement before rollout.

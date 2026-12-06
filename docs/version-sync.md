# Main and local workspace integration

The integration starts from GitHub main commit `b58f32a7a471c42c9d44ac5d5dc8192a70318531` and preserves its onboarding, role-specific dashboard, leave, time tracking, collaboration, payroll ledger, payslips and QA fixes.

Local changes retained on top:

- Shared UI controls, page shell, neutral surfaces and rounded calls to action.
- Deferred workspace layout and routes, loading feedback, page error recovery, and retained shell state during navigation.
- Full project workspace at `/projects/:projectId`, reached from the project detail dialog. Existing project dialogs, search and paging remain available.
- Salary template library inside the existing Payroll page. Assigning a template opens the existing salary-profile review dialog and writes the same `pay_profiles` and `salary_components` used by payroll runs. It does not create a second ledger. Three preview layouts are available in the template library; issued payslips use the main payroll layout.
- Local MCP bridge, development-only setup at `/local-mcp`, and the existing read-only MCP snapshot flow. GitHub Pages cannot run the local bridge; no live connection is claimed there.
- Windows-safe dashboard helper naming and storage-prototype-compatible tests.

Local hash-route links continue to work alongside main's browser routing and Pages hash routing.

`public/version.json` contains the original integration metadata. The Pages build additionally stamps its exact checkout SHA as `commit` in the generated `version.json`, so an operator can compare the public demo URL’s `version.json` with GitHub Actions independently of the browser’s saved demo data. A pre-upload gate checks that entrypoint files exist under the correct repository path and the SPA fallback matches the entrypoint. Main's deployment workflow builds the public demo on push. Firebase services and rules require their own configured deployment; a Pages deployment does not deploy them.

See [launch-checklist.md](launch-checklist.md) for remaining production service requirements and [workflow-audit.md](workflow-audit.md) for module details.

The final integration also includes main PRs #11 and #12: Firefox smoke checks, light-mode contrast, queued reminder refresh, saved-message reminders and the latest daily workflow fixes.

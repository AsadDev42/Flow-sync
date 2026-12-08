# Hosted security gates and dependency maintenance

This hardening is intentionally separate from the public GitHub Pages demo.
The public build uses the local data adapter, not deployed Firebase rules or
Cloud Functions. These changes must not be reported as deployed to Firebase.

- Keep hosted AI and email side effects off until server-verified workspace
  roles, limits, recipient validation and deduplication have been checked on
  approved staging. Existing function names remain stable; disabled email
  returns a truthful not-sent status.
- Shared Storage defaults closed until object access follows workspace,
  project, and conversation relationships. Personal assets stay owner-only.
- Server-managed membership, invitations and billing records cannot be
  changed directly by a hosted client. Leave calendars need a separate
  redacted feed, not access to full approved requests.
- Remaining hosted release gates include workspace/project and private-chat
  access, revocation, audited role provisioning, separate payroll authority,
  staging smoke tests and provider-specific approvals. These changes do not
  replace a comprehensive hosted authorization review.
- Current-source removal of historic credential candidates does not revoke
  them. Classify old matches privately, rotate any real credential in its
  provider, and evaluate history cleanup as an independent owner decision.
- Browser, CLI and Functions dependencies were updated based on npm advisory metadata. The Functions SDK upgrade uses the documented Firebase Node.js 22 runtime.
  A clean production audit is a dependency check, not proof of app safety.

`npm test --prefix functions` compiles and tests the disabled callable and
email path. `functions/test/rules-launch-gates.cjs` is an optional
Firebase emulator test using fictional accounts and records. It refuses
non-loopback hosts and expects `firebase` and `@firebase/rules-unit-testing`
in a separate tooling directory supplied via `FLOW_RULES_TEST_TOOLING`.

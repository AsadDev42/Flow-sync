# Launch Checklist

Phase 5 document. Everything needed to take Flow-sync from its current
state — fully built, running in clearly-flagged **local demo mode** — to
a live product on a real backend. Nothing on this list is optional for a
public launch unless it says so.

Every item is marked:

- **[Asad]** — needs the user: an account, a key, or a decision that only
  he can make.
- **[Engineering]** — pure engineering: no user input needed once the
  [Asad] items it depends on exist.

The short version: the app itself is built. Going live is gated on a
Firebase project, a set of secrets, a scoped auth go-live (below), and
three decisions (product name, paid plans, custom domain).

## 1. Firebase project & backend mode

- [ ] **[Asad]** Create a Firebase project in your Google account
  (Firebase Console), on the plan you want for production.
- [ ] **[Asad]** Register a Web app in that project and copy its config
  into `.env.local` (never commit real keys — `.env.example` is the
  template). The six keys:
  - `VITE_FIREBASE_API_KEY`
  - `VITE_FIREBASE_AUTH_DOMAIN`
  - `VITE_FIREBASE_PROJECT_ID`
  - `VITE_FIREBASE_STORAGE_BUCKET`
  - `VITE_FIREBASE_MESSAGING_SENDER_ID`
  - `VITE_FIREBASE_APP_ID`
- [ ] **[Engineering]** Set `VITE_BACKEND_MODE=firebase` in `.env.local`
  (and in the hosting environment, §7). Until this is done the app boots
  in local demo mode and warns in the console — that flag is deliberate,
  not a bug.
- [ ] **[Engineering]** Smoke-test the app against the project in
  firebase mode before deploying the rules below (emulators first if
  preferred: `VITE_FIREBASE_EMULATOR_HOST`, ports in `firebase.json`).

## 2. Deploy the backend

- [ ] **[Engineering]** Deploy `firestore.rules` (org-scoped,
  deny-by-default — reviewed in Phase 5).
- [ ] **[Engineering]** Deploy `storage.rules`.
- [ ] **[Engineering]** Deploy `firestore.indexes.json` (the 8 composite
  indexes) and wait for the indexes to finish building before opening
  the app to users.
- [ ] **[Engineering]** Deploy `functions/` (Cloud Functions: `health`,
  `aiChat`, `payrollCompute`, the notification/invite email triggers,
  `sendInviteEmail`) after the secrets in §3 are set.
- [ ] **[Engineering]** Seed the `billing_plans` catalogue and grant the
  platform-operator claim: since Phase 5, `firestore.rules` allows
  `billing_plans` writes only for accounts carrying the
  `platform_operator` custom claim (granted via the Firebase Admin SDK —
  no client can mint it). Before any Firestore-mode catalogue change is
  needed: grant the claim to a named operator account and seed the plan
  catalogue with that account (or via the console/Admin SDK directly).

## 3. Cloud Functions secrets

Set these as Cloud Functions secrets — they are referenced by name only
in the code and must never live in the repo or in a browser bundle.

- [ ] **[Asad]** Provide an OpenAI API key (account + billing are yours).
- [ ] **[Engineering]** Set the `OPENAI_API_KEY` secret for the `aiChat`
  function. Without it the AI Assistant's Firebase/model mode cannot
  answer (demo mode's data-grounded responder is unaffected).
- [ ] **[Asad]** Provide a Resend API key (see also §8 — the Resend
  account itself).
- [ ] **[Engineering]** Set the `RESEND_API_KEY` secret for the email
  trigger functions (`onNotificationCreated`, `onInviteCreated`,
  `sendInviteEmail`).

## 4. Stripe — real charges

Billing is built and honest in demo mode: plan changes persist and
invoices are generated labelled **`demo_not_charged`** — no payment is
ever faked. Real charges need all of the following:

- [ ] **[Asad]** Decide whether paid plans launch with v1 (the one
  billing decision still open — the price list itself is settled, see
  `docs/billing.md`).
- [ ] **[Asad]** Create a Stripe account and complete its activation /
  business verification.
- [ ] **[Asad]** Provide the Stripe keys (publishable + secret) for the
  live environment.
- [ ] **[Engineering]** Configure the Stripe webhook endpoint for the
  deployed backend and wire Checkout / Customer Portal / webhook
  handling so subscription state follows real payment events; only then
  do invoices stop being `demo_not_charged`.

## 5. Real auth replacing the demo user — scoped work item

**Not built in Phase 5.** This is a scoped follow-on phase, deliberately
kept separate so it can be verified end-to-end against a live Firebase
project. Scope:

- [ ] **[Engineering]** Swap `localAuth` → `firebaseAuth` in the data
  layer — `src/lib/firebase.ts` already exports `firebaseAuth`; the
  backend surface (`auth`) is the only place that changes.
- [ ] **[Engineering]** Add route guards so app routes require a signed-in
  Firebase user (the landing page, `/login` and `/auth` stay public).
- [ ] **[Engineering]** Retire the demo identity (`DEMO_USER` /
  `DEMO_SESSION` and the demo seed path) once real sign-up / sign-in
  works — delete it, don't just bypass it.
- [ ] **[Engineering]** Align the role vocabulary: Firestore rules
  recognise `Owner | Admin | Member` on `organization_members` docs,
  while the demo workspace's top role is `Super Admin` (and the wider
  model also uses Manager / Team Lead / Client). Pick the one vocabulary,
  map the demo roles onto it, and make rules, the leave approver chain
  and the UI agree.
- [ ] **[Engineering]** Verify **all** flows against Firestore with real
  users and roles (the data-layer interface is identical in both modes;
  the local-mode test suite + FLOWS.md are the checklist).

Depends on: §1 (Firebase project) complete.

## 6. Final product name

- [ ] **[Asad]** Decide the final product name: **Flow-sync** vs
  **OneFlow** vs **OneHive** — all three appeared in the original code;
  the rebuild uses Flow-sync as the working name everywhere.
- [ ] **[Engineering]** Apply the chosen name everywhere it appears once
  decided: `index.html` title/meta, the landing page, and transactional
  emails (invite / notification templates) — plus the logo/brand seed if
  it changes with the name.

## 7. Hosting

- [ ] **[Asad]** Provide / approve the Vercel account for production
  (hosting is Vercel per `STACK.md`; `vercel.json` with the SPA rewrite
  is already in the repo).
- [ ] **[Engineering]** Create the Vercel project, set the production
  environment variables (§1 keys + `VITE_BACKEND_MODE=firebase`), and
  deploy.
- [ ] **[Asad]** Custom domain — open: decide whether v1 launches on a
  custom domain, and if so which one (DNS access is yours).
- [ ] **[Engineering]** Connect the custom domain in Vercel and verify
  HTTPS once the decision above is made.

## 8. Transactional email (Resend)

- [ ] **[Asad]** Create a Resend account (key hand-off is in §3).
- [ ] **[Asad]** Verify the from-domain in Resend (DNS records on a
  domain you control) and choose the from-address used for invite and
  notification email.
- [ ] **[Engineering]** Configure the verified from-address/domain in the
  email functions and send a real invite + notification end-to-end.
- Until all of the above is done, **invites are copy-link only** — that
  is the working, honest path today (the invite record and `/join/:token`
  acceptance are real; only the email send is missing).

## 9. Pre-public-launch hardening (engineering)

- [ ] **[Engineering]** `storage.rules` cross-service membership
  hardening: workspace paths (`/workspaces/{workspaceId}/**`) currently
  allow any signed-in user at the Storage layer, because storage rules
  cannot cheaply verify org membership without cross-service Firestore
  lookups. Enable that lookup (or an equivalent claims check) before
  public launch — until then, authorisation rests on the org-scoped
  `files` Firestore rules and signed URLs issued only to org members.
  The caveat is recorded in `storage.rules` itself.
- [ ] **[Asad]** Manager-read policy decision for `time_entries` in
  Firestore mode: today the rule is owner-or-admin read, so in firebase
  mode a non-admin manager's Team Reports / Attendance would see only
  their own entries. Decide whether managers/team leads may read their
  team's time entries; **[Engineering]** then implements exactly that
  decision in `firestore.rules` — it is deliberately not loosened
  unilaterally.

## 10. User-side hygiene note (no action strictly required)

- **GoHighLevel token in git history.** The old hard-coded GoHighLevel
  bearer token was deleted from the working tree in Phase 2 and the
  integration is removed entirely — but the token still exists in git
  history on `main`. **[Asad]** note only: you no longer have a
  GoHighLevel account at all, so rotation is moot — there is nothing
  live for the token to unlock. History has **not** been rewritten (and
  this checklist does not ask for it to be); the note stays here so the
  fact is never lost.

## Known limits of this checklist

- It covers go-live only. Post-launch work (monitoring, backups policy,
  support process) is not scoped here.
- Items are ordered by dependency, not importance: §5 (auth) cannot start
  before §1, and §4/§8 can proceed in parallel with everything else.

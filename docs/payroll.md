# Payroll Management

Phase 4g module. Payroll is a **management and recording tool for a small
team** (single workspace, monthly cycle) — deliberately **not** a statutory
tax engine. There are no built-in tax slabs, EOBI rates, or government
tables anywhere in the code: every earning and deduction is a line item an
Owner/Admin configures. Spec: `REQUIREMENTS.md` §12 (in the planning docs);
flows: FLOWS §20.

## Where things live

| Piece | Location |
|---|---|
| Pure compute + helpers | `src/lib/payroll.ts` |
| Repository (`db.payroll`) | `src/lib/db.ts` (payroll section) |
| Types | `src/lib/database.types.ts` (`PayProfile`, `SalaryComponent`, `PayrollRun`, `PayrollItem`, `Payslip`, `Advance`, …) |
| Page | `src/pages/Payroll.tsx` (route `/payroll`, sidebar "Payroll") |
| Components | `src/components/payroll/` (`PayslipView`, `PayrollStatusChip`, `PayProfileDialog` — all with Storybook stories) |
| Server twin of the math | `functions/src/payroll.ts` (`computePayrollItem` + `payrollCompute` callable) |
| Tests | `src/lib/backend/phase4g.test.ts` |
| Security rules | `firestore.rules` — payroll section |

## Data model (Firestore collections)

All six collections existed in the Phase 2 schema; Phase 4g is the first
phase to write to them. Every row carries `workspace_id` (and
`organization_id` when known) for org-scoped rules.

- **`pay_profiles`** — one salary profile per employee: `user_id`,
  `basic_salary`, `currency` (default `PKR`), `pay_schedule` (`monthly`),
  `employment_type` (`full-time` / `part-time` / `contractor`),
  `joining_date`, `status` (`active` / `inactive` — only active profiles
  enter a payroll run), bank details (`bank_name`, `bank_account_title`,
  `bank_account_number`), `effective_from`.
- **`salary_components`** — the salary structure of a profile:
  `pay_profile_id`, `user_id` (denormalised), `name`,
  `kind` (`earning` | `deduction`),
  `type` (`fixed` | `percent_of_basic`), `amount`.
  Examples an admin might configure: House Rent Allowance 45% of basic,
  Transport fixed 10,000, Income Tax fixed amount, Provident Fund 5% of
  basic. Flow-sync supplies none of these — they are the admin's numbers.
- **`payroll_runs`** — one run per workspace per period:
  `period_start` / `period_end` (`YYYY-MM-DD`), `period_label`
  (e.g. `December 2026`), `status` (`draft` → `finalised` → `paid`),
  `currency`, `working_days` (Mon–Fri days in the period),
  `overtime_enabled` / `overtime_multiplier`, run totals
  (`total_gross`, `total_deductions`, `total_net`, `headcount`), and
  `status_history` — the audit trail (see below).
- **`payroll_items`** — one computed row per employee per run: the
  snapshot `earnings` / `deductions` line arrays (each line:
  `name`, `kind`, `type`, `amount`, `computed_amount`,
  `source: structure | one_off`), `unpaid_leave_days`,
  `unpaid_leave_deduction`, `overtime_hours`, `overtime_pay`,
  `gross`, `total_deductions`, `net`, and payment state
  (`status: pending | paid`, `paid_at`, `payment_method`,
  `payment_reference`).
- **`payslips`** — an immutable snapshot of the item, generated when a
  run is finalised (`status: issued`), flipped to `paid` with the item.
  Carries `user_id`, so an employee can read **only their own** payslips.
- **`advances`** — the advances ledger: `user_id`, `amount`, `currency`,
  `reason`, `requested_at`, `recovered_amount`,
  `status` (`recorded` → `recovered` | `cancelled`). Outstanding is
  computed (`amount − recovered_amount`), never stored.

## Compute rules (`src/lib/payroll.ts`)

`computePayrollItem(input)` is a **pure function** and a deliberate mirror
of `functions/src/payroll.ts` — the client copy and the Cloud Function
must stay in sync (the file header says so). Rules:

- Component value: `fixed` → the amount; `percent_of_basic` → % of
  **basic salary**.
- Monthly salary for rate purposes = `basic + earningsTotal` (structure
  earnings + one-off earnings).
- **Unpaid-leave deduction** = `monthlySalary / workingDays × unpaidDays`.
  `workingDays` defaults to 30 when not supplied; run creation always
  passes the real Mon–Fri count for the period
  (`workingDaysInPeriod`, reusing the leave module's date helpers).
- **Overtime pay** = `hourlyRate × multiplier × overtimeHours`, where
  `hourlyRate = monthlySalary / (workingDays × 8)` unless explicitly
  given; multiplier defaults to 1.5.
- `gross = basic + earnings + overtimePay`;
  `totalDeductions = deductions + unpaidLeaveDeduction`;
  `net = gross − totalDeductions`. All outputs rounded to 2 dp.

### Where the run's inputs come from

`db.payroll.runs.createDraft` assembles each item from real data only:

- **Salary structure** — the employee's active `pay_profiles` row + its
  `salary_components`.
- **Unpaid leave** — the employee's **approved** leave requests
  (Phase 4f) whose leave type is unpaid, intersected with the run period
  (`unpaidLeaveDaysInPeriod`): only working days inside the period count,
  and half-day flags apply only when the intersection edge is the
  request's own start/end. Paid leave never deducts.
- **Overtime** — only when the run is created with overtime enabled:
  tracked time from `time_entries` in the period is totalled, and
  overtime hours = hours beyond `workingDays × 8`
  (`overtimeHoursForPeriod`). The rule is shown verbatim in the New Run
  dialog so it is never a surprise.
- **One-off lines** — bonuses, arrears, advance recovery, penalties: an
  admin adds them per employee while the run is a draft
  (`runs.updateItemLines`); they are stored as lines with
  `source: 'one_off'` and recomputed through the same pure function.

## Run lifecycle

```
draft ──finalise──▶ finalised ──all items paid──▶ paid
  │                     │
  ├─ editable           ├─ payslips issued (snapshot)
  ├─ deletable          ├─ items marked paid one by one or in bulk
  └─ one-off lines      └─ locked: no line edits, ever
```

- **Draft** — created by `runs.createDraft`. The run and employee rows save together. Empty periods, mixed currencies and duplicate employee profiles are blocked. Joining and effective dates determine eligibility. A second run for the same
  workspace + `period_start` is rejected
  (`A payroll run already exists for this period`). Items can be adjusted
  (one-off lines only; structure lines are read-only in the UI), and the
  draft can be deleted (`runs.removeDraft`).
- **Finalised** — `runs.finalise` locks the run and saves one payslip
  per item in the same operation. Incomplete drafts and negative net amounts
  must be reviewed before finalising. After this point corrections happen as an adjustment
  in the *next* run, never by editing history (§12 audit rule).
- **Paid** — items are marked paid individually (`runs.markItemPaid`,
  recording method + optional reference) or in bulk
  (`runs.markAllPaid`). When the last item is paid the run flips to
  `paid` and **each employee receives a `payroll` notification**
  ("Your payslip for &lt;period&gt; has been paid", linking to `/payroll`).

Every transition appends to the run's `status_history`
(`{ status, by, by_name, at }`) and writes an `activity_logs` entry
(`payroll.run_created`, `payroll.run_finalised`, `payroll.run_paid`;
profile edits log `payroll.profile_created` / `payroll.profile_updated`).

## Repository API (`db.payroll`)

```ts
db.payroll.profiles.list(workspaceId)            // enriched with user_name/user_email
db.payroll.profiles.getByUser(workspaceId, userId)
db.payroll.profiles.create(data) / .update(id, data)
db.payroll.components.listForProfile(profileId)
db.payroll.components.create(data) / .update(id, data) / .remove(id)
db.payroll.runs.list(workspaceId)                // newest first
db.payroll.runs.get(id) / .items(runId)
db.payroll.runs.createDraft({ workspaceId, organizationId, periodStart,
  periodEnd, overtimeEnabled, overtimeMultiplier, createdBy, createdByName })
db.payroll.runs.updateItemLines(itemId, { earnings, deductions })  // draft only
db.payroll.runs.finalise(runId, { by, byName })
db.payroll.runs.markItemPaid(itemId, { method, reference, by, byName })
db.payroll.runs.markAllPaid(runId, { method, by, byName })
db.payroll.runs.removeDraft(runId)               // draft only
db.payroll.runs.exportCsv(runId)                 // → CSV string
db.payroll.payslips.listMine(workspaceId, userId) // own payslips only
db.payroll.payslips.listForRun(runId)            // admin
db.payroll.payslips.get(id)
db.payroll.advances.list(workspaceId)            // + computed outstanding
db.payroll.advances.create(data)
db.payroll.advances.recordRecovery(id, amount)   // caps at amount → recovered
db.payroll.advances.cancel(id)                   // from 'recorded' only
```

Pure helpers in `src/lib/payroll.ts`: `computePayrollItem`,
`componentValue`, `workingDaysInPeriod`, `unpaidLeaveDaysInPeriod`,
`trackedHoursInPeriod`, `overtimeHoursForPeriod`, `monthPeriod`,
`formatMoney` (Intl currency with fallback), `summariseItems`,
`buildRunCsv`.

## Security

`firestore.rules` (unchanged in this phase — written in Phase 2):
`pay_profiles`, `salary_components`, `payroll_runs`, `payroll_items` and
`advances` are **Owner/Admin only** (org-scoped). `payslips` are
Owner/Admin **or the owning employee** (`user_id == uid`) — the single
exception, so "My Payslips" works. The UI mirrors this: non-admins only
ever see the My Payslips view and the page never fetches another
member's payroll data for them. Salary data is never exposed to
Manager/Team Lead/Member roles.

## Using it

**Admins (Owner/Admin)** — Payroll page, three tabs plus My Payslips:

1. **Pay Profiles** — one row per team member. *Set up / Edit* opens the
   profile dialog: basic salary, currency, employment type, joining
   date, bank details, active switch, and the salary-structure editor
   (earnings and deductions, each Fixed or % of basic). *Copy structure
   from* clones another employee's components instead of re-typing them.
2. **Payroll Runs** — *New payroll run*: pick the month, optionally
   enable overtime (multiplier default 1.5). Review the draft table
   (basic, earnings, unpaid-leave days + deduction, overtime, gross,
   deductions, net per employee), use *Adjust* to add one-off lines,
   then **Finalise** (locks the run, issues payslips) and **Mark paid**
   per employee or in bulk. **Export CSV** downloads the run for the
   accountant/bank (`payroll-<period>.csv`). The run header shows the
   full status history — who created, finalised and paid, and when.
3. **Advances** — record an advance, record recoveries against it, or
   cancel it; outstanding balances are always visible.

**Employees** — Payroll page shows **My Payslips** only: each finalised
period with net pay and Issued/Paid status; opening a payslip shows the
itemised `PayslipView` (earnings, deductions, unpaid-leave and overtime
lines, net) with a **Print** button (print-optimised layout; use the
browser's "Save as PDF" for a PDF copy).

## Known limits (honest list)

- **Advance recovery is manual.** The ledger tracks outstanding
  balances, but recovery is *not* auto-deducted in a run — the admin
  adds it as a one-off deduction line in the draft (FLOWS §20 lists
  auto-recovery as phase-2-within-payroll).
- **No slab tax engine.** Deduction components are `fixed` or
  `% of basic` only — the Phase 2 component model. Admins maintain tax
  as a configured line item; nothing statutory is preloaded.
- **No mid-period proration.** §12 does not define partial-period rules,
  so a profile active for the run is paid its full structure regardless
  of joining date; admins adjust with one-off lines when needed.
- **Payslip PDF** is the browser print view (Save as PDF), not a
  generated file; payslips are not emailed (a notification is sent
  instead, per §12's out-of-scope list).
- Runs are monthly; other pay cycles are out of scope for v1.


## Connecting to a hosted workspace

GitHub Pages intentionally uses browser-local demo data and does not send
email or transfer money. Do not use it with real employee or salary records.
The Firebase repository can use scoped documents for protected storage; the
hosted site must first have a configured Firebase project, deployed Firestore
rules, a real verified sign-in with matching app identity, and properly
provisioned workspace membership. Never reuse demo identity in hosted payroll.
For sender setup and paid payslip delivery prerequisites, see
[Paid payslip email](./payslip-email-delivery.md).

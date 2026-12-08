# FlowSync Finance: first delivery and release boundaries

The existing narrow workspace rail stays in place. Finance uses the same
contextual panel and joins three actual destinations: Finance Overview,
Payroll, and Company Expenses. Employee navigation reduces this to My payslips
and My expenses where available. Guests must not gain access through a URL.
No new navigation item should point to a stub.

## First workflow

- Payroll keeps the original month/run snapshot. Prepare pay from an active
  teammate's profile. Once the run is finalized, show payment status beside
  each employee so the operator can distinguish a recorded payment, an employee
  still waiting and any inconsistent record needing review.
- Company Expenses is a distinct workflow. Keep an approval separate from a
  payment record; recording paid is a record of settlement, not execution of a
  transfer. Reject invalid input and disallowed transitions rather than leaving
  a false success screen.
- Use existing workspace roles. A regular employee sees their own records;
  company summaries are for authorized finance reviewers. Preserve recorded
  amounts in their own currencies, without fake conversion or combining them.
- GitHub Pages contains a fictional demo, not a place for names, actual salary
  details, bank information, receipts or other real financial records. The
  initial demo ledger has no external emails or payment providers. Never copy
  the illustrative totals from the reference image.

This uses two product patterns as references, not as visual templates:
[Gusto separates payroll approval](https://support.gusto.com/article/240829150046240/set-up-approvals-for-payroll-for-admins)
and [per-paycheck tracking](https://support.gusto.com/article/100010018100000/track-your-pay-and-troubleshoot-payment-issues-for-us-employees);
[Ramp distinguishes off-platform settlements from a transfer](https://support.ramp.com/reviewing-reimbursements/).

## Next gates, not current functionality

| Scope | Work before exposing it |
| --- | --- |
| Hosted storage and authority | Verified Firebase identity; canonical workspace and role scopes; bank and payroll data kept out of search, logs and AI; validated migrations and rollback. |
| Settlement | Separate approval and recording privileges, immutable audit evidence, duplicate prevention and transaction reconciliation; sandbox provider validation before any release. |
| Reimbursements, budgets, vendors, subscriptions, reports | Define record ownership and link payments exactly once, then add only sections with real actions, empty states and useful reports. |
| Payroll expansion | Verified, versioned rules for employment types, taxes and currency rounding; corrections as auditable adjustments, not edits to old runs. |
| Production acceptance | Real authorized staging verification, concurrency, role and cross-workspace checks, purpose-built migration/rollback and synthetic scale cases across desktop and mobile. |

Passing a demo role preview or a dependency scan does not approve a hosted
launch. Run against real staging identities and verified scopes before making
any claim about real payroll, approvals, payments or tenant isolation.

### Cross-module acceptance evidence

The browser regression `scripts/smoke_finance_employee_journey.py` creates
a clean fictional workspace and two no-login employees through the interface.
It verifies that an empty payroll cannot be created, adds both pay profiles,
creates and finalises the period, records only one sample payment, then checks
both statuses after reload. It opens the named employee's payslip and reconciles
the expected net total against Finance Overview. Passed at 390 and 1180 CSS px.
No employee rows were inserted by the test runner, and no invites or transfers
were sent.

`scripts/smoke_company_finance.py` separately verifies expense validation,
submit/approve/reject/record, currency separation, reload and role gates in
the demo. The finance rail, December duplicate-run guard and recovery of a
mismatched simulated payment record have dedicated browser checks.

This is not the full enterprise acceptance suite. Real company registration
and email verification, a verified department/contract chain, attendance/leave
calculation for a newly added employee, provider settlement, independent hosted
role identities and 2,000-employee backend load remain separate gates.

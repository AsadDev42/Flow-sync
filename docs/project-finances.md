# Project finances (browser demo)

Open a project and select **Finances** as a verified workspace Owner, Super Admin, or Admin. Manager, Team Lead, Member, and Client roles do not have financial access. The hosted app does not expose this local demo ledger.

1. Record fictional income or expenses. The first entry sets the workspace currency; every project in that workspace then uses the same currency. Enter a type, positive amount, transaction date and description.
2. Review income, expenses, and net (income minus expenses) for this project. History filters by month or entry type without changing the totals.
3. To correct an active entry, choose **Void entry**, give a reason, then record a replacement if needed. Voided rows and reasons remain in history but do not contribute to the totals. Archived projects are read-only.

The ledger is scoped to the workspace and project and stores up to 1,000 sample entries per workspace in one browser. No payment is made, no invoice is generated, no payroll costs are imported, and nothing is shared across browsers. Do not enter real finance information.

## QA
Run `npm test` for currency precision, scoping, allowed roles, archived access and storage failure. Use `scripts/smoke_project_finance.py` against the built browser-demo site for the flow at 390px and 1440px.

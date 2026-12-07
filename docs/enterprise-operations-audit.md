# Operations flow audit

Scope: FlowSync's Time Tracker, Weekly Timesheets, Attendance, Leave, Payroll, Reports, and Plans & Billing. Browser work uses a disposable Pages build and fictional data.

| Area | Checked flows and remaining boundaries |
| --- | --- |
| Time Tracker | Start/pause/resume/stop, dated manual entries, editing, and personal report handoff. A timesheet entry now links to the matching tracker date with the entries section focused; the return link reopens the same week. |
| Weekly Timesheets | Employee/reviewer walkthrough, return with reason, revised submission, and history. The employee's editable preview now links to underlying time. Submitted/approved revisions remain immutable snapshots; edits to underlying tracker time do not rewrite a submitted revision. Hosted approvals remain unavailable. |
| Attendance | Member and month/day selection, day details, today-log handoff, and narrow date cells. Attendance remains based on recorded time/logs and approved leave, not external time clocks. |
| Leave | Request creation, balances, cancellation, and reload on demo records. No external HR or payroll-provider synchronization was attempted. |
| Payroll | Demo draft, finalisation, sample payment markers, payslip preview, and advance/recovery. These are ledger actions and not money transfers. Hosted payslip dispatch and provider delivery require separate verification. |
| Reports | Personal and team date ranges, data tables, and CSV. Reversed/blank custom dates now display inline explanations and cannot generate or export a different range. |
| Billing | Plans, monthly/annual comparison, seat totals, cancel/confirm, and demo invoice history. A demo admin can switch interval without changing plans. Hosted Billing is read-only; neither a saved integration record nor a plan preview indicates payment processing. |

Comparison references: [Harvest: edit unlocked time](https://support.getharvest.com/hc/en-us/articles/26885299659405-Editing-and-deleting-time-entries) and [Harvest: timesheet approval](https://support.getharvest.com/hc/en-us/articles/360048687011-Members-Timesheet-approval) guided the correction path and copied-vs-live distinction. [Clockify: timesheet](https://clockify.me/help/track-time-and-expenses/timesheet-view) documents reviewing and editing the selected period. [Stripe: subscription updates](https://docs.stripe.com/api/subscriptions/update) shows why a hosted interval switch needs an actual charge/proration preview and is not implied by a demo invoice.

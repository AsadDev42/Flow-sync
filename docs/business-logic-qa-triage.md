# Business logic QA: 8 December source audit disposition

This is the follow-up to the owner’s QA-01–QA-20 list, not a production
certification. Keep the states for `main`, the Finance candidate, and authenticated
staging separate. The supplied 100-case checklist preview lists category totals;
it does not constitute 100 executed passes.

| ID | Candidate disposition and next acceptance check |
| --- | --- |
| QA-01 | Partial in demo. Payroll links to Team Directory and Pay Profiles; Directory creates a payroll-only employee without an invite. The full guided Add → Department/Contract → Salary flow is not implemented. |
| QA-02 | Candidate filters pending invitations out of Pay Profiles and salary template choices. The browser journey creates an unsent fictional invite and verifies it is absent. |
| QA-03 | Candidate excludes absent member IDs from new drafts; the local write rechecks the roster. A demo fixture removes the membership after December is finalized, then verifies December history and January eligibility. Suspension of login alone does not cancel wages. An explicit employment end date and final pay workflow are not implemented. |
| QA-04 | Open. Current eligibility date filtering does not prorate partial-month base salary. Require an explicit, versioned proration rule and verify exact pay for mid-/late-month changes, leap months and already-finalized records. |
| QA-05 | Open. Overtime currently takes raw tracked entries. Only verified approval records for the correct period should feed payroll, with duplicate and return/reapproval cases tested. |
| QA-06 | Open. Advances are separately recorded; no automatic payroll recovery. Require due installments, draft preview, exactly-once settlement, reversal and remaining-balance reconciliation. |
| QA-07 | Open. Configure standard daily hours; test non-eight-hour and part-time schedules with overtime and leave. |
| QA-08 | Open. Configure working days/holidays; test a non-Monday–Friday roster instead of inferring business policy. |
| QA-09 | Demo implementation in this candidate. Expense submission, approval/rejection, payment recording and the overview are browser-tested. Hosted ledger, receipts and payout reconciliation are not delivered. |
| QA-10 | Hosted task planning not certified. Validate create, schedule, role controls and persistence in isolated hosted staging. |
| QA-11 | Hosted billing remains read-only. Validate provider sandbox change, payment, invoice and failure paths before enabling. |
| QA-12 | Confirmed scope distinction: Pages is a fictional, browser-local demo. Production needs authenticated multi-user persistence. |
| QA-13 | Hosted workspace provisioning not verified. Create an empty company with a staging owner, then sign in again on a second device. |
| QA-14 | Local invite links are intentionally browser-local. Verify hosted invitations with separate staging users, expiry, revocation and workspace scope. |
| QA-15 | Hosted employee-to-manager timesheet approval not verified. Test submit, return, correct, approve and payroll handoff across separate accounts. |
| QA-16 | Hosted project finance persistence not certified; validate storage, tenant separation and independent readback. |
| QA-17 | Open. Project income/outgoings do not have a verified link to invoices or payroll. Define linked records and test against double counting and voids. |
| QA-18 | External providers are not certified. Verify each authorized sandbox independently; never count demo indicators as connectivity. |
| QA-19 | A local demo model is not proof of live AI. Verify actual hosted provider responses, workspace scope, and failure behavior in a sandbox. |
| QA-20 | Open. Admin role controls are not dedicated Finance/HR permission separation. Require independent authority for payroll setup, approval and recording, and verify read scope for employees. |

The current source caps a single payroll run at 450 items
(`src/lib/backend/payrollWrites.ts`); the 2,000-person directory fixture does not
prove payroll can handle 2,000 workers. Prove 10/300/1,000/2,000 on authorized
staging, including concurrent edits and persisted results on a second device.
Previous mentions, client/lead controls, mobile chat, channel controls and
dependencies remain individually tracked regressions, not blanket sign-off.
Keep the old salary snapshots immutable while testing the next payroll month.

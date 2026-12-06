# My Approvals: weekly time pilot

Leave already has an assigned queue, exact request and decision, and a required reason when declining. Keep that flow and its records. The weekly-timesheet core and UI use a browser-local IndexedDB adapter. In **Time Tracker → Weekly timesheets**, signed-in local members can preview their own time and submit when a separate reviewer is assigned. **Try a fictional walkthrough** opens a different storage database, uses a fictional employee and reviewer, and demonstrates both sides without switching the workspace account or using real employee data. There is no hosted storage, notification delivery, or production role grant.

## First connected flow

1. Employee opens **Time Tracker → Weekly timesheets** and chooses a Monday-to-Monday period in their time zone. Preview lists finished entries and their durations. An overnight entry is counted on the calendar day it started, as in Reports. Explain if a running timer prevents submission.
2. **Submit for review** captures a versioned copy of that exact set of entries and assigns the employee's configured manager if active and eligible. Otherwise show an admin setup handoff; never self-approve or silently pick someone else. Show the reviewer, submission date and read-only snapshot. Editing the tracker does not alter the reviewer’s version.
3. The assigned manager opens **My Approvals**, sees the employee and week, and opens its exact frozen revision. **Approve** closes it; **Return for changes** requires a reason. Unassigned admins cannot override decisions in this pilot. A stale decision shows a refresh message.
4. A returned employee can read the reason, correct the tracker and send a new revision. Retain the previously reviewed entries and decision. Submitted and approved weeks cannot be silently replaced. This approval never authorizes or sends a payout.

## Local repository pilot

- The adapter uses one IndexedDB store keyed by workspace, employee and Monday. Writes compare the current version and persist the next snapshot in one read/write transaction. An aborted or unavailable transaction never falls back to a memory write. Manager lookup and actual tracked entries use existing scoped local workspace tables.
- The application-facing facade derives the actor exclusively from the existing local demo session and refuses a non-local backend. A role preview does not change that single demo identity. A missing/inactive manager needs an explicit membership setup, not a fallback reviewer.
- Run the repository smoke script with a local Chromium binary. Two additional fictional session contexts exist only in that test. The test checks a true browser reload, a competing submit, unauthorized workspace/actor input, a forced mid-write transaction abort, and return/resubmit/approve with both frozen snapshots still readable after reload. This is not independent hosted-account verification.

## Before exposing it in the app

- Implement storage with a unique workspace/employee/week key and atomic compare-and-set on the write version. Derive actor from authentication and active membership and manager from the server. Do not treat demo role previews as alternate identities. Apply policy to the employee, assigned reviewer and tenant.
- Wire Time Tracker preview and revision details. Reuse links to the current Leave queue in a read-only **My Approvals** section; one source record per request. Add any notifications as separate retryable side effects linking to the exact authorized item.
- Test on mobile and desktop with two distinct fictional staging accounts: submit an actual tracked week, return it, resubmit, approve, and check the older version and decision. Verify each actor's scope and a workspace switch. The unit fixture is an in-memory domain test, not proof of hosted persistence or cross-user authorization.
- Defer recurring reminders, reviewer substitutions, approvals after employment changes, per-day division of overnight work, and payroll exports.

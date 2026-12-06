# Reports & Time

The page at `#/reports` (`src/pages/Reports.tsx`) provides saved Start of Day and End of Day reports, an actual work timer, attendance derived from records, and team reporting for Super Admin, Owner, Admin, and Manager. `src/lib/reports.ts` contains the session repository and pure time helpers.

## Daily workflow

1. Enter goals and key priorities, optionally blockers, then submit SOD to start tracking. Both required fields are validated. A second unfinished session is rejected.
2. Pause to close the current work interval; resume to create another interval. Paused time is excluded from totals.
3. Stop to close the interval and open the End of Day form. Submit completed work, optionally pending work and challenges, to finish the session.
4. Reloading resumes the saved session state. Finished SOD/EOD reports remain in workspace history. CSV exports contain saved reporting records.

Daily, Monday–Sunday weekly, and monthly totals are computed from actual `time_entries`, clipped at reporting boundaries. Running intervals end at the current time for display. Attendance reflects recorded sessions; it is not randomized. Current Status saves the signed-in profile's Working/Away/In Meeting/Offline value.

## Storage

`time_entries` holds the first interval and SOD/EOD metadata in a root row (`entry_kind: session`), then resumed intervals in `segment` rows referencing `session_id`. The root's `current_segment_id` identifies the running interval. Session state moves from running to paused, back to running, then eod and finished. The root's original interval closes at the first pause, so summing root and segment intervals excludes paused time without counting twice.

Personal repository reads/mutations filter `workspace_id` and authenticated `user_id`. Team reporting checks the stored role locally; live Firebase additionally relies on server rules. `workSeconds`, `timeBounds`, and `formatTrackedTime` are exported for consistent calculations.

## Limits

Local mode is browser demo storage with the existing development bridge. Timer correctness depends on the device clock. Session operations are multiple client writes; simultaneous tabs/devices require server transactions for production race protection. This module does not certify attendance, import time into payroll, or calculate employment-law rules. Live Firebase authentication, rules deployment, and multi-user validation remain separate prerequisites.

## Verification

`src/lib/backend/reports.test.ts` exercises SOD → pause → reload → resume → stop → EOD, verifies excluded pause time and persistent data, and tests required fields, state guards, owner/workspace isolation, team-role access, midnight clipping, and weekly boundaries. Tests use isolated temporary stores.

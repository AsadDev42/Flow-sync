# FlowSync end-to-end flow checklist

This is a living test and handoff checklist, not a statement that every permutation has passed. Use a fresh demo or staging fixture; never test employee records or real payouts in the public sample. For 300-person UX checks, use **Scale demo → 300 people**; separate that from 300 simultaneous staging sessions.

Each flow must provide: **entry → required inputs → action → visible result → next responsible person → reload/deep-link → permission and error recovery**. A button appearing or a build passing is not completion. Keep the original record when switching views, and keep user text if a write fails.

## Project lifecycle, from blank project to closure

1. **Start:** An eligible owner goes to **Work → Projects → New Project**. Enter a name; set client, dates and objective if relevant. Blank name is rejected; save creates one project and returns to its exact workspace.
2. **Set responsibility:** In project Overview/Members, verify owner and status. Add an eligible teammate. The roles and next step should make clear who is doing the work and who reviews it. Update only this project.
3. **Plan:** From the project Tasks panel create a task in the same project; choose assignee, due date and priority. Verify it opens in Tasks and Board with the same ID, project, date and stage. Dependencies indicate what must finish first; only the supported demo transitions are enforced.
4. **Do the work:** Open the task and Start work. Attach a sample file and leave a handoff comment. Verify the exact file/comment remain attached to that task after reload.
5. **Review:** Send to review → open the same task from the project Review queue → Send back with context if changes are needed → send back into review → Mark done. Completed work exits the pending queue, history stays on the record, and the board reflects the same state.
6. **Close:** Return to the project. Review remaining work and change status to Completed when authorized. Verify the project record, tasks and members survive reload and normal back navigation; it must not behave like deletion or silently complete unrelated work.
7. **Recovery:** Confirm unauthorized role or wrong workspace cannot open/edit via a copied link. Check empty project, no search results, rejected create/write, mobile width, and local date handling on both sides of UTC. Record what recovery is visible and what is still unverified.

## Repeat the same approach in each area

| Area | Start → next step → successful finish | Failure or boundary worth checking |
| --- | --- | --- |
| Onboarding and Team | Enter sample or accept an eligible invite → see role and first step → find project/teammate → refresh | Invalid, revoked, duplicate invite; role preview is not real identity |
| Chats and tasks | Open channel/DM → reply, react, follow or save → find exact source → optionally create linked task | Cross-conversation drafts, no automatic posting, expired/missing original link |
| Inbox and Catch-up | Read alert or unread list → open exact allowed record → apply current read flow → return | Empty list, unread in another workspace, removed permission |
| Knowledge and Files | Upload/organize → find → preview → link to exact item → reopen | Unsupported file, broken link, stale SOP changes, wrong workspace, permission failure |
| Recording | Select capture if supported or upload clip → see recording → play/download → share exact workspace link | Denied device permission, missing clip, partial media, cancel without deletion |
| Calendar and Reminders | Create event/reminder → find date → snooze/resume or complete → reopen via exact link | Date/time-zone differences, denied notifications, no delayed push guarantee |
| Time and Reports | Start/pause/resume/stop or enter past time → correct overnight entry → report/export reconciles | No entries, failed update, personal/team boundaries, locked weekly review pending |
| Leave | Submit dated leave → assigned approver decides → employee sees result and balance | Invalid range, canceled/already decided request, unrelated approver, exact link recovery |
| Sample Payroll | Prepare profile/run → review → finalize → record sample paid item → payslip/run closes | Retry reconciliation and missing slip; never enable real payout here |
| AI | Ask an allowed factual question → read grounded result and linked context → recover missing data | Failed read must remain unavailable, not zero; no unconfirmed action claim |
| Settings, billing and integrations | Open appropriate section → see allowed settings or honest preview → apply and reload only if supported | Unauthorized/admin-only links, failed verification, no credential or paid activation in demo |
| Deployment | Build exact commit → unit and browser gates → deploy to Pages → verify public version stamp | Never publish unrelated changes or bypass a failing gate; preserve last working live release |

Update [the user guide](flowsync-user-guide.md) when a flow changes. For each verification state **exact build**, **role**, **width**, **fixture**, **observed outcome**, and **what was not tested**.

## Verified project lifecycle regression

In a fresh browser-local fixture with **zero projects**, Chromium at 390px and 1440px exercised the whole happy path plus validation: blank/invalid date produced no project; corrected create wrote one record; project member and task assignee were confirmed; due date, progress, attachment bytes and comment survived reload. The task went through review → send back → resubmit → done; the project reached 100% and was explicitly marked Completed. Both exact task and project links reopened. Inline validation fixed old mobile alert toasts covering the first newly created card. Separate staging users, live file providers and production permissions are not part of this check.

## Verified Calendar and reminder regression

Chromium demo checks used 390px (America/Los_Angeles) and 1440px (Asia/Karachi): create a titled event with a real start/end, reject invalid input without losing draft, reopen 00:30 and the expected 45-minute duration, edit via the exact event link, persist completion and cancel/confirm delete. The in-app scheduler no longer overflows a far-future reminder into an immediate alert. Reminder checks at 360/768/1440 verified exact Calendar links, snooze/undo and reload. External calendar delivery, closed-tab notification scheduling and physical device permissions were not verified.


## Weekly timesheet review regression

From **Time Tracker → Weekly timesheets → Try a fictional walkthrough**, review a fictional completed entry and its pause-adjusted duration, then submit. Reload to confirm revision 1 is locked; as the fictional reviewer, verify returning without a note is rejected, then return with a note. As the fictional employee change the sample entry note and submit revision 2. Approve only the current revision, then reload and open revision 1 to check its original entry and return note were preserved. The walkthrough does not change the workspace account, queue Leave approvals, or create a production record. For actual hosted use, still verify separate-account access, persisted reviewer assignments and staging authorization.

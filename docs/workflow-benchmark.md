# FlowSync workflow benchmark

[100 products, source links and observed workflows](workflow-benchmark-100.csv):
34 project/work management, 33 communications/knowledge, and 33 operations/scheduling. This is a qualitative review of public official product documentation, not account-level QA, pricing research, or a ranking. Scores, user adoption and end-to-end enterprise readiness were not inferred.

## What to change in FlowSync

| Workflow | Finding | Design response |
|---|---|---|
| Dashboard to action | A second project-progress panel duplicated Project Health; fixed-looking capacity percentages overstated what the demo knew. | Show separate past-due/on-hold project work with links; show actual counts of open assigned tasks rather than utilization estimates. |
| Save and return to context | Private saved content was split between two near-identical interfaces. | Keep one Saved for later entry point from either conversation screen, preserve private bookmarks, and jump to the source instead of copying message text. |
| Reminder delay and return | “Tomorrow” had been a 24-hour offset; users could not end snooze early, and queued alerts could use old state. | Label the exact local time, allow ending snooze, and re-read state before emitting a queued alert. |
| Day logs and payroll records | Acronyms obscured submit actions; advance copy sounded like initiating payment. | Use direct start/end-of-day labels and describe the advance form as recording an existing payment. |
| Light theme | Low-contrast labels and boundaries can obscure controls. | Fix light-mode token and semantic foreground pairings without replacing the Material system or changing the dark palette. |

The Tasks view also adds named due-date filters for today, after today, overdue, and no due date (Todoist / TickTick), without duplicating task records. Both conversation Tasks tabs open the actual new-task form; message-specific Create task still has its own source-aware flow.

Patterns carried forward, **not claimed as implemented here**: SOP review and verification with an owner (Notion / Tettra), edit and cancellation as an explicit leave decision when policy requires it (Factorial), and timesheet submit, lock and permissioned reopen (Toggl Track / Harvest). Avoid adding another module when the existing record can show the next action. Production delivery, permissions, concurrent load and actual money movement remain outside the demo benchmark.

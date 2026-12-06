# Make the everyday path shorter

The [original benchmark](workflow-benchmark-100.csv) and [extension](workflow-benchmark-extension.csv) cover 108 distinct documented products. They are not 108 hands-on trials or evidence that a FlowSync action is faster in production.

Ten independent reviewer assignments covered ClickUp, Slack, benchmark coverage, Linear, Asana/Notion/Trello, implementation, mobile and accessibility, project overview, scale, and product critique. The through-line: give people the next useful action first, keep their context, and keep advanced options one click away rather than inventing another module.

## First changes to verify

| Flow | Target | Evidence needed |
| --- | --- | --- |
| New task | Start with title and a visible eligible Project. From a project, keep the Project field locked. More details reveals the same draft, not a second modal. | Create exactly one task with Enter; compare fast and expanded paths; check cancel, error, unauthorized project and mobile keyboard. |
| Project work | Filter the same project tasks by **All**, **My open**, **Overdue**, or **Needs review**, with search and pagination of displayed rows. A project row opens the exact task. | Combine filters, reload and use Back to project. Check mixed status/review fixtures and project scope. No cloned tasks. |
| Message to task | Keep exact source and don't copy private content. Later, consider remembering the last eligible Project after a successful create. | Verify shared or private cases against current project and conversation permissions. |
| Task detail | Leave status, next action, assignee and due date easy to find; defer empty advanced sections. Keep checklist Steps separate from full assignable tasks. | On a 390px screen, a first-time user can identify what to do next without searching every panel. |
| Scale | Browser fixtures show dense data; production needs bounded indexed reads and separate staging sessions. | Exercise 30, 31 and 120 projects; no duplicate records across page cursors, independent signed-in roles, and actual p50/p95 measurements. |

## Reference patterns

- [ClickUp task creation](https://help.clickup.com/hc/en-us/articles/6309647350807-Create-a-task) and [task field/step divisions](https://help.clickup.com/hc/en-us/articles/34958820098839-Custom-Fields-subtasks-relationships-and-attachments).
- [Slack Lists message capture](https://slack.com/help/articles/27452748828179-Use-lists-in-Slack) and [Slack messages and drafts](https://slack.com/help/articles/201457107-Send-and-read-messages).
- [Linear issue creation](https://linear.app/docs/creating-issues), [Asana focused project views](https://help.asana.com/s/article/project-customization-and-views?language=en_US), and [GitHub sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues).
- [WCAG dragging alternatives](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) and [Firestore query disjunction limits](https://firebase.google.com/docs/firestore/query-data/queries) are later release gates, not capabilities demonstrated by the local UI.

See the [task depth audit](task-project-depth-audit.md) for the previously verified flows and the remaining hosted work.

# Closing QA: Projects, Tasks and Board by demo role

Date: 2026-12-07. Audit baseline: GitHub Pages demo source at `80712da36b8a9b7ef167221da349b1b21826a8a0`. Isolated local production-mode Pages build; Chromium 158; phone (390 px) and desktop (1440 px) browser viewports; default settings, reduced motion. No customer data or hosted identity was used.

The Workspace Guide actually exposes Super Admin, Owner, Admin, Manager, Team Lead, Member, and Client. It labels this a role *preview*, not a production account or permission check. This QA opened fresh browser contexts and made a fictional project/task through the Owner UI for each role, then shared the fixture with the sample identity and selected the role through the visible picker.

## Checklist

1. Projects list: locate the exact fixture and inspect New Project. If offered, create a separate fictional project and reload.
2. Open the fixture card, use **Open project workspace**, and verify the exact route plus Edit project and Create first or next task affordances.
3. Click **View project members**; verify the Members tab and whether Add member starts disabled before selection.
4. Click **Review project tasks**, switch to Needs review, confirm the appropriate empty result, then Clear filters. Click the exact task row.
5. Where **New task** is offered in the project, create a separate task with the project locked and verify the exact task detail still opens after reload.
6. Inspect Steps and, where editable, add and complete a step and reload. Inspect **Activity & comments**, verify empty submission is disabled, and post/reload a normal task comment where available.
7. Return to the project, click **Open task board**, and confirm the exact project selection. Cycle List/Calendar/Timeline/Board and open the actual task card; check document width and JavaScript page errors.
8. Record visible permissions or UI mismatches separately from desired capabilities. No privileged action or unauthorized write against a hosted system was exercised.

## Result matrix

“Passed” describes the checklist above, not a role authorization sign-off. For edit and member controls, the audit checked presence and enabled/disabled state, not all writes.

| Demo role | Project create / edit affordance | Project member controls | Project task create + reload | Task step edit + reload | Shared task comment + reload | Board routes, views, card |
| --- | --- | --- | --- | --- | --- | --- |
| Super Admin | Created / Edit present | Selector, Add disabled until selection | Passed | Passed | Passed | Passed |
| Owner | Created / Edit present | Selector, Add disabled until selection | Passed | Passed | Passed | Passed |
| Admin | Created / Edit present | Selector, Add disabled until selection | Passed | Passed | Passed | Passed |
| Manager | Created / Edit present | Add absent | Passed | Passed | Passed | Passed |
| Team Lead | **Unexpectedly created** / Edit present | Add absent | Passed | Passed | Passed | Passed |
| Member | Create disabled / Edit absent | Add absent | Passed | Passed | Passed | Passed |
| Client | Create disabled / Edit absent | Add absent | Create absent | Edit absent | Passed | Read navigation passed; **write controls shown** |

## Verified permission/interaction mismatches

- **Team Lead can create projects despite default permission saying no.** At both widths, New Project was enabled, the fictional project was created, and it remained after reload. The default `Create Projects` setting is false for Team Lead. Preserve Team Lead edit/task capability while unifying the list creation gate with project permissions.
- **Client gets Board write affordances on a shared project.** At both widths, **Add Column** was enabled and clicking it opened the editor, while **New task** was enabled in Board → List. Projects correctly disabled New Project; the canonical Project Workspace omitted Edit project, New task and membership editing; task Steps omitted editing. No Board edit was performed. A normal task comment on the shared fixture was permitted and remained after reload; do not remove that collaboration path when correcting unrelated write affordances.
- **Board card activation differs by input.** At 1440 px as Owner, pointer on the actual title opened the task. The keyboard-focused card itself did not open on Enter. Actions → Open task worked with keyboard, so there is an indirect workaround. Prefer an explicit keyboard-activated task title/button and separate drag handle.
- **Other client editing affordances merit checking.** The same task sheet visibly offered Start work and Add dependency. No workflow change was attempted from those controls, so this record does not claim a hosted permission bypass or successful write.

## Not certified

No claims of production roles/auth, a multi-account approval cycle, all card actions, drag/drop, every status transition, HR/payroll actions, every route, or cross-device performance. This is a first scoped role walkthrough. Rerun on the next candidate with the same fictional fixture; compare the changed role outcomes before reporting the full platform closed.

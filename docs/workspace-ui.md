# Workspace UI

The workspace uses a compact productivity-app layout inspired by ClickUp. Shared styling is implemented in code; the product design planning documents remain outside the repository.

## Shared layout

`src/components/Layout.tsx` renders a narrow workspace rail, grouped navigation, a workspace/member footer, a page breadcrumb, and the existing recording, reminder, theme, notification, and profile controls. Mobile navigation stays in the existing sheet. My Tasks and Task Board have separate navigation entries.

`src/index.css` supplies neutral surfaces, purple accents, softer borders, compact headings and tables, and reduced-motion support. Both light and dark themes are supported. Workspace appearance settings still control theme, density, and custom branding.

Shared Button, Input, Card, Tabs, and Dialog components define consistent control heights, corners, focus states, and surfaces across their consumers. View switches and tabs use rounded segmented controls with a lavender selected state in dark mode.

## Page loading and recovery

Routes and the workspace layout load on demand, so opening the landing page or dashboard does not download every page module. A loading status covers deferred pages while the workspace navigation stays mounted. Page rendering or download failures show reload and dashboard recovery controls; navigating to another route clears the error without resetting the workspace shell.

The main production JavaScript entry decreased from approximately 2.22 MB to 1.24 MB before compression in the December 6 checkout. This measures the entry chunk, not total transferred bytes or page load time. Shared backend and context code remains eager, so further bundle reduction is still possible.

## Task Board

The board header shows the selected project and total project task count. Project and view selectors remain rounded controls. The toolbar exposes search, filters, New Task, and Add Column. Columns have colored status dots, task counts, menu actions, and an explicit empty/filter state. Drag-and-drop, task details, duplication, deletion, and the list/calendar/timeline views retain their existing handlers.

## Team page

`#/settings?tab=team` displays **Team Directory** with team-specific descriptive text and no Settings tab strip. The team roster and invitation controls remain available. The Settings sidebar link opens general settings. Settings tabs are URL-driven so browser navigation and direct links select the same content.

## Verification

Run `npm run build` after shared UI changes. In the browser, check Dashboard, Projects, My Tasks, Task Board, collaboration pages, Integrations, Reports, and Settings. Verify Team has no Settings strip, all four board views switch, modal controls work, and light/dark and mobile layouts remain usable. Do not create or remove real workspace data solely for visual checks.

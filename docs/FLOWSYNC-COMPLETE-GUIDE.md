# Flow-sync — Complete A-to-Z Guide

*Everything used to design and build Flow-sync: the design system, the UI, the frontend stack, the backend, the tooling, the reference repos, the prompts and instructions behind the build, every decision and pivot, and the phase-by-phase history. Compiled 2026-12-06 from the plan documents in `~/workspace/flowsync-plan/` and the repository at `~/workspace/flowsync-work` (branch `rebuild/phase-5` — refreshed at the end of Phase 5). Where a fact is not in the sources, it is marked **not documented** rather than guessed.*

*Companion source documents: `AUDIT.md` (Phase 1 audit, 47 broken flows), `REQUIREMENTS.md` (product spec, §§0–14), `FLOWS.md` (A-to-Z flow map, 21 sections), `DESIGN.md` (design-system decision), `STACK.md` (stack decision), `TEAM-PLAN.md` (team roles + build order).*

---

## Table of Contents

1. [Project overview & status](#1-project-overview--status)
2. [Design system (complete)](#2-design-system-complete)
3. [UI components & Storybook](#3-ui-components--storybook)
4. [Frontend stack (complete, with versions)](#4-frontend-stack-complete-with-versions)
5. [Backend — Firebase / Google Cloud architecture](#5-backend--firebase--google-cloud-architecture)
6. [Tooling & quality gates](#6-tooling--quality-gates)
7. [Reference repos & tools installed](#7-reference-repos--tools-installed)
8. [All prompts & instructions](#8-all-prompts--instructions)
9. [Decision log — every pivot and why](#9-decision-log--every-pivot-and-why)
10. [Phase-by-phase build history & current status](#10-phase-by-phase-build-history--current-status)
11. [What remains + the Firebase-keys blocker](#11-what-remains--the-firebase-keys-blocker)

---

## 1. Project overview & status

**What it is.** Flow-sync is a Slack-like team workspace for small teams (~5–50 people, Pixel2Tech-scale): channels/messages, tasks/kanban, projects, calendar, reminders, time tracking, files, video/screen recording, AI assistant, SOPs, reports, billing, integrations — plus two modules the user added that never existed in the original code: **leave approvals** and **payroll management**.

**Names.** The original codebase used three names at once — OneFlow (localStorage keys, landing page), OneHive (HTML title, AI assistant name, migration filename), FlowSync (repo name). The working name throughout the rebuild is **Flow-sync** (the repo name, and the name the user uses). Final product name is **still unconfirmed by the user** (options Flow-sync / OneFlow / OneHive were put to him; no answer recorded). This is an open item, not a blocker for build work.

**Where it came from.** The starting point was the user's existing repo `AsadDev42/Flow-sync`. The Phase 1 audit found a broad, polished UI (22 pages, ~56 shadcn/ui components, ~13,000+ lines of page code) sitting on **no real backend at all**: `src/lib/supabase.ts` exported a hand-written mock (localStorage demo data, demo-user auth, stubbed realtime). Real-backend functionality: **0%**. The rebuild kept the UI investment and the sound `db.ts` repository layer, and rebuilt everything fake, flow by flow.

**Current status (2026-12-06).**

| Item | State |
|---|---|
| Phases complete | Phase 1 (audit & planning), Phase 2 (foundation), 4a (workspace/messaging/notifications/clients), 4b (tasks/kanban/projects), 4c (calendar/reminders), 4d (files/recordings), 4e (time tracker/reports), 4f (leave approvals), 4g (payroll), 4h (SOPs), 4i (AI assistant), 4j (integrations), 4k (billing + landing), **Phase 5 (hardening & launch prep)** |
| Overall completion | **The rebuild is functionally complete** — every planned phase is built and gated. What remains is launch, not build: the Firebase go-live items in §11.3/§11.4, collected in `docs/launch-checklist.md` |
| Working branch | `rebuild/phase-5` = source of truth |
| Backend mode today | **Local demo mode** — demo user, browser-local data (user's explicit decision, reconfirmed 2026-12-06: "demo data for now, Firebase later"). Firebase code is complete and ready; it activates when the user supplies a Firebase project's `VITE_FIREBASE_*` keys |
| Tests | **172/172 passing** (13 test files, Vitest) — verified at Phase 5 close, 2026-12-06 |
| Gates at last phase | build ✅ · `tsc --noEmit` 0 errors · lint 0 errors / 14 warnings · Storybook builds ✅ |
| Live deployment | **None.** Nothing is deployed against a real backend; Firebase keys are the blocker (see §11) |

**Roles model.** Seven roles are modelled: Super Admin, Owner, Admin, Manager, Team Lead, Member, Client (`REQUIREMENTS.md` §0). In Firestore rules the org-level roles in force are `Owner | Admin | Member` on `organization_members` docs (see §5.4).

---

## 2. Design system (complete)

Source: `DESIGN.md` (Phase 1 decision document) + `tokens/` in the repo + `tokens/README.md`.

### 2.1 The decision

> **Design language: Material Design 3 (M3). Implementation layer: the shadcn/ui + Radix + Tailwind stack already in the project, re-specified strictly to M3.**

- M3 governs the spec: colour roles, type scale, elevation levels, shape scale, component anatomy, interaction states (hover/pressed/focus/disabled state layers).
- Radix primitives remain the component engine (best-in-class accessible behaviour; the ~56 existing `ui/` components are built on them). Components are re-specified to M3 (sizes, radii, elevation, state layers, touch targets), not replaced.
- **Tokens are the single source of truth**, produced by Style Dictionary. No component may hardcode a colour, spacing, radius or shadow.
- **Icons: Lucide only** — one icon set, one stroke weight, three sizes (16/20/24).
- **Theme: white (light) first** — the user's preference. The app previously defaulted to dark; that was flipped (`ThemeProvider defaultTheme="light"` in `src/App.tsx`). A dark theme may be derived from the same tokens later; light is the review target for every screen.

### 2.2 Why MUI was rejected (recorded in DESIGN.md §2)

| Factor | Adopt MUI | Keep Radix/shadcn, spec to M3 (chosen) |
|---|---|---|
| Existing investment | Discards ~56 working `ui/` components + all 22 pages' conventions — near-total UI rewrite | All components survive; re-tokenised and re-specified |
| Styling model | MUI brings Emotion (runtime CSS-in-JS) + its own theme engine, fighting Tailwind — two competing styling systems | One styling model (Tailwind + CSS variables) already in place |
| Accessibility | Good | Radix is at least as good |
| Visual identity | Default MUI looks instantly like "a Google app" — generic in its own way | M3 discipline without the off-the-shelf look; product keeps its identity |
| Bundle/ops | Adds a large second component runtime | No new runtime |

MUI, Mantine and Ant Design repos are **reference libraries only, never code dependencies** — "Two component libraries in one product is how 'AI slop' inconsistency happens; that is explicitly out."

### 2.3 Token architecture (Style Dictionary)

- Source of truth: `tokens/*.json` (DTCG format: `$value` + `$type`). Edit tokens **only** there.
- Build: `style-dictionary.config.mjs` (custom formats `fs/css-variables` and `fs/ts-tokens`), run via `npm run tokens` (style-dictionary ^5.8.0).
- Outputs (generated, never hand-edited, committed with the source change):
  - `src/styles/tokens.css` — CSS custom properties under `:root` (`--fs-color-*`, `--fs-space-*`, `--fs-radius-*`, `--fs-type-*`, `--fs-elevation-*`, `--fs-motion-*`).
  - `src/styles/tokens.ts` — typed `tokens` export consumed by `tailwind.config.ts` and app code.
- `src/index.css` maps the M3 tokens onto the shadcn/ui CSS variables (`--background`, `--primary`, `--sidebar-*`, `--radius`, …) that components already consume. A derived `.dark` block is kept so nothing breaks.
- The old runtime theme-injection in `WorkspaceContext` (override `<style>` tags, per-workspace gradients/fonts) was **removed**. Workspace branding survives only as **one token: the brand colour seed**, from which M3 colour roles derive. Font/density/gradient customisation is gone.
- Tailwind consumes tokens directly: spacing keys `fs-<px>`, fontSize keys for the whole M3 type scale (`display-lg` … `label-sm`), `boxShadow: elevation-0…5`, `transitionDuration: micro/short/medium/standard`, `transitionTimingFunction: fs-standard / fs-emphasized / fs-spring-gentle / fs-spring-snappy` (all from `tailwind.config.ts`).

### 2.4 Colour tokens (tokens/color.json — M3 roles, light theme)

Seed: **indigo `#4F46E5`** (workspace brand colour). All values below are the actual token values.

| Role | Value | Role | Value |
|---|---|---|---|
| primary | `#4F46E5` | surface | `#FCFCFF` |
| onPrimary | `#FFFFFF` | background | `#FCFCFF` |
| primaryContainer | `#E0E7FF` | onBackground / onSurface | `#1C1B21` |
| onPrimaryContainer | `#312E81` | onSurfaceVariant | `#494552` |
| secondary | `#5F5C7A` | surfaceVariant | `#E5E1EE` |
| onSecondary | `#FFFFFF` | surfaceContainerLowest | `#FFFFFF` |
| secondaryContainer | `#E4E1F2` | surfaceContainerLow (sidebar step) | `#F7F6FA` |
| onSecondaryContainer | `#2E2A3F` | surfaceContainer | `#F1F0F5` |
| tertiary | `#7C3AED` | surfaceContainerHigh | `#EBEAF0` |
| onTertiary | `#FFFFFF` | surfaceContainerHighest | `#E5E4EB` |
| tertiaryContainer | `#EDE9FE` | outline | `#7A7786` |
| onTertiaryContainer | `#4C1D95` | outlineVariant (hairlines) | `#C9C5D4` |
| error | `#BA1A1A` | inverseSurface | `#313033` |
| onError | `#FFFFFF` | inverseOnSurface | `#F4EFF4` |
| errorContainer | `#FFDAD6` | inversePrimary | `#A5B4FC` |
| onErrorContainer | `#410002` | | |

White-theme rules (DESIGN.md §4): structure from **hairlines (outlineVariant) and spacing, not shadows and gradients** (the old UI's gradients were removed); brand colour used sparingly — primary actions, active nav indicator, links, focus rings; cards sit at elevation 0/1.

### 2.5 Typography tokens (tokens/typography.json — M3 type scale)

Font family: **Inter**, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif.

| Scale | Size | Line height | Weight | Letter spacing |
|---|---|---|---|---|
| display-large | 3.5625rem (57px) | 4rem | 400 | −0.0156rem |
| display-medium | 2.8125rem (45px) | 3.25rem | 400 | 0 |
| display-small | 2.25rem (36px) | 2.75rem | 400 | 0 |
| headline-large | 2rem (32px) | 2.5rem | 400 | 0 |
| headline-medium | 1.75rem (28px) | 2.25rem | 400 | 0 |
| headline-small | 1.5rem (24px) | 2rem | 400 | 0 |
| title-large | 1.375rem (22px) | 1.75rem | 400 | 0 |
| title-medium | 1rem (16px) | 1.5rem | 500 | 0.0094rem |
| title-small | 0.875rem (14px) | 1.25rem | 500 | 0.0063rem |
| body-large | 1rem (16px) | 1.5rem | 400 | 0.0313rem |
| body-medium | 0.875rem (14px) | 1.25rem | 400 | 0.0156rem |
| body-small | 0.75rem (12px) | 1rem | 400 | 0.025rem |
| label-large | 0.875rem (14px) | 1.25rem | 500 | 0.0063rem |
| label-medium | 0.75rem (12px) | 1rem | 500 | 0.0313rem |
| label-small | 0.6875rem (11px) | 1rem | 500 | 0.0313rem |

Hard rule: M3 scale only — no ad-hoc `text-[15px]` (the old sidebar used one).

### 2.6 Spacing tokens (tokens/spacing.json — 4-pt scale only)

`0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64` (px keys; values 0rem–4rem). DESIGN.md's working subset: 4/8/12/16/24/32/48. No arbitrary values like `p-[13px]`.

### 2.7 Shape tokens (tokens/shape.json — M3 shape scale)

| Token | Value | Use |
|---|---|---|
| none | 0 | — |
| extraSmall | 0.25rem (4px) | — |
| small | 0.5rem (8px) | — |
| medium | 0.75rem (12px) | **Default for buttons and cards** (`--radius`) |
| large | 1rem (16px) | — |
| extraLarge | 1.75rem (28px) | — |
| full | 9999px | Chips, avatars, pills |

Buttons: one system — 3 sizes (sm/md/lg mapped to M3 heights), 4 variants (filled, tonal, outlined, text) + destructive.

### 2.8 Elevation tokens (tokens/elevation.json — M3 levels 0–5)

| Level | Shadow |
|---|---|
| level0 | `none` |
| level1 | `0 1px 2px 0 rgb(28 27 33 / 0.08), 0 1px 3px 1px rgb(28 27 33 / 0.05)` |
| level2 | `0 1px 2px 0 rgb(28 27 33 / 0.08), 0 2px 6px 2px rgb(28 27 33 / 0.05)` |
| level3 | `0 1px 3px 0 rgb(28 27 33 / 0.08), 0 4px 8px 3px rgb(28 27 33 / 0.05)` |
| level4 | `0 2px 3px 0 rgb(28 27 33 / 0.08), 0 6px 10px 4px rgb(28 27 33 / 0.05)` |
| level5 | `0 4px 4px 0 rgb(28 27 33 / 0.08), 0 8px 12px 6px rgb(28 27 33 / 0.05)` |

Restraint on the white theme: cards at level 0/1; elevation is not decoration.

### 2.9 Motion tokens & rules (tokens/motion.json + DESIGN.md §5)

- **Library: framer-motion — the only animation library.** react-spring and GSAP repos in `muse-tools` are reference reading, not additions.
- Durations: micro **120ms**, short **180ms**, medium **240ms**, standard **300ms**. Micro interactions 120–200ms; standard transitions ≤ 300ms; anything longer must justify itself.
- Easing tokens: standard `cubic-bezier(0.2, 0, 0, 1)`; emphasized `cubic-bezier(0.05, 0.7, 0.1, 1)`; springGentle `cubic-bezier(0.34, 1.3, 0.64, 1)`; springSnappy `cubic-bezier(0.34, 1.56, 0.64, 1)`; linear `cubic-bezier(0, 0, 1, 1)`. In code, framer-motion uses real spring presets (gentle/snappy) — the cubic-beziers are the CSS-context approximations.
- Character (Apple HIG-like restraint): motion explains a change, never decorates. Springs over fixed tweens; fades + small translations (8–16px) for enter/exit; sheets/dialogs scale from 0.96 + fade; **no** bounces, spins, parallax, or staggered confetti. No route-change theatrics.
- `prefers-reduced-motion` respected globally: springs collapse to short fades.
- Loading states use layout skeletons (shadcn `Skeleton`), not spinners on blank pages.

### 2.10 Design references — what was borrowed from what (DESIGN.md §7)

| Reference | Borrow | Don't borrow |
|---|---|---|
| Slack | Channel/DM information architecture; message density; unread/mention signalling | Visual clutter, legacy chrome |
| Linear | White-theme restraint; hairline structure; keyboard-first speed; task-detail polish; motion restraint | Its exact aesthetic — reference, not clone |
| Notion | Document reading experience (SOPs); calm typography; teaching empty states | Anything-goes page sprawl |
| Material Design 3 (guidelines + MUI as reference implementation) | Token roles, component specs, state layers, elevation/shape/type systems | MUI's code; the default "Google app" look |
| Apple Human Interface Guidelines | Motion character (springs, restraint); sheet/dialog behaviour; reduced-motion respect | iOS-native visual idioms |
| Loom | Recording flow (countdown, floating controls, post-record preview → share); recordings-library layout | Its marketing-site style |
| Mercury / modern fintech dashboards | Payroll pattern reference: dense-but-calm data tables, money formatting, review-before-commit flows | — |

### 2.11 Storybook as the design-system home (DESIGN.md §6)

- Storybook is **mandatory workflow**, set up in the foundation phase before feature rebuilds.
- Every `ui/` component gets stories covering its M3 states in the white theme; token reference pages are generated from Style Dictionary output (docs *are* the tokens, so they can't drift); interactive feature components get stories with realistic data.
- **Definition of done for any UI work:** component exists in Storybook, uses only tokens, matches its M3 spec, reviewed in Storybook (light theme) before merge. *A component without a story doesn't ship.*
- Config: `.storybook/main.ts` — framework `@storybook/react-vite`, addons `@storybook/addon-essentials` + `@storybook/addon-themes`, story glob `../src/**/*.stories.@(ts|tsx)`.

---

## 3. UI components & Storybook

### 3.1 Component library — `src/components/ui/` (shadcn/ui on Radix, re-specified to M3)

52 files: 47 component files, 4 story files, 1 hook. Configured by `components.json` (style `default`, `tsx: true`, `rsc: false`, Tailwind CSS variables on, aliases `@/components`, `@/components/ui`, `@/lib`, `@/hooks`, `@/lib/utils`). Note: `components.json` still records `baseColor: "slate"` — the M3 neutral is applied by mapping tokens onto the CSS variables in `src/index.css`, not via the shadcn base-colour setting (see §9, drift notes).

accordion · alert · alert-dialog · aspect-ratio · avatar · badge · breadcrumb · button · calendar · card · carousel · chart · checkbox · collapsible · command · context-menu · dialog · drawer · dropdown-menu · form · hover-card · input · input-otp · label · menubar · navigation-menu · pagination · popover · progress · radio-group · resizable · scroll-area · select · separator · sheet · sidebar · skeleton · slider · sonner · switch · table · tabs · textarea · toast · toaster · toggle · toggle-group · tooltip · (+ `use-toast.ts` hook)

### 3.2 Feature & shared components — `src/components/`

| Component | Purpose / phase |
|---|---|
| `Layout.tsx` | App shell: workspace rail, sidebar, notification/reminder badges, global recorder mount |
| `NavLink.tsx` | Router-aware nav link |
| `TaskDetailSheet.tsx` | The one task-detail implementation: subtasks, comments, activity, attachments (4b) |
| `ScreenRecorder.tsx` (+ stories) | getDisplayMedia/MediaRecorder capture widget — screen + camera modes, discard semantics (4d) |
| `GlobalReminders.tsx` | Reminder firing engine: permission, schedule polling, loop-proof mark-notified (4c) |
| `GlobalAIAssistant.tsx` | Floating AI overlay (pre-existing; AI rebuild is a later phase) |
| `InviteStatusChip.tsx` (+ stories) | Invite status chip (4a) |
| `files/FileCard.tsx` (+ stories) | File grid card: preview/thumbnail states incl. honest "No preview available" (4d) |
| `kanban/KanbanCard.tsx` (+ stories) | Kanban card for the dnd-kit board (4b) |
| `projects/ProjectCard.tsx` (+ stories) | Project card with real computed progress/member counts (4b) |
| `recordings/RecordingCard.tsx` (+ stories) | Recording card with persisted real duration (4d) |
| `reminders/ReminderCard.tsx` (+ stories) + `reminderUtils.ts` | Reminder card + bucket/colour-token helpers (4c) |
| `time/TimerPanel.tsx`, `time/TimeEntryRow.tsx`, `time/ManualEntryDialog.tsx` (+ stories for the first two) | Timer UI, entry rows, manual-entry dialog (4e) |
| `leave/LeaveBalanceCard.tsx`, `leave/LeaveRequestRow.tsx`, `leave/ApplyLeaveDialog.tsx`, `leave/leaveUtils.ts` (+ stories for card/row) | Leave balances, request rows, apply dialog (4f) |
| `payroll/PayProfileDialog.tsx`, `payroll/PayrollStatusChip.tsx`, `payroll/PayslipView.tsx` (+ stories for all three) | Pay-profile editing, run status chip, payslip view with printable layout (4g) |

### 3.3 Storybook inventory — 18 story files

- **UI primitives:** `ui/button.stories.tsx`, `ui/card.stories.tsx`, `ui/dialog.stories.tsx`, `ui/input.stories.tsx`
- **Feature components:** InviteStatusChip · ScreenRecorder · FileCard (Image/Pdf/Video/NoPreview) · KanbanCard · ProjectCard · RecordingCard (Default/WithDuration/NoPreview) · ReminderCard (Upcoming/Overdue/Snoozed/Completed/Recurring/LegacyColor) · TimerPanel (Idle/Running/Paused) · TimeEntryRow (Completed/Manual/Running) · LeaveBalanceCard (Normal/LowRemaining/NoCapUnpaid/WithPending/WithAdjustment) · LeaveRequestRow (Pending/PendingForApprover/Approved/Rejected/Cancelled/HalfDay/WithAttachment) · PayProfileDialog · PayrollStatusChip · PayslipView
- Scripts: `npm run storybook` (dev, port 6006), `npm run build-storybook` (gate).

### 3.4 Pages — `src/pages/` (25)

AIAssistant · Auth · Billing · Calendar · Channels · Dashboard · Files · Index (landing) · Integrations · JoinWorkspace (`/join/:token`, new in 4a) · Kanban · Leave (new, 4f) · Messages · NotFound · Notifications · Onboarding · Payroll (new, 4g) · Projects · Reminders · Reports · SOPs · Settings · Tasks · TimeTracker · VideoRecording

**Routes** (from `src/App.tsx`; still **HashRouter** — see drift notes §9): `/` → dashboard · `/login`, `/auth` · `/onboarding` · `/join/:token` · `/dashboard` `/projects` `/tasks` `/kanban` `/channels` `/messages` `/calendar` `/video-recording` `/files` `/ai` `/reminders` `/notifications` `/settings` `/integrations` `/billing` `/sops` `/reports` `/time-tracker` (restored as a real route in 4e) `/leave` `/payroll` · `*` → NotFound.

**Contexts & hooks:** `src/contexts/WorkspaceContext.tsx` (workspace/member state, slimmed to the data layer; runtime theme injection removed) · `src/hooks/use-toast.ts`, `use-mobile.tsx`, `useDisplayUrl.ts` (resolves durable storage pseudo-URLs to live display URLs at render, 4d).

---

## 4. Frontend stack (complete, with versions)

Source: `package.json` at commit `9952295`. Principle (user's, recorded in `STACK.md`): **one clear best-in-class pick per capability** — his example: "for 3D it must be Three.js, nothing else."

### 4.1 Core

| Capability | Pick | Version | Notes |
|---|---|---|---|
| App framework | Vite + React + TypeScript SPA | vite ^5.4.19 · react/react-dom **^19.3.1** · typescript ^5.8.3 | SPA fits an auth-gated app (no SSR/SEO need). STACK.md's React 19 upgrade was **applied in Phase 5** (with @types/react ^19.3.3, next-themes ^0.4.6, vaul ^1.1.2 — peer-range bumps only; all gates green). Routing is **BrowserRouter** since Phase 5 (STACK.md decision, replacing HashRouter) |
| Build plugin | @vitejs/plugin-react-swc | ^3.11.0 | `vite.config.ts`: alias `@` → `src`, dev server port 8080, `base: "./"` |
| Routing | react-router-dom | ^6.30.1 | Still HashRouter in code; BrowserRouter change documented as planned, not applied (§9) |
| Server state | TanStack Query (@tanstack/react-query) | ^5.83.0 | Standardised data wiring per phase |
| Styling | Tailwind CSS | ^3.4.17 | + tailwindcss-animate ^1.0.7, @tailwindcss/typography ^0.5.16, autoprefixer ^10.4.21, postcss ^8.5.6; theme driven by generated tokens (§2.3) |
| Class utilities | clsx ^2.1.1 · tailwind-merge ^2.6.0 · class-variance-authority ^0.7.1 | | shadcn/ui convention |
| Forms & validation | react-hook-form ^7.61.1 · @hookform/resolvers ^3.10.0 · zod ^3.25.76 | | The standard pairing; adopted consistently in rebuilt flows |
| Drag & drop | **dnd-kit** (@dnd-kit/core ^6.3.1, sortable ^10.0.0, utilities ^3.2.2) | | Replaced hand-rolled HTML5 DnD on the Kanban board (4b) |
| Motion | **framer-motion** ^12.40.0 | | The ONLY motion library (§2.9) |
| Icons | **lucide-react** ^0.462.0 | | The ONLY icon set |
| Backend client | firebase ^13.4.0 | | Firestore + Storage + Auth SDKs (§5) |
| Dates | date-fns ^3.6.0 · react-day-picker ^8.10.1 | | |
| Charts | recharts ^2.15.4 | | |
| Toasts | sonner ^1.7.4 (+ Radix toast) | | |
| Theming | next-themes ^0.4.6 | | `defaultTheme="light"` (bumped from ^0.3.0 in Phase 5 for React 19 peer support) |
| Misc UI | cmdk ^1.1.1 (command palette) · vaul ^1.1.2 (drawer; bumped from ^0.9.9 in Phase 5 for React 19 peer support — the Drawer component is not used at runtime anywhere in the app) · embla-carousel-react ^8.6.0 · react-resizable-panels ^2.1.9 · input-otp ^1.4.2 · qrcode.react ^4.2.0 | | |

### 4.2 Radix primitives (the component engine) — all ^1.x/^2.x as pinned

react-accordion 1.2.11 · react-alert-dialog 1.1.14 · react-aspect-ratio 1.1.7 · react-avatar 1.1.10 · react-checkbox 1.3.2 · react-collapsible 1.1.11 · react-context-menu 2.2.15 · react-dialog 1.1.14 · react-dropdown-menu 2.1.15 · react-hover-card 1.1.14 · react-label 2.1.7 · react-menubar 1.1.15 · react-navigation-menu 1.2.13 · react-popover 1.1.14 · react-progress 1.1.7 · react-radio-group 1.3.7 · react-scroll-area 1.2.9 · react-select 2.2.5 · react-separator 1.1.7 · react-slider 1.3.5 · react-slot 1.2.3 · react-switch 1.2.5 · react-tabs 1.1.12 · react-toast 1.2.14 · react-toggle 1.1.9 · react-toggle-group 1.1.10 · react-tooltip 1.2.7

### 4.3 Dev tooling (versions in §6)

storybook ^8.6.19 (+ addon-essentials ^8.6.14, addon-themes ^8.6.19, @storybook/react-vite ^8.6.19) · style-dictionary ^5.8.0 · vitest ^3.2.4 · @testing-library/react ^16.0.0 · @testing-library/jest-dom ^6.6.0 · jsdom ^20.0.3 · eslint ^9.32.0 (+ @eslint/js, typescript-eslint ^8.38.0, eslint-plugin-react-hooks ^5.2.0, eslint-plugin-react-refresh ^0.4.20, globals ^15.15.0) · @types/react ^19.3.3 · @types/react-dom ^19 · @types/node ^22.16.5

### 4.4 TypeScript config

`tsconfig.app.json`: target ES2020, module ESNext, moduleResolution bundler, jsx react-jsx, path alias `@/*` → `./src/*`, `types: ["vitest/globals"]`. Note: `strict: false` and the `noUnused*`/`noImplicitAny` checks are off — recorded here as found, not endorsed.

### 4.5 Per-capability decisions from STACK.md (the original evaluation)

| Capability | Pick | Status vs plan |
|---|---|---|
| App framework | Vite + React 19 + TS | Kept Vite/TS; **React 19 upgrade pending** |
| Routing | react-router-dom, BrowserRouter | **Pending** (HashRouter still in code) |
| Server state | TanStack Query | ✅ |
| Backend platform | ~~Supabase~~ → **Google Cloud / Firebase** | **PIVOTED by user decision after STACK.md was written** — see §9. Everything below that said "Supabase" was re-pointed to Firestore/Storage/Functions |
| Auth | Firebase Auth (planned) | Demo user retained for now by user decision; `firebaseAuth` exported and ready |
| Realtime | Firestore listeners / channel shim | ✅ in the data layer (both modes expose the same channel interface) |
| Kanban DnD | dnd-kit | ✅ (4b) |
| Files & storage | Firebase Storage, private + signed URLs | ✅ built as files; live use awaits keys |
| Recording | Browser-native getDisplayMedia + MediaRecorder | ✅ (4d); Mux named as a future option only on evidence of need |
| AI assistant | OpenAI via Cloud Functions (server-side proxy) | Function built (`aiChat`); AI UI rebuild is a later phase |
| Billing | Stripe (Checkout + Portal + webhooks) | Later phase (Billing not yet rebuilt) |
| Payroll calculations | Inside the backend platform | ✅ pure `payrollCompute` mirrored client + Cloud Function (4g) |
| Payslip PDFs | @react-pdf/renderer was the STACK.md pick | 4g shipped a printable payslip view instead; **@react-pdf/renderer is not in package.json** — PDF generation is not documented as implemented |
| Transactional email | Resend via Cloud Function | Email triggers built (`functions/src/email.ts`, Resend); unconfigured until secrets exist |
| Forms | react-hook-form + zod | ✅ |
| Design system | shadcn/ui + Radix + Tailwind → M3; Style Dictionary; Lucide | ✅ |
| Component docs | Storybook | ✅ mandatory |
| Motion | framer-motion only | ✅ |
| 3D (if ever) | **Three.js — standing standard** (user's rule) | No 3D feature exists; recorded so no other library is ever introduced for 3D |
| Testing | Vitest + Testing Library | ✅ |
| Hosting | Vercel (`vercel.json` SPA rewrite present) | Not yet deployed |
| Packages | npm, one lockfile (`bun.lock` deleted) | ✅ |

---

## 5. Backend — Firebase / Google Cloud architecture

### 5.1 Platform shape

Google Cloud via Firebase: **Firestore** (data), **Firebase Storage** (files & recordings), **Cloud Functions** (server logic, `functions/`), **Firebase Auth** (ready, not yet wired — demo user retained). Config comes exclusively from environment variables (`src/lib/firebase.ts`); emulators supported via `VITE_FIREBASE_EMULATOR_HOST` (Firestore 8085, Auth 9099, Storage 9199, Functions 5001, per `firebase.json`).

### 5.2 The data layer — one interface, two implementations

`src/lib/backend/index.ts` is the **only** data-layer entry point. Everything above it (`src/lib/db.ts` repositories, pages, contexts) talks to `db` — `from(table)` query builders, `auth`, `storage`, `channel(name)`/`removeChannel` — and never imports a vendor SDK directly.

| Implementation | File(s) | When |
|---|---|---|
| Firestore backend | `src/lib/backend/firestore.ts` (`FirestoreQueryBuilder`, storage surface, channel shim over Firestore listeners — the shim handles `postgres_changes`-style subscriptions in both modes) | `VITE_BACKEND_MODE=firebase` (or auto) **and** `VITE_FIREBASE_*` configured |
| Local demo fallback | `src/lib/backend/local.ts` + `localData.ts` (`LocalQueryBuilder`, IndexedDB-backed blob storage since 4d, in-memory fallback) | Otherwise. **Loudly flagged**: exported `backendMode`, console warning on boot, data stored only in the browser. It is a flagged fallback, *not* a silent mock |

Demo identity (`localAuth`): `DEMO_USER` id `usr_asad_01` (Asad Farooq) + `DEMO_SESSION`, defined in `localData.ts`. Seed data includes demo team members (e.g. `usr_sarah_02`). **In firebase mode, `auth` still resolves to `localAuth` by deliberate product decision** ("Demo identity stays for this phase"); `firebaseAuth` replaces it in the future auth phase.

### 5.3 Repository layer — `src/lib/db.ts` (25 repos)

All reads/writes go through these repos; pages never touch the backend surface directly for domain data.

`projects` · `tasks` · `kanbanColumns` · `subtasks` · `taskComments` · `taskAttachments` · `channels` · `messages` · `notifications` · `folders` · `files` · `activity` · `calendar` · `reminders` · `ai` · `recordings` · `sops` · `timeEntries` · `dailyLogs` · `invites` · `clients` (native CRM replacement, 4a) · `profiles` · `leaveTypes` · `leaveRequests` · `leaveBalances` · `payroll`

Supporting pure modules in `src/lib/`: `leave.ts` (working-day counts, balance math), `payroll.ts` (payrollCompute — mirrored with the Cloud Function), `time.ts` (durations, week ranges, CSV builders, attendance derivation), `recurrence.ts` (reminder/event recurrence), `storagePaths.ts` (§5.6), `storage.ts`, `recordings.ts` (shared `saveRecording()`), `ai.ts`, `firebase.ts`, `database.types.ts` (hand-maintained types incl. `TimeEntry`/`DailyLog`; ~20 KB), `colorExtraction.ts`, `utils.ts`.

### 5.4 Firestore data model — 44 collections

Top-level collections named after the legacy tables; docs are scoped by denormalised `organization_id` and/or `workspace_id` fields. Membership convention: an `organization_members` doc id is `"{userId}_{organizationId}"` and carries `{ user_id, organization_id, role }`, role ∈ `Owner | Admin | Member`. Workspace access derives from membership of the org that owns the workspace.

| Group | Collections |
|---|---|
| Identity & org | `profiles`, `organizations`, `organization_members`, `workspaces`, `workspace_members`, `workspace_settings`, `workspace_invites` |
| Work | `projects`, `project_members`, `clients`, `tasks`, `kanban_columns`, `subtasks`, `task_comments`, `task_attachments` |
| Comms | `channels`, `channel_members`, `messages`, `message_reactions`, `notifications` |
| Files & media | `folders`, `files`, `screen_recordings` |
| Planning | `calendar_events`, `calendar_event_participants`, `reminders`, `reminder_schedules`, `sop_documents` |
| Platform | `integrations`, `activity_logs` (append-only), `ai_conversations`, `ai_messages` |
| Time | `time_entries`, `daily_logs` |
| Leave | `leave_types`, `leave_balances` (admin adjustment records only — balances are **computed**, never stored), `leave_requests` |
| Payroll (Owner/Admin only) | `pay_profiles`, `salary_components`, `payroll_runs`, `payroll_items`, `payslips`, `advances` |

Composite indexes (`firestore.indexes.json`, 8): messages(channel_id, created_at) · tasks(project_id, position) · notifications(user_id, created_at desc) · leave_requests(workspace_id, status) · tasks(workspace_id, assignee_id, due_date) · time_entries(user_id, started_at desc) · activity_logs(workspace_id, created_at desc) · payroll_items(payroll_run_id, user_id).

### 5.5 Security rules

**`firestore.rules`** — deny-by-default with a final catch-all deny. Helpers: `isSignedIn`, `isOrgMember`, `orgRole`, `isOrgAdmin`, `isWorkspaceMember/Admin`, `existingInScope`/`incomingInScope`, `existingAdminScoped`/`incomingAdminScoped`.

- Profiles: own doc full read/write; others readable only when the two users share an org (`organization_ids` overlap); delete disabled (accounts are disabled, not deleted).
- Orgs/workspaces: member read; admin update; org delete Owner-only. `organization_members` create allows an admin adding members, or the org creator bootstrapping their own membership.
- Invites: readable by workspace members or the invited email; the accept path also works by **token possession** (update must keep the token unchanged and only move status to Accepted/Declined) — a capability scoped to that single invite, added in 4a because the demo identity has no email token claims.
- Workspace content (projects, tasks, channels, files, calendar, SOPs, clients, kanban_columns, …): one org-scope CRUD pattern. Messages: create/update only as own `user_id`; delete own or admin.
- `integrations`: members read, **admins write** (they can hold third-party credentials). `activity_logs`: create/read for members, **update/delete denied to everyone** (append-only audit trail).
- `notifications`, `ai_conversations`, `ai_messages`: recipient/owner only (any signed-in user may *create* a notification for someone else, e.g. a mention).
- `time_entries`, `daily_logs`: owner CRUD; admins may read.
- Leave: `leave_types` admin-write/member-read; `leave_balances` own-or-admin read, admin write; `leave_requests` — requester reads/creates own, named approver and admins read/decide, **workspace members may read APPROVED requests only** (Calendar out-of-office overlay; the UI hides `reason` from non-approvers because rules cannot redact fields), and the requester may update **only to cancel** (diff limited to `status`/`updated_at` — added in 4f).
- Payroll: `pay_profiles`, `salary_components`, `payroll_runs`, `payroll_items`, `advances` — **Owner/Admin-scoped only, nothing readable by ordinary members**. Sole exception: `payslips` may be read by their owner (`user_id` == caller).
- Billing: `subscriptions` Owner/Admin-scoped; `billing_invoices` admin-scoped and **immutable** (update denied to everyone). `billing_plans` (the global catalogue) is readable by any signed-in user; **writes were tightened in Phase 5** from any-signed-in-user to a **platform-operator custom claim** (`request.auth.token.platform_operator`, granted only via the Admin SDK) — until an operator is granted the claim, Firestore-mode catalogue writes (including first seeding) are console/Admin-SDK-only by design; see `docs/launch-checklist.md`.

**`storage.rules`** — private by default, two path families: `/users/{userId}/**` (only that user) and `/workspaces/{workspaceId}/**` (any signed-in user in this phase). **Recorded caveat in the file itself:** storage rules cannot cheaply verify org membership without cross-service Firestore lookups; until that is enabled, workspace-file authorisation is enforced by (1) the org-scoped `files` Firestore rules and (2) Cloud Functions issuing short-lived signed URLs only to org members. The file carries an explicit "harden before public launch" note.

### 5.6 Storage path scheme (Phase 4d — ONE scheme, `src/lib/storagePaths.ts`)

```
workspaces/{workspaceId}/files/{fileName}                      workspace files
workspaces/{workspaceId}/task-attachments/{taskId}/{fileName}  task attachments
workspaces/{workspaceId}/recordings/{recordingId}/{fileName}   screen recordings
workspaces/{workspaceId}/messages/{channelId}/{fileName}       message attachments
workspaces/{workspaceId}/{fileName}                            workspace assets (logo…)
users/{userId}/{fileName}                                      profile assets (avatar…)
```

Rows store the durable raw path in `storage_path`; display URLs are pseudo-URLs (`firebase-storage://files/<path>` or `flowsync-local://files/<path>`) resolved at render. `extractStoragePath()` recovers the raw path from any legacy stored form so deletes and fresh signed URLs work for pre-4d rows. Deletes are **storage-first** (`files.deleteWithStorage`, `recordings.deleteWithStorage`, `folders.deleteCascade`) — no orphaned objects.

### 5.7 Cloud Functions (`functions/` — Node 20, firebase-functions ^6.3.0, firebase-admin ^13.0.0, TypeScript → `lib/`)

| Export | Type | Purpose |
|---|---|---|
| `health` | onRequest | Health check |
| `aiChat` | onCall, secret `OPENAI_API_KEY` | Server-side OpenAI proxy — keys never live in browsers |
| `payrollCompute`, `computePayrollItem` | onCall + pure function | Server mirror of the client `payrollCompute` in `src/lib/payroll.ts` |
| `onNotificationCreated` | onDocumentCreated | Email trigger on new notifications (Resend) |
| `onInviteCreated` | onDocumentCreated | Invite email trigger (Resend) |
| `sendInviteEmail` | onRequest | Invite email endpoint |

Secrets referenced by name only: `OPENAI_API_KEY`, Resend API key (exact secret name **not documented** in the sources read). None are set — no Firebase project exists yet.

### 5.8 Environment variables (NAMES ONLY — no values exist yet)

From `.env.example` (copy to `.env.local`; never commit real keys):

- `VITE_BACKEND_MODE` — `local` (default) or `firebase`
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_EMULATOR_HOST` (optional)

There is **no `.env.local` with real values** — confirmed by the data layer itself, which boots in LOCAL DEMO mode and warns in the console.

---

## 6. Tooling & quality gates

### 6.1 Scripts (`package.json`)

| Script | Command |
|---|---|
| `dev` | `vite` (port 8080) |
| `build` | `vite build` |
| `build:dev` | `vite build --mode development` |
| `lint` | `eslint .` |
| `preview` | `vite preview` |
| `test` / `test:watch` | `vitest run` / `vitest` |
| `tokens` | `style-dictionary build --config style-dictionary.config.mjs` |
| `storybook` / `build-storybook` | `storybook dev -p 6006` / `storybook build` |

Package management: **npm only, one lockfile** (`package-lock.json`; `bun.lock` deleted in Phase 2).

### 6.2 The phase gates (run on the integrated tree at the end of every phase)

1. `npm run build` — passes
2. `npx tsc --noEmit` — **0 errors**
3. `npm run lint` — **0 errors**; warnings must not exceed the standing baseline (16 warnings since Phase 4d)
4. `npm run test` — all pass; new data-layer tests required for new repos
5. `npm run build-storybook` — passes

Lint config: flat ESLint 9 (`eslint.config.js`) — `@eslint/js` recommended + typescript-eslint recommended + react-hooks + react-refresh; `no-unused-vars`/`no-explicit-any` are off in the config (recorded as found).

### 6.3 Tests (Vitest ^3.2.4 + Testing Library + jsdom; `vitest.config.ts`, globals on, setup `src/test/setup.ts`)

**111 tests, 9 files, all passing** (verified 2026-12-06):

| File | Tests | Covers |
|---|---|---|
| `src/lib/backend/local.test.ts` | 4 | Local backend basics |
| `src/lib/backend/phase4a.test.ts` | (of 111) | Invites, clients, channels, messages, notifications, profiles |
| `src/lib/backend/phase4b.test.ts` | | Projects, tasks, kanban columns, attachments |
| `src/lib/backend/phase4c.test.ts` | 13 | Reminders repo + recurrence |
| `src/lib/backend/phase4d.test.ts` | 15 | Files, folders, recordings, storage |
| `src/lib/backend/phase4e.test.ts` | | Time entries, daily logs |
| `src/lib/backend/phase4f.test.ts` | | Leave types/requests/balances |
| `src/lib/backend/phase4g.test.ts` | | Payroll |
| `src/test/example.test.ts` | 1 | Harness example |

Growth by phase (from phase reports): 5 (Phase 2) → 14 (4a) → 21 (4b) → 34 (4c) → 49 (4d) → 71 (4e) → 93 (4f) → 111 (current tree, incl. 4g). Known limit (documented in 4d): jsdom has no IndexedDB, so local-storage tests exercise the in-memory fallback of the same code.

### 6.4 Repo hygiene

- `archive/` (796 KB): `root-scripts/` (the ~118–140 one-off root scripts), `sql/` (the ~25 legacy SQL files), `supabase-legacy/` (legacy migrations) — archived out of the tree in Phase 2, not deleted from history.
- Push mechanics: branches are pushed via the GitHub connector's snapshot procedure, which **cannot express deletions** — remote branches can still show files that are deleted locally. **The local tree is always the source of truth.** `main` has never been touched by the rebuild.

---

## 7. Reference repos & tools installed

32 repos were shallow-cloned into `~/workspace/muse-tools/` on 2026-12-06 (cloning only — nothing built or executed from them). Per `TEAM-PLAN.md` §3, here is what each is for. (TEAM-PLAN says "27 of 32 present at last check" — all 32 are present on disk now.)

### 7.1 Used in / directly influencing the Flow-sync build

| Repo (folder) | Role |
|---|---|
| `storybook` | The design-system home — the Phase 3 deliverable runs on it |
| `style-dictionary` | Token pipeline (DESIGN.md §3) |
| `radix-primitives`, `radix-themes` | The component engine + spec reference |
| `material-ui` (MUI) | **Reference only** — M3 component specs/behaviour; not a dependency |
| `mantine`, `ant-design` | **Reference only** — pattern library for dense admin/payroll tables; not dependencies |
| `ui` (shadcn/ui) | Upstream reference for the vendored component set |
| `query` (TanStack Query) | Live dependency reference |
| `router` (TanStack Router) | Documented future routing option (STACK.md); not adopted |
| `react`, `TypeScript`, `vite`, `prettier` | Core stack references/tooling |
| `motion` (motiondivision/motion) | Motion library reference — framer-motion is the adopted runtime |
| `ai` (Vercel AI SDK) | Candidate for AI streaming UX in the AI phase — to be evaluated then; the Cloud-Function proxy decision stands either way |
| `servers` (modelcontextprotocol/servers) | Agent tooling for the build itself |

### 7.2 Installed as standing standards / for the user's other work (not Flow-sync dependencies)

| Repo | Note |
|---|---|
| `three.js` | **Standing standard:** if a 3D feature is ever specified, it is Three.js — the user's own best-in-class rule |
| `GSAP`, `lottie-web`, `react-spring` | Motion references only — Flow-sync motion is framer-motion **only** |
| `lucide` | Icon library reference (lucide-react is the live dependency) |
| `tailwindcss` | Styling reference (live dependency) |
| `prisma` | Not used — the data platform decision went Firebase, not Postgres/Prisma |
| `ComfyUI`, `FFmpeg-Builds`, `lossless-cut`, `whisper`, `yt-dlp`, `remotion`, `ImageMagick`, `manim` | Serve the user's other (video/general) work; explicitly not used for Flow-sync |

---

## 8. All prompts & instructions

*This section reconstructs the actual instruction set the build ran on: (8.1) the user's own words/decisions, (8.2) the standing preferences recorded for him, (8.3) the phase-brief structure every build phase was dispatched with, (8.4) the design principles from DESIGN.md, (8.5) the product contract from REQUIREMENTS.md, (8.6) the team/process rules from TEAM-PLAN.md.*

### 8.1 The user's instructions (as given, 2026-12-06)

**Identification & scope.** The user asked for his "OneFlow" project; it was identified as the `Flow-sync` repo and he confirmed Flow-sync is the project he meant: a Slack-like team tool (channels/messages) with tasks/kanban, projects, calendar, reminders, time tracker, video/screen recording, AI assistant, SOPs, reports, billing and integrations. His orders:

- **Complete it fully** — frontend and backend both, **every flow A-to-Z, no broken links**.
- **White theme.**
- **ONE consistent design system** (Lucide icons OK; Style Dictionary for tokens).
- **Two added features:** leave approvals and payroll management (payroll scope to be researched by the assistant — it was: REQUIREMENTS.md §12).
- **Process he set:** first read requirements and gather needed tools/references, map all flows including broken ones, then build flow by flow.
- **Blanket permission** ("Tum sari ijazat ha kro please" — *you have all permissions, please do it*), including permission to run the local copy for build/test.
- Later: **full discretion reaffirmed** ("jo krna ha khud say kro" — *do whatever needs doing yourself*): make remaining decisions without asking.

**Design direction (his fixed points).**

- Modern design built on a proper design system — **no generic "AI slop"** or low-quality design output (standing rule, stated 2026-12-06).
- **Use Storybook.**
- **Material design system is the best** (his judgment).
- **Animations Apple-style** — natural and human-feeling.
- Design-system choice itself: his full discretion to the assistant ("use one design system or several, whichever is best — in your best [judgment]").

**Stack direction.**

- Full discretion on tech stack: use the best stack, change the stack if needed; different stacks for different sections are fine if best. His principle: **pick per requirement the best tool — e.g. for 3D it must be Three.js and nothing else.**
- Reusing and modifying suitable code/repos from GitHub is explicitly allowed.

**Backend decisions (his, mid-build).**

- **The backend is NOT Supabase — it will be Google Cloud**, and all Supabase code is to be removed. (This overrode STACK.md's Supabase recommendation.)
- **Continue with the demo user for now** — auth stays demo while the backend is built.
- **GoHighLevel is not wanted at all** — remove it entirely. Later clarified: he **no longer has any GoHighLevel account at all**; whatever CRM-like capability is needed in its place is the assistant's call (→ native clients module).
- **Firebase deferred** (2026-12-06, restated when a Firebase setup was started and then stopped at his word): *"Firebase leave it, abi demo data use krain gy"* — Flow-sync continues on demo data; the code is Firebase-ready and only needs project keys when he decides to go live.
- **Documentation in the repo** (2026-12-06): Markdown documentation is to be created/kept up inside the Flow-sync Git repo alongside the build — a `docs/` folder with per-module/phase MD files plus this complete guide.

**Communication preferences (standing).**

- Reply to the user in **Roman Urdu only** (explicit, 2026-12-05).
- **Keep updating him as work progresses**, rather than only reporting at the end.

### 8.2 The phase-brief structure (how every build phase was dispatched)

Every phase (2, 4a–4g) was delegated to a coordinator agent (which could fan out to designer/frontend/backend sub-agents per TEAM-PLAN) with a brief containing, verbatim in structure:

1. **Read first:** the plan files relevant to the phase (TEAM-PLAN phase order, AUDIT items in scope, REQUIREMENTS section, DESIGN, STACK) and the current code state.
2. **Working state:** repo path, the exact base branch + local commit that is the source of truth, `main` untouched, new branch naming (`rebuild/flows-<phase>`), push at the end via the GitHub connector snapshot procedure with the standing deletion caveat.
3. **Standing platform rules:** backend is Google Cloud/Firebase; Supabase fully removed, never reintroduce; demo user stays (user's decision); all reads/writes through `src/lib/backend/` + `db` repos only; extend rules org-scoped, deny-by-default; GoHighLevel stays fully out.
4. **Standing design rules:** M3 via Style Dictionary tokens, white theme default, Lucide only, framer-motion Apple-style motion (springs, 120–300ms, reduced-motion respected), a Storybook story for every new/changed component, sweep raw palette classes in touched components back to semantic tokens.
5. **Phase scope:** the numbered flow list for that phase, with the specific audit items (B-numbers) to close.
6. **Quality gates:** build / tsc 0 errors / lint 0 errors with the current warning baseline / tests all pass with new tests for new repos / Storybook builds.
7. **Reporting rule:** the final report MUST include branch + local commit + remote head, gate results, what works end-to-end per flow group, AUDIT items closed, rules changes, stories added, and an honest incomplete/caveats list. *"Never end without this written report."*

### 8.3 Design principles (DESIGN.md, condensed faithfully)

- One design system; tokens are the single source of truth; no hardcoded colour/spacing/radius/shadow in components.
- Spacing: 4-pt scale only. Type: M3 scale only. Colour: semantic roles only, never raw palette classes in feature code. Elevation: M3 levels 0–5; restraint on white.
- One button system (3 sizes × 4 variants + destructive); one radius story (M3 medium for buttons/cards, full for chips/avatars).
- White theme: hairlines and spacing create structure, not shadows and gradients; brand colour sparingly.
- Motion: one library (framer-motion); springs over tweens; motion explains, never decorates; reduced-motion respected; skeletons over spinners.
- Storybook is the contract between design and code; a component without a story doesn't ship; every screen reviewed in Storybook in the light theme before merge.
- `window.prompt/confirm` interactions are replaced with proper dialogs from the one component system.

### 8.4 Product contract highlights (REQUIREMENTS.md)

- One product name everywhere; one workspace product for small teams; **real backend — nothing user-facing may run on mock/localStorage data in the finished product** (the current demo mode is the user's explicit interim decision, not the target).
- **Data honesty (§14): no hardcoded KPIs, no random data, no toast-only actions anywhere in the finished product. Every button either works or doesn't ship.**
- Every list has loading, empty and error states; optimistic updates roll back visibly on failure.
- Security: real org/workspace-scoped rules on every table; no secrets in source; the committed CRM token rotated; the mock client and demo auth **deleted, not just bypassed**, in the finished product.
- Leave (§11) and Payroll (§12) specs as summarised in §10 below.

### 8.5 Team & process rules (TEAM-PLAN.md)

- Four roles: **UI/UX Designer** (design system, Storybook-first, reviews every frontend phase), **Frontend Developer** (pages/components/routing/data wiring; definition of done = flow works on the real backend + story + loading/empty/error states), **Backend Developer** (schema, rules, auth, realtime, storage, functions; every table ships with rules), **QA/Reviewer** (walks FLOWS.md line by line, maintains the 47-item broken-flow burn-down, security checklist; a phase isn't done until its flows check off).
- Coordination rule (from the user's process): **requirements → tools/references → flow map → build flow by flow.** No feature phase starts before the foundation phases it depends on.
- QA's standing warning: **do not let any phase re-introduce mock data** — fake-success UI is the single most damaging pattern in this codebase.

---

## 9. Decision log — every pivot and why

| # | Decision | Why / source |
|---|---|---|
| 1 | **Material Design 3 as the design language**, implemented via existing shadcn/ui + Radix + Tailwind re-specified to M3 | User: Material is best + full discretion. MUI wholesale rejected on engineering merit (DESIGN.md §2 table) |
| 2 | **Style Dictionary tokens as the single source of truth** | User named Style Dictionary; DESIGN.md §3. Runtime theme injection removed as a competing second system |
| 3 | **White (light) theme default** (was dark) | User's stated preference |
| 4 | **Lucide icons only; framer-motion only motion library** | One icon set / one motion system = no inconsistency ("AI slop" rule). GSAP/react-spring/Lottie are references only |
| 5 | **Storybook mandatory** — design-system home and merge gate | User-mandated |
| 6 | **Apple-style motion character** — springs, restraint, reduced-motion | User-mandated; DESIGN.md §5 |
| 7 | **Three.js standing standard for any future 3D** | User's own best-in-class rule (STACK.md §2) |
| 8 | **Keep the skeleton, replace the fake layer** — React/Vite/TS/Tailwind/shadcn/TanStack Query and the `db.ts` repo layer survive; the mock is deleted | STACK.md net assessment: "the stack was never the problem — the honesty of its wiring was" |
| 9 | ⚠️ **PIVOT: backend Supabase → Google Cloud / Firebase** | **User decision mid-build**, overriding STACK.md's Supabase recommendation. All Supabase code removed (client, migrations archived to `archive/supabase-legacy/`); Firestore model, rules, storage and Cloud Functions built in Phase 2 |
| 10 | **Demo user retained while the backend is built; Firebase go-live deferred** | User decisions. Data layer therefore ships two implementations behind one interface, local mode loudly flagged |
| 11 | ⚠️ **GoHighLevel removed entirely**; leaked bearer token in `src/lib/crm.ts` flagged as compromised | User: integration not wanted; later: he has no GHL account at all. **The token still exists in git history on `main` — rotation is moot only because the account no longer exists; the file is deleted from the working tree and verified absent** |
| 12 | **Native clients module replaces the CRM** | Assistant's call under the user's delegation; built in 4a as `db.clients` + `/clients` rules block |
| 13 | **dnd-kit replaces hand-rolled HTML5 drag-and-drop** | Best-in-class, accessible; the hand-rolled board was where the kanban bugs lived (STACK.md) |
| 14 | **npm only** (`bun.lock` deleted); ~118–140 root scripts and ~25 SQL files archived, not deleted | One lockfile = no drift; history preserved in `archive/` |
| 15 | **Invite acceptance by token possession** added to Firestore rules (4a) | Demo identity has no email token claims; the token is a random secret, so the path stays capability-scoped to one invite |
| 16 | **Leave balances computed, never stored** (4f) | `leave_balances` holds only admin adjustment records (the audit trail); balances = entitlement + carry-over + adjustments − approved usage |
| 17 | **No invented statutory payroll tables** (4g) | REQUIREMENTS §12: payroll is a management/recording tool, not a statutory tax engine. Tax/EOBI/PF exist only as admin-configured components (fixed or % of basic) |
| 18 | **Payroll compute mirrored** — one pure function in `src/lib/payroll.ts` and the `payrollCompute` Cloud Function | Client/server consistency; the function is the reference implementation |
| 19 | **Storage: ONE path scheme + storage-first deletes** (4d) | Closes the orphaned-objects defect class (AUDIT B26) across Tasks/Files/Recordings/Messages |
| 20 | **Recording share made real** (4d) — posts a real channel message or copies a real signed link; no fake share targets | Data-honesty rule (REQUIREMENTS §14) |
| 21 | **Hosting: Vercel** (`vercel.json` SPA rewrite in repo) | STACK.md: env-var management + preview deploys; not yet deployed |
| 22 | **Documentation lives in the repo** (`docs/` folder, kept up alongside the build) | User instruction, 2026-12-06 |

**Drift / not-yet-applied plan items (found while compiling this guide — stated plainly):**

- **React 19 — APPLIED in Phase 5** (was: "React is still 18.3.1"). react/react-dom ^19.3.1 + @types/react(-dom) ^19; the only peer-range bumps needed were next-themes ^0.4.6 and vaul ^1.1.2 (Drawer is unused at runtime), plus one one-word type fix (`ReactElement<any>` in ScreenRecorder's cloneElement). All gates green on React 19 (build · tsc 0 · lint 0 errors/14 warnings · tests 172/172 · Storybook builds).
- **BrowserRouter — APPLIED in Phase 5** (was: "HashRouter is still in use"). `App.tsx` uses BrowserRouter; the invite-link builder and the local-auth OAuth default were de-hashed (`/join/:token`, `/dashboard`). The switch also fixes two latent HashRouter defects: SOP share links (`{origin}/sops/{id}`) and the landing page's in-page anchors (`#features` etc. were being parsed as routes). Deep links verified against the production build via `vite preview` (`/`, `/sops/:id`, `/join/:token`, `/dashboard`, `/billing` all serve the SPA; `vercel.json` already carries the SPA rewrite).
- **`components.json` still says `baseColor: "slate"`** — DESIGN.md §8 planned moving it to the M3-derived neutral; the M3 look is instead achieved via token→CSS-variable mapping in `src/index.css`. Reviewed again in Phase 5 and left deliberately: regenerating the vendored `ui/` set to change a metadata label carries risk with no visual or functional benefit.
- **FLOWS.md §20 (Payroll) `[Missing]` tags — FIXED in Phase 5.** All six rows now carry their true Phase 4g status (four [Works]; Payslips and Advance ledger [Partial] with the reasons noted in §20 itself). Doc drift closed.
- **TEAM-PLAN phase lettering differs from the built lettering:** the plan's 4g = Leave and 4h = Payroll; the build merged plan-Phase 3 (design system) into Phase 2 (foundation) and combined workspace+messaging into 4a, so the built sequence runs one letter earlier (built 4f = Leave, built 4g = Payroll). Same scope, different labels.
- **AUDIT.md's counts** ("~140 root scripts", "~25 SQL files") vs Phase 2's report (118 scripts, 25 SQL) — the audit's figures were approximate.

---

## 10. Phase-by-phase build history & current status

### Phase 1 — Audit & planning (2026-12-06) ✅

Read-only audit of the original repo. Findings: UI ~70% built; **0% working against a real backend** (the "Supabase client" was a localStorage mock with demo auth and stubbed realtime); **47 broken/fake flows catalogued** (AUDIT.md §4, items B1–B47); security flags: hard-coded GoHighLevel bearer token in `src/lib/crm.ts` (treat as compromised), and `fix_master_complete.sql` which — if applied — replaces org-scoped RLS with allow-all for any signed-in user. Outputs: `AUDIT.md`, `REQUIREMENTS.md` (incl. new §11 Leave, §12 Payroll), `FLOWS.md` (21 sections), `DESIGN.md`, `STACK.md`, `TEAM-PLAN.md`.

### Phase 2 — Foundation (2026-12-06) ✅ — branch `rebuild/foundation`, local commit `66c9176`

- Supabase **fully removed** (per Decision #9); 118 root scripts → `archive/root-scripts/`, 25 SQL files → `archive/sql/`, legacy migrations → `archive/supabase-legacy/`; npm only.
- Firebase backend built as files (nothing live): `src/lib/firebase.ts`; data layer `src/lib/backend/` with Firestore implementation + clearly-flagged local fallback; Firestore model of 44 collections incl. leave and payroll; org-scoped `firestore.rules`; `storage.rules`; Cloud Functions (aiChat, payrollCompute, email triggers, health) compiling clean.
- Design foundation: Style Dictionary M3 tokens, white theme default, Storybook with core component stories.
- GoHighLevel deleted entirely, verified absent from the working tree.
- Gates: build ✅ · tsc 0 · tests 5/5 · lint 0 errors.

### Phase 4a — Workspace/Onboarding, Messaging, Notifications, Clients (2026-12-06) ✅ — branch `rebuild/flows-4a`, local commit `d421cf5`

Onboarding's 9 steps tracked with per-step retry (industry persists; invites create real `workspace_invites` rows via new `db.invites`); new `/join/:token` page (accept creates real membership rows); messaging send → optimistic merge + real subscriptions in both modes; **unread counts computed from data** (B12–B20 closed); channel archive fixed; DM video recording and voice-note playback made real; notifications generated repo-side from real events (@mentions, channel invites, invite-accepted) with a real badge (B33, B41, B4 closed); **native clients module** built (the GHL replacement). Invite *email* honestly stubbed (Resend unconfigured — copy-link is the working path). Tests 14/14. Caveats recorded: presence dot can show muted in some paths; Channels.tsx still contained legacy embedded SQL-fix strings (cleaned in 4c).

### Phase 4b — Tasks, Kanban, Projects (2026-12-06) ✅ — branch `rebuild/flows-4b`, local commit `92882a2`

Tasks full CRUD via repos (real filters/search/sort; TaskDetailSheet with subtasks/comments/activity); Kanban rebuilt on **dnd-kit** — drag persists via `db.tasks.move`, optimistic with rollback; column CRUD real and persisted; calendar view is a real month grid; timeline placeholder replaced with real groupings; Projects show real computed progress + member counts; due date/priority persist; project detail dialog with real Overview/Tasks/Members tabs. AUDIT B21–B26 closed (B26's attachment-path part completed in 4d). Tests 21/21; lint baseline 22 warnings.

### Phase 4c — Calendar + Reminders (2026-12-06) ✅ — branch `rebuild/flows-4c`, local commit `e6fdcd8`

Calendar: real event durations (the hardcoded 30-minute assumption removed), `reminder_offset` persisted, one action path for card/agenda/details, recurrence expansion via a pure `occurrenceStarts()` helper, reminder items routed through `db.reminders` (never the wrong table), "Connect Calendar" made honest (disabled + banner until the Integrations phase). Reminders: new `db.reminders` repo; **complete() executes recurrence** (next occurrence spawned, schedules shifted, month-end/leap clamping in `src/lib/recurrence.ts`); truthful tabs — Upcoming / **Overdue** / **Snoozed** / Completed / All via a shared `reminderBucket()` helper; colour picker stores semantic token keys; GlobalReminders repointed to the repo with permission request and loop-proof firing (B31, B32, B34, B35 closed). The ~280-line embedded SQL-fix debris was removed from Channels.tsx. Tests 34/34; lint 20 warnings.

### Phase 4d — Files + Video/Screen Recording (2026-12-06) ✅ — branch `rebuild/flows-4d`, local commit `3827dc3`

ONE storage path scheme (`src/lib/storagePaths.ts`, §5.6); the local backend's storage became a real **IndexedDB-backed blob store**; storage-first cascade deletes (no orphaned objects — B26 remainder, B27, B28 closed). Files: multi-upload + drag-and-drop, real previews/downloads/signed-link copy. Recording: Screen (getDisplayMedia) and Camera (getUserMedia) modes over MediaRecorder; **real durations persisted**; one shared `saveRecording()`; in-page playback; **share posts a real channel message or copies a real signed link** (B29 closed); the widget's X now discards instead of saving; Layout's disconnected localStorage file system removed (B30 closed). Tests 49/49; lint 16 warnings (the standing baseline since).

### Phase 4e — Time Tracker + Reports (2026-12-06) ✅ — branch `rebuild/flows-4e`, local commit `6d6c6f9`

Real persisted timer (`db.timeEntries`: start/pause/resume/stop from timestamps; at most one running timer; **survives reload**; verified to the second — 09:00 start, 10:00 pause, 10:30 resume, 12:00 stop = exactly 9000s); manual entries CRUD linked to tasks/projects; SOD/EOD moved to a dedicated `daily_logs` table (one row per user per day); `/time-tracker` restored as a real route. Reports: every number computed from real data (the `Math.random()` attendance and hardcoded KPIs deleted — B43, B36 closed); range filters that filter; CSV export of real data; attendance derived from daily logs + entries (Full ≥ 6h tracked — `FULL_DAY_SECONDS` — / Short / Absent, with an on-screen legend). Tests 71/71.

### Phase 4f — Leave Approvals (2026-12-06) ✅ — branch `rebuild/flows-4f`, local commit `3816375`

Net-new module per REQUIREMENTS §11 / FLOWS §19 (no AUDIT B-items existed — leave had never existed to be broken). Default policy seeded as real rows: **Annual 20 paid · Sick 10 paid (attachment-required) · Casual 10 paid · Unpaid (no cap) · Work From Home (no cap, paid)**, carry-over 0. Apply flow validates overlaps and paid balances in the repo (admin override on the exact error); approver auto-resolved (explicit → `manager_id` → Owner/Super Admin → Admin → self, so a single-person workspace never dead-ends); decisions notify the requester via the 4a notification mechanism; **balances computed, never stored** (§9 #16); cancel restores balance automatically. Approved leave overlays the Calendar (read-only, reason hidden from non-approvers) and Reports attendance ("On Leave", not Absent). Dashboard approvals widget for approver roles. Tests 93/93. Recorded caveats: year-boundary requests attribute all days to the start year; no manager-chain data exists yet (`manager_id` is read if present, nothing writes it); the team-directory "on leave" status hint was not built.

### Phase 4g — Payroll (2026-12-06) ✅ (built locally) — branch `rebuild/flows-4g`, local commit `9952295`

Net-new module per REQUIREMENTS §12 / FLOWS §20. Pay profiles + salary structures with **admin-configured** earning/deduction components (fixed amount or % of basic; **no statutory tables** — Decision #17); pure `payrollCompute` in `src/lib/payroll.ts` mirrored from the Cloud Function; draft runs assembled from real inputs (approved unpaid-leave days from 4f leave data; optional overtime from tracked time beyond 8h × working days); lifecycle **draft → finalised (locked; snapshot payslips issued) → paid**, with a status-history audit trail + activity log; employees see only their own payslips, with a printable view; run CSV export; advances ledger with recovery tracking. Tests: current tree total **111/111** (see §6.3).

### Phase 4h — SOPs (2026-12-06) ✅ — branch `rebuild/flows-4h`, local commit `a875d42`

Net-new rebuild per REQUIREMENTS §13 / FLOWS §14 (docs/sops.md). Library on the real `db.sops` repo (search/category/sort from real data, real per-category counts); dedicated reading view at `/sops/:sopId` with structured content rendering (headings/steps/lists via the pure `parseSopContent()`); version + version-note tracking on every repo update; share copies a real document deep link (B42 closed); writes admin-scoped in `firestore.rules`; sidebar nav item added. Tests 122/122 (111 + 11 new in `phase4h.test.ts`).

### Phase 4i — AI Assistant (2026-12-06) ✅ — branch `rebuild/flows-4i`, local commit `ccd4523`

One engine behind the `/ai` page and the global ⌘K overlay; conversations persisted via `db.ai` (no localStorage); fake provider settings deleted (B37 closed); ⌘K actually binds, suggestion chips send directly, history is shared between both surfaces (B38 closed). Local/demo mode answers are computed from real workspace data via a pure responder (tasks/leave/time/meetings/projects/reminders), honestly labelled, and payroll is never read; Firebase mode routes to the `aiChat` Cloud Function with workspace grounding and confirmation-first actions. Dashboard AI widget asks the data-grounded daily summary. Tests 138/138 (122 + 16 new in `phase4i.test.ts`).

### Phase 4j — Integrations (2026-12-06) ✅ — branch `rebuild/flows-4j`, local commit `289c014`

Honest status model on new `db.integrations` / `db.apiKeys` repos (configured vs verified — a connection is only shown as verified when a real check has passed). 7-provider catalogue: Slack / Google Calendar / Drive OAuth honestly blocked in demo mode, GitHub + Resend with real connection checks, Zoom configuration-only, Stripe arriving with Billing; the fake 25-item catalogue, demo connect dialog and fake Sync were deleted (B40 closed). Outgoing webhooks + REST API keys with hash-only secrets shown once; Resend email state read from the same records; Calendar's external-sync placeholder replaced with a state-driven banner; Settings' dead fake custom-app code removed. Tests 157/157 (138 + 19 new in `phase4j.test.ts`).

### Phase 4k — Billing + Landing (2026-12-06) ✅ — branch `rebuild/flows-4k`, local commit `f8445c0`

Canonical plan catalogue as real records in `db.billing` — **one price list shared by `/billing` and the landing page** (B39 closed; see §11.4); subscription state + plan changes persisted with sequenced invoices honestly labelled `demo_not_charged` (no payment is ever faked in demo mode); usage vs plan limits computed from real members/projects/files; Stripe state read from the Phase 4j integrations record. Landing page rewritten in the white M3 system and routed at `/`, honest feature copy only (fabricated stats/testimonials/external images removed, B2 closed); OneHive → Flow-sync in `index.html`. Tests 172/172 (157 + 15 new in `phase4k.test.ts`).

### Phase 5 — Hardening & launch prep (2026-12-06) ✅ — branch `rebuild/phase-5`

No new features. (1) **Drift closed:** FLOWS.md §20 payroll tags truthed-up; this guide refreshed; Dashboard widgets + KanbanCard priority chips swept of raw palette classes (24 + 12 occurrences → 0); Calendar page brought onto the shared framer-motion spring (AnimatePresence view transitions, reduced-motion respected); `billing_plans` writes tightened to a platform-operator custom claim; **React 19 applied** and **HashRouter → BrowserRouter applied** (both STACK.md items, all gates green; deep links smoke-tested on the production build). (2) **Late honesty fixes:** the DM presence dot now reads the real `profiles.status` field (root cause: WorkspaceContext mapped membership status instead; the Dashboard "Online Team" KPI had the same bug and was fixed the same way); Settings → Change Password no longer fakes success (disabled with a truthful demo-mode note until real auth); the fabricated "Logout Other Devices" session action was removed; Tasks and Billing were added to the sidebar (the last of B3). (3) **Security pass:** firestore.rules + storage.rules re-read end-to-end (org-scoped, deny-by-default; payroll admin-only); tree-wide secrets scan clean (no real secrets — only clearly-labelled demo seed tokens and story fixtures); Supabase = zero code/dependency references; GoHighLevel = zero functional references (only its removal note, a guard test, and docs). (4) **Definitive AUDIT sweep:** of the 47 catalogued items, **43 closed, 4 open** — B5 (message `?msg=` deep-link parameter still unconsumed) and B6/B7/B10 (real auth, route guards, real MFA — all one item of work: the auth go-live, deferred by the user's demo-mode decision and scoped in `docs/launch-checklist.md`). Gates: build ✅ · tsc 0 · lint 0 errors / 14 warnings · tests **172/172** · Storybook ✅.

### Module status snapshot

| Area | Status |
|---|---|
| Workspace / onboarding / invites / clients | ✅ rebuilt (4a) |
| Messaging / notifications | ✅ rebuilt (4a) |
| Tasks / Kanban / Projects | ✅ rebuilt (4b) |
| Calendar / Reminders | ✅ rebuilt (4c) |
| Files / Recordings | ✅ rebuilt (4d) |
| Time Tracker / Reports | ✅ rebuilt (4e) |
| Leave Approvals | ✅ built new (4f) |
| Payroll | ✅ built new (4g) |
| SOPs | ✅ rebuilt (4h) |
| AI Assistant | ✅ rebuilt (4i) |
| Integrations | ✅ rebuilt (4j) |
| Billing + Landing page | ✅ rebuilt (4k) |
| Auth go-live (Firebase Auth replacing demo user; route guards) | ⏳ awaits Firebase project |
| Phase 5 — hardening & launch prep | ✅ complete (launch itself awaits the §11.3/§11.4 items) |

---

## 11. What remains + the Firebase-keys blocker

### 11.1 Remaining build phases (TEAM-PLAN order)

**The build phases are complete.** SOPs (4h), AI Assistant (4i), Integrations (4j) and Billing + Landing (4k) have all been built — see §10. What remains is not another build phase:

5. **Phase 5 — Hardening & launch prep** ✅ (complete) — FLOWS/AUDIT truth-up, rules/storage security review, secrets scan, drift fixes (React 19, BrowserRouter, token sweeps, Calendar motion, presence root-cause fix), and the launch checklist (`docs/launch-checklist.md`). What remains is launch execution, not build work: the storage.rules cross-service membership hardening (§5.5) is a pre-public-launch engineering item in the checklist, and production deploy on Vercel happens as part of the §11.3 go-live.

### 11.2 Known smaller follow-ups recorded in phase reports

- ~~Presence dot maps membership status, not profile presence~~ — **fixed in Phase 5** (root cause in WorkspaceContext; the dot and the Dashboard Online-Team KPI now read `profiles.status`. Remaining truth: there is no heartbeat/last-seen in the data layer, so presence is only as fresh as the last shift-status write).
- Reactions trigger one refetch (4a note). No Kanban column drag-reorder (4b — an enhancement, never an AUDIT defect).
- ~~Calendar page motion uses CSS transitions~~ and ~~raw palette classes on KanbanCard chips / Dashboard widgets~~ — **both fixed in Phase 5**. Raw palette classes remain in a few other places outside the Phase 5 sweep scope (e.g. parts of Settings/Layout) — cosmetic only, tracked as ordinary polish.
- Recurring calendar events: editing/deleting acts on the whole series (labelled in the UI); per-occurrence exceptions are not modelled.
- Firestore mode has never been verified live (see 11.3). In firebase mode, non-admin members' Team Reports/Attendance reads of `time_entries` return only their own entries under the current owner-or-admin read rule — a manager-read policy decision is pending (deliberately not loosened unilaterally in 4e).
- The demo workspace's top role is 'Super Admin' while Firestore rules recognise `Owner | Admin | Member` on `organization_members` — the leave approver chain was extended to include 'Super Admin' in 4f; a full role-vocabulary alignment belongs to the auth go-live.

### 11.3 THE blocker — Firebase project + keys (user action only)

Everything live is gated on one thing: **a Firebase project in the user's Google account and its web config values** for the six `VITE_FIREBASE_*` variables (§5.8), plus — when those features activate — the `OPENAI_API_KEY` and Resend secrets for Cloud Functions. The user has explicitly deferred this ("Firebase leave it, abi demo data use krain gy"), so the app runs in clearly-flagged local demo mode until he decides to go live. When he does:

1. Create the Firebase project; register a Web app; copy the config into `.env.local`; set `VITE_BACKEND_MODE=firebase`.
2. Deploy `firestore.rules`, `storage.rules`, `firestore.indexes.json` and `functions/`.
3. Run the auth phase: replace `localAuth` with `firebaseAuth` (`src/lib/firebase.ts` already exports it), add route guards, retire the demo identity.
4. Verify every flow against Firestore (the data-layer interface is identical; the local-mode test suite is the checklist).

### 11.4 Other open items for the user (from TEAM-PLAN.md §4, updated)

- **Final product name** — Flow-sync vs OneFlow vs OneHive: still unconfirmed.
- **GoHighLevel token** — the integration is deleted and the user has no GHL account anymore; the token remains in `main`'s git history (rotation moot without an account; recorded for completeness).
- **Billing decisions** — the price contradiction is **resolved** (Phase 4k): one canonical price list now exists in `src/lib/billing.ts` (`DEFAULT_PLANS`), read by both the Billing page and the landing page, and the Billing figures won over the landing page's (corrected to Starter $12/$10, Growth $25/$20, Enterprise $40/$30 — monthly/annual per user/month; see docs/billing.md). What remains open is only whether paid plans launch with v1, and — if yes — a Stripe account (billing stays `demo_not_charged` until real Stripe charges are wired; see `docs/launch-checklist.md`).
- **Email** — a Resend account (or SMTP mailbox) + from-address/domain for invites and notifications.
- **AI** — OpenAI API key + rough monthly budget when the AI phase starts.
- **Payroll specifics** — default currency PKR (spec default), whether EOBI / Pakistan income-tax slabs should ship as editable templates, who besides Owner/Admin may see salaries ("HR"), payslip branding = workspace logo/brand colour.
- **Hosting** — Vercel account + any custom domain, at launch time.

---

*End of guide. Sources: `~/workspace/flowsync-plan/{AUDIT,REQUIREMENTS,FLOWS,DESIGN,STACK,TEAM-PLAN}.md`; repo `~/workspace/flowsync-work` at `rebuild/phase-5` (`package.json`, `tokens/`, `style-dictionary.config.mjs`, `tailwind.config.ts`, `src/components/**`, `src/lib/**`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `functions/`, `.env.example`, `firebase.json`, `vercel.json`); phase reports for Phases 2, 4a–4k and Phase 5; `~/workspace/muse-tools/` directory listing.*

# Landing Page

Phase 4k module. The public marketing page at `/`
(`src/pages/Index.tsx`, full rewrite) — previously the unrouted old
"OneFlow" page, which `/` redirected past into the app. Flows:
FLOWS §21. This phase closes AUDIT **B2** (landing unrouted, every
CTA dead). The pricing section and the honesty rules below are shared
with Billing — see `docs/billing.md` for the plan catalogue itself.

## Where things live

| Piece | Location |
|---|---|
| Page | `src/pages/Index.tsx` (route `/`) |
| Routing | `src/App.tsx` — `<Route path="/" element={<Index />} />` |
| Pricing data | `db.billing.plans.list()` — the same records as the in-app Billing page |
| Page title / meta | `index.html` (renamed OneHive → Flow-sync) |
| Post-onboarding entry | `src/pages/Onboarding.tsx` — post-setup navigation goes to `/dashboard`, not `/` |

## Routing

- **`/` is the landing page.** It is a public route, outside the
  authenticated app shell.
- App entry points from the landing are real routes only: **Log in**
  → `/login`, **Get started** / sign-up CTAs → `/auth`. In-page
  anchors (features, pricing, …) scroll within the page. There are
  no dead CTAs — every button either navigates to a real route or to
  an in-page anchor.
- Signed-in app users live under the app routes (`/dashboard` and
  the module routes); completing onboarding lands on `/dashboard`.

## Content rules

These are rules, not aspirations — a change that breaks one is a bug:

- **Only real features.** Feature copy covers only modules that
  exist in the app: messaging (channels & DMs), projects & tasks,
  kanban boards, calendar & reminders, files, screen & video
  recording, time tracking & reports, leave approvals, payroll, SOPs
  & knowledge base, the AI assistant (described as answering from
  workspace data — its real demo/live behaviour, per
  `docs/ai-assistant.md`), clients, and integrations / webhooks /
  API keys. Nothing is listed that the app cannot do today.
- **No fabricated proof.** No invented statistics, customer counts,
  testimonials, logos or compliance claims (no "SOC 2", no "trusted
  by N teams"). The old page's invented numbers are gone and must
  not come back.
- **Pricing is never hardcoded.** The pricing section loads the same
  `db.billing.plans.list()` records the in-app Billing page uses —
  one price list by construction (the canonical catalogue in
  `src/lib/billing.ts`; the old landing-vs-billing price
  contradiction, B39, cannot recur unless someone hardcodes a price
  here, which this rule forbids). Plan names, prices, limits and
  feature lists on the landing all come from those records.
- **No external images.** The hero visual is a stylised app preview
  built from divs, not a screenshot or a hotlinked image. There are
  no stock photos or third-party image URLs anywhere on the page.

## Design-system notes

- White theme, Material Design 3 — the same Style Dictionary token
  system, Tailwind/shadcn setup and Lucide icon set as the app (see
  the design doc in the planning folder). No raw palette classes, no
  separate landing-only styling system.
- `index.html` carries the product name honestly: title "Flow-sync —
  One Workspace. Every Workflow.", matching `og:`/`twitter:` title
  and description meta. The old OneHive branding is gone.

## Known limits

- **`og:image` / `twitter:image` are unset.** The old hotlinked
  image URLs were removed because no honest asset exists yet; the
  meta tags stay absent until a real Flow-sync share image is
  produced, rather than pointing at someone else's image or a
  placeholder.
- The landing reads plan records through the demo data layer like
  the rest of the app; when the Firebase backend lands, the same
  `db.billing.plans.list()` call serves live catalogue data with no
  page change.
- There is no separate marketing analytics, blog or docs site —
  the landing is this one page plus the app routes it links to.

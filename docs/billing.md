# Billing

Phase 4k module. The `/billing` page rebuilt on a real repository
(`db.billing` in `src/lib/db.ts`, pure logic in `src/lib/billing.ts`)
with a demo payment honesty model that replaces the old static page:
**in demo mode no charge ever occurs — a plan change only records the
subscription change and generates an invoice marked
`demo_not_charged`.** Spec: `REQUIREMENTS.md` billing section
(planning docs); flows: FLOWS §17. This phase closes AUDIT **B39**
(the Billing page was fully hardcoded, its "current plan" was fiction,
its invoice history was frozen 2023 fakes with dead Download buttons,
and its prices contradicted the landing page).

## Where things live

| Piece | Location |
|---|---|
| Pure logic (plan catalogue, pricing/period math, usage helpers, types) | `src/lib/billing.ts` |
| Repository (`db.billing`) | `src/lib/db.ts` (Billing section) |
| Page | `src/pages/Billing.tsx` (route `/billing`) |
| Components | `src/components/billing/` — `PlanCard`, `UsageMeter`, `BillingStatusChip`, `ChangePlanDialog`, `InvoiceView`, `PlanEditDialog` (each with Storybook stories; shared helpers in `billingUtils.ts`, fixtures in `samplePlans.ts`) |
| Tests | `src/lib/backend/phase4k.test.ts` |
| Security rules | `firestore.rules` — Billing section (`billing_plans` / `subscriptions` / `billing_invoices`) |
| Stripe state | The Phase 4j integrations record — `db.integrations.get(workspaceId, 'stripe')` (see "Stripe relationship" below) |

Money formatting is **not** re-implemented here: `formatMoney` is
re-exported from `src/lib/payroll.ts` (`export { formatMoney } from
'./payroll'` in `billing.ts`) — reuse, never duplicate.

## Data model

Three collections:

- **`billing_plans`** — the product-global plan catalogue. No
  workspace field. Fields: `id` (`plan_starter` / `plan_growth` /
  `plan_enterprise`), `name`, `description`, `price_monthly` and
  `price_annual` (USD per user/month; `price_annual` is the per-month
  price on the annual cycle, billed yearly), `currency` (`'USD'`),
  `limits` (`{ members, projects, storage_gb }`, `null` = unlimited),
  `features` (string list shown on the card), `highlighted`,
  `sort_order`, `active`, `created_at`, `updated_at`.
- **`subscriptions`** — one current row per workspace. Fields: `id`,
  `workspace_id`, `organization_id` (nullable), `plan_id`, `status`
  (`'active' | 'cancelled'`), `billing_cycle` (`'monthly' |
  'annual'`), `seats`, `provider` (`'demo' | 'stripe'` — `'demo'`
  until the live Stripe backend exists), `current_period_start`,
  `current_period_end`, `created_at`, `updated_at`.
- **`billing_invoices`** — per-workspace invoice records, immutable
  once written. Fields: `id`, `workspace_id`, `number` (per-workspace
  sequence, see below), `subscription_id`, `plan_id`, `plan_name`,
  `description` (e.g. `Growth → Enterprise (annual)`), `seats`,
  `billing_cycle`, `unit_price` (per-user/month price for the cycle
  at issue time), `amount`, `currency` (`'USD'`), `status`
  (`'demo_not_charged'` — the only status in demo mode), `provider`,
  `issued_at`, `period_start`, `period_end`, `created_at`.

Types (`BillingPlan`, `Subscription`, `BillingInvoice`,
`BillingCycle`, `BillingPlanLimits`) live in `src/lib/billing.ts`.

## The canonical plan catalogue — one price list

`DEFAULT_PLANS` in `src/lib/billing.ts` is the **one** price list for
the product. It resolves the old contradiction: the static Billing
page said $10/$20/$30 while the landing page said $19/$49/$99. The
Billing page's figures won, corrected into the catalogue below.
Anywhere a price is shown — the Billing page, the landing page
pricing section — it is read from these records, never hardcoded
(see `docs/landing.md`).

| Plan | Monthly cycle | Annual cycle (per month) | Members | Projects | Storage |
|---|---|---|---|---|---|
| Starter (`plan_starter`) | $12 | $10 | 5 | 3 | 10 GB |
| Growth (`plan_growth`, highlighted) | $25 | $20 | 20 | Unlimited | 100 GB |
| Enterprise (`plan_enterprise`) | $40 | $30 | Unlimited | Unlimited | Unlimited |

All prices are USD per user/month. An annual invoice is
`annual price × seats × 12` (the annual per-month price billed for a
full year up front); a monthly invoice is `price × seats`.
`planPriceForCycle(plan, cycle)` picks the per-cycle unit price and
`computeInvoiceAmount(plan, cycle, seats)` computes the total
(rounded to 2dp).

## Repository API (`db.billing`)

- **`plans.list()`** — active plans sorted by `sort_order`. When
  `billing_plans` is empty it seeds the canonical catalogue
  (`buildDefaultPlans`, i.e. `DEFAULT_PLANS` stamped with
  `created_at`/`updated_at`) and re-reads — idempotent, and safe to
  call from the public landing page.
- **`plans.update(id, patch)`** — whitelisted patch only (`name`,
  `description`, `price_monthly`, `price_annual`, `currency`,
  `limits`, `features`, `highlighted`, `sort_order`, `active`);
  stamps `updated_at`; throws when the plan is not found. The page
  exposes this to Owner/Admin via `PlanEditDialog`.
- **`subscription.get(workspaceId)`** — the workspace's latest
  subscription row, or `null`.
- **`subscription.ensure(workspaceId)`** — returns the existing
  subscription, or creates the default: **Growth plan, monthly
  cycle, provider `'demo'`, status `'active'`, seats = current
  member count (minimum 1)**, period from now via `periodEndFor`.
  It generates **no invoice** — nothing was ever charged, so there is
  nothing to invoice; invoices come only from explicit plan changes.
- **`changePlan(workspaceId, planId, cycle)`** — the only write path
  that creates an invoice. Validates first: throws when the target
  plan does not exist or is inactive, and when the workspace is
  already on that exact plan **and** cycle. On success it updates
  the subscription (new plan/cycle, fresh period, seats = current
  member count, status `'active'`), writes the invoice (below), logs
  activity `billing.plan_changed` (from-plan, to-plan, cycle,
  amount), and returns `{ subscription, invoice }`.
- **`invoices.list(workspaceId)`** — the workspace's invoices,
  newest first.
- **`usage(workspaceId)`** — `{ members, projects, storage_bytes }`
  (see "Usage computation").

## Invoice generation and numbering

Invoices are generated **only** by `changePlan` — never by
`subscription.ensure`, never on page load. Each change writes one
invoice for the new period:

- **Numbering** is a per-workspace sequence derived from the existing
  invoice count: `INV-0001`, `INV-0002`, … (`INV-` +
  zero-padded `existing count + 1`).
- **Amount** is `computeInvoiceAmount(targetPlan, cycle, seats)`
  with seats = the workspace's current member count at change time;
  `unit_price` records `planPriceForCycle` for the chosen cycle.
- **Status is always `demo_not_charged`** and provider `'demo'` in
  demo mode (see the honesty model below).
- `description` records the transition (`<from plan> → <to plan>
  (<cycle>)`), and `period_start`/`period_end` mirror the
  subscription's new period.

`periodEndFor(startISO, cycle)` adds one calendar month (monthly) or
one calendar year (annual) using native `Date` arithmetic.

## Usage computation

`db.billing.usage(workspaceId)` returns live counts from real
records:

- **members** — the workspace's member count (the same count used
  for seats).
- **projects** — the count of the workspace's `projects` rows.
- **storage** — the sum of `size_bytes` over the workspace's `files`
  rows (the field the Phase 4d files repository writes; missing or
  non-numeric values count as 0), returned as `storage_bytes`.

The page compares each figure against the current plan's limits with
`usageAgainstLimit(used, limit)` from `src/lib/billing.ts`, which
returns `{ used, limit, percent, exceeded }` — `limit: null` means
unlimited (`percent: null`, never exceeded); `percent` is capped at
100 for display. Usage is rendered by `UsageMeter` for members,
projects and storage.

## The demo payment honesty model

This is the module's core rule, stated prominently because the old
page lied by implication:

- **There is no Stripe connection in demo mode and no charge ever
  occurs.** A plan change records the subscription change and
  generates an invoice whose status is `demo_not_charged`, displayed
  as **"Demo — not charged"** (`BillingStatusChip`).
- The Billing page shows a **persistent banner**: payments are not
  live yet; plan changes are recorded for the workspace but no card
  is charged; live payments arrive with the Firebase backend and
  Stripe keys.
- The words **"payment successful" appear nowhere** — not on the
  page, not in the confirmation dialog, not on the invoice view.
- The default subscription created by `ensure` likewise charges
  nothing and generates no invoice.

## Stripe relationship

Stripe is not configured in this module. Its state on the Billing
page comes from the Phase 4j integrations record:
`db.integrations.get(workspaceId, 'stripe')`. The integrations
catalogue entry for Stripe (`src/lib/integrations.ts`) is category
Billing, availability `coming_soon`, with a note pointing to the
Billing page — it stays `coming_soon` until the live backend exists.
The page treats payments as live only when the backend mode is
Firebase **and** the Stripe record's effective status is `verified`;
in demo mode neither holds, so the honesty banner always shows.

When live keys arrive (Phase 5 / live-backend work): Stripe Checkout,
the customer portal and webhooks are wired server-side, subscription
`provider` becomes `'stripe'`, invoices gain real Stripe statuses,
and the integrations catalogue entry becomes connectable. None of
that exists yet, and nothing in the UI claims it does.

## Security

`firestore.rules`, Billing section:

- **`billing_plans`** — read and write for any signed-in user. This
  is deliberate for the demo posture and carries a documented
  caveat in the rules file: the catalogue is product-global (no
  org/workspace field, so the scope helpers cannot apply), the app
  layer gates catalogue edits to workspace Owner/Admin, and a
  **production deployment must move writes behind a
  platform-operator claim** instead of sign-in alone.
- **`subscriptions`** — Owner/Admin-scoped read/create/update/delete,
  mirroring payroll (`existingAdminScoped` / `incomingAdminScoped`).
- **`billing_invoices`** — Owner/Admin-scoped read/create/delete;
  **updates are forbidden** (`allow update: if false`) — invoices
  are immutable records.

Because non-admin reads of the subscription are denied by the rules
in Firebase mode, the page degrades to the "managed by your admin"
state rather than crashing.

## Using Billing — admins and members

**Owner/Admin** (`Super Admin`, `Owner`, `Admin` roles):

- See the current subscription (plan, cycle, seats, period), usage
  vs limits, and the full invoice history.
- Switch between monthly and annual pricing with the cycle toggle.
- Change plan from a plan card → `ChangePlanDialog` confirms the
  change (plan, cycle, seats, amount, and the demo-not-charged
  wording) → `db.billing.changePlan` records it and the new invoice
  appears in history.
- Open an invoice → `InvoiceView` renders a printable invoice from
  the real record (browser print is the download path).
- Edit catalogue entries via `PlanEditDialog` (`plans.update`).

**Other members:**

- See the plans **read-only** — no change or edit actions — with a
  "managed by your admin" note (naming the current plan when known).
- Invoices and plan changes are Owner/Admin only; members do not see
  the invoice history.

## Known limits

- **Plan limits are displayed and computed, not enforced.** Nothing
  in the app blocks creating a member, project or file because a
  plan limit was reached; `usageAgainstLimit`'s `exceeded` flag is
  shown, not acted on. Feature-level gating by plan is future work.
- **Same-plan cycle switch is repo-only.** `changePlan` supports
  monthly ↔ annual on the same plan, but the Billing UI does not
  expose it yet — the current plan's card offers no action.
- **`periodEndFor` uses native `Date` month arithmetic** — e.g.
  Jan 31 + 1 month overflows to Mar 3 in a non-leap year; there is
  no end-of-month clamping. This is documented in the code.
- **No real Stripe checkout, portal or webhooks** until the Firebase
  backend and Stripe keys land (Phase 5 / live-backend work) — the
  standing Phase 2 blocker (Firebase project + keys from Asad).
- Invoice numbering is count-derived (`existing + 1`), not a
  transactional counter — adequate for the demo data layer, to be
  revisited with the live backend.

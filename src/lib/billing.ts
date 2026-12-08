// Billing pure logic (Phase 4k).
//
// The canonical plan catalogue lives here (DEFAULT_PLANS) — this is the ONE
// price list for the product. It replaces the two contradictory lists the
// old UI carried (Billing page $10/$20/$30 vs Landing page $19/$49/$99);
// the Billing page's prices and limits won.
//
// No backend imports: everything in this module is pure and unit-testable.
// Money formatting is re-exported from the payroll module — reuse, never
// duplicate.
export { formatMoney } from './payroll';

export type BillingCycle = 'monthly' | 'annual';

export interface BillingPlanLimits {
  /** null = unlimited. */
  members: number | null;
  projects: number | null;
  storage_gb: number | null;
}

export interface BillingPlan {
  id: string;
  name: string;
  description: string;
  /** Per-user price for one month on the monthly cycle. */
  price_monthly: number;
  /** Per-user price for one month on the annual cycle (billed yearly). */
  price_annual: number;
  currency: 'USD';
  limits: BillingPlanLimits;
  features: string[];
  highlighted: boolean;
  sort_order: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subscription {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  plan_id: string;
  status: 'active' | 'cancelled';
  billing_cycle: BillingCycle;
  seats: number;
  /** 'demo' until the live Stripe backend is configured — nothing is charged. */
  provider: 'demo' | 'stripe';
  current_period_start: string;
  current_period_end: string;
  created_at: string;
  updated_at: string;
}

export interface BillingInvoice {
  id: string;
  workspace_id: string;
  /** Per-workspace sequence, formatted INV-0001, INV-0002, … */
  number: string;
  subscription_id: string;
  plan_id: string;
  plan_name: string;
  description: string;
  seats: number;
  billing_cycle: BillingCycle;
  /** Per-user/month price for the cycle at issue time. */
  unit_price: number;
  amount: number;
  currency: 'USD';
  /** Demo invoices are records only — no payment was ever taken. */
  status: 'demo_not_charged';
  provider: 'demo' | 'stripe';
  issued_at: string;
  period_start: string;
  period_end: string;
  created_at: string;
}

// ── Canonical catalogue ─────────────────────────────────────────────────────

export const DEFAULT_PLANS: Array<Omit<BillingPlan, 'created_at' | 'updated_at'>> = [
  {
    id: 'plan_starter',
    name: 'Starter',
    description: 'For small teams getting started.',
    price_monthly: 12,
    price_annual: 10,
    currency: 'USD',
    limits: { members: 5, projects: 3, storage_gb: 10 },
    features: [
      'Up to 5 team members',
      '3 projects',
      '10 GB storage',
      'Channels & direct messages',
      'Tasks & Kanban boards',
      'Calendar & reminders',
    ],
    highlighted: false,
    sort_order: 1,
    active: true,
  },
  {
    id: 'plan_growth',
    name: 'Growth',
    description: 'For growing teams that need the full workspace.',
    price_monthly: 25,
    price_annual: 20,
    currency: 'USD',
    limits: { members: 20, projects: null, storage_gb: 100 },
    features: [
      'Up to 20 team members',
      'Unlimited projects',
      '100 GB storage',
      'Everything in Starter',
      'Screen & video recording',
      'Time tracking & reports',
      'Leave approvals',
      'SOPs & knowledge base',
      'Integrations, webhooks & API keys',
    ],
    highlighted: true,
    sort_order: 2,
    active: true,
  },
  {
    id: 'plan_enterprise',
    name: 'Enterprise',
    description: 'For organisations that need everything, without limits.',
    price_monthly: 40,
    price_annual: 30,
    currency: 'USD',
    limits: { members: null, projects: null, storage_gb: null },
    features: [
      'Unlimited team members',
      'Unlimited projects',
      'Unlimited storage',
      'Everything in Growth',
      'Payroll management & payslips',
      'AI assistant',
      'Roles & permissions matrix',
    ],
    highlighted: false,
    sort_order: 3,
    active: true,
  },
];

/** DEFAULT_PLANS stamped with created_at / updated_at, ready to insert. */
export function buildDefaultPlans(nowISO: string): BillingPlan[] {
  return DEFAULT_PLANS.map((plan) => ({
    ...plan,
    limits: { ...plan.limits },
    features: [...plan.features],
    created_at: nowISO,
    updated_at: nowISO,
  }));
}

// ── Pricing / period math ───────────────────────────────────────────────────

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Per-user/month price for the given billing cycle. */
export function planPriceForCycle(plan: Pick<BillingPlan, 'price_monthly' | 'price_annual'>, cycle: BillingCycle): number {
  return cycle === 'annual' ? plan.price_annual : plan.price_monthly;
}

/**
 * Total for one billing period: monthly → price_monthly × seats;
 * annual → price_annual × seats × 12 (the annual per-month price, billed
 * for a full year up front). Rounded to 2dp.
 */
export function computeInvoiceAmount(
  plan: Pick<BillingPlan, 'price_monthly' | 'price_annual'>,
  cycle: BillingCycle,
  seats: number,
): number {
  const seatCount = Math.max(0, Number(seats) || 0);
  const unit = planPriceForCycle(plan, cycle);
  return round2(cycle === 'annual' ? unit * seatCount * 12 : unit * seatCount);
}

/**
 * Advance the demo period by one calendar month/year in UTC, retaining the
 * time of day and clamping to the last date when the target month is shorter.
 */
export function periodEndFor(startISO: string, cycle: BillingCycle): string {
  const end = new Date(startISO);
  const startDay = end.getUTCDate();
  end.setUTCMonth(end.getUTCMonth() + (cycle === "annual" ? 12 : 1), 1);
  const monthEnd = new Date(end);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(startDay, monthEnd.getUTCDate()));
  return end.toISOString();
}

// ── Usage ───────────────────────────────────────────────────────────────────

export interface UsageAgainstLimit {
  used: number;
  /** null = unlimited. */
  limit: number | null;
  /** Percentage of the limit used, capped at 100 for display; null when unlimited. */
  percent: number | null;
  exceeded: boolean;
}

export function usageAgainstLimit(used: number, limit: number | null): UsageAgainstLimit {
  const usedValue = Math.max(0, Number(used) || 0);
  if (limit == null) {
    return { used: usedValue, limit: null, percent: null, exceeded: false };
  }
  const exceeded = usedValue > limit;
  const percent = limit <= 0
    ? (usedValue > 0 ? 100 : 0)
    : Math.min(100, round2((usedValue / limit) * 100));
  return { used: usedValue, limit, percent, exceeded };
}

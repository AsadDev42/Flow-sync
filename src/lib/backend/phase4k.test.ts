import { describe, it, expect } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import {
  DEFAULT_PLANS, buildDefaultPlans, computeInvoiceAmount, periodEndFor,
  planPriceForCycle, usageAgainstLimit,
} from "../billing";

const ME = DEMO_USER.id;
const OTHER = "usr_sarah_02";
const THIRD = "usr_omar_03";

let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }
async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}
async function allRows(table: string) {
  const { data } = await new LocalQueryBuilder(table).select("*");
  return data as any[];
}
async function seedMembers(ws: string, userIds: string[]) {
  await new LocalQueryBuilder("workspace_members").insert(
    userIds.map((user_id) => ({ workspace_id: ws, user_id, role: "Member" })),
  );
}

describe("Phase 4k — billing pure helpers", () => {
  it("DEFAULT_PLANS is the canonical 3-plan catalogue", () => {
    expect(DEFAULT_PLANS.map((p) => p.id)).toEqual(["plan_starter", "plan_growth", "plan_enterprise"]);
    const [starter, growth, enterprise] = DEFAULT_PLANS;
    expect([starter.price_monthly, starter.price_annual]).toEqual([12, 10]);
    expect([growth.price_monthly, growth.price_annual]).toEqual([25, 20]);
    expect([enterprise.price_monthly, enterprise.price_annual]).toEqual([40, 30]);
    expect(starter.limits).toEqual({ members: 5, projects: 3, storage_gb: 10 });
    expect(growth.limits).toEqual({ members: 20, projects: null, storage_gb: 100 });
    expect(enterprise.limits).toEqual({ members: null, projects: null, storage_gb: null });
    expect(growth.highlighted).toBe(true);
    expect(DEFAULT_PLANS.every((p) => p.currency === "USD" && p.active)).toBe(true);
  });

  it("buildDefaultPlans stamps timestamps and copies nested objects", () => {
    const now = "2026-12-06T00:00:00.000Z";
    const built = buildDefaultPlans(now);
    expect(built).toHaveLength(3);
    for (const plan of built) {
      expect(plan.created_at).toBe(now);
      expect(plan.updated_at).toBe(now);
    }
    built[0].limits.members = 999;
    expect(DEFAULT_PLANS[0].limits.members).toBe(5); // seed source untouched
  });

  it("planPriceForCycle picks the per-cycle per-user price", () => {
    const growth = DEFAULT_PLANS[1];
    expect(planPriceForCycle(growth, "monthly")).toBe(25);
    expect(planPriceForCycle(growth, "annual")).toBe(20);
  });

  it("computeInvoiceAmount: monthly = price × seats; annual = price × seats × 12; rounds to 2dp", () => {
    const growth = DEFAULT_PLANS[1];
    expect(computeInvoiceAmount(growth, "monthly", 3)).toBe(75);
    expect(computeInvoiceAmount(growth, "annual", 3)).toBe(20 * 3 * 12);
    expect(computeInvoiceAmount(growth, "monthly", 1)).toBe(25);
    expect(computeInvoiceAmount({ price_monthly: 33.333, price_annual: 0 }, "monthly", 3)).toBe(100);
    expect(computeInvoiceAmount(growth, "monthly", 0)).toBe(0);
  });

  it("periodEndFor adds one calendar month / one calendar year", () => {
    expect(periodEndFor("2026-01-15T00:00:00.000Z", "monthly")).toBe("2026-02-15T00:00:00.000Z");
    expect(periodEndFor("2026-01-15T00:00:00.000Z", "annual")).toBe("2027-01-15T00:00:00.000Z");
    expect(periodEndFor("2026-12-15T00:00:00.000Z", "monthly")).toBe("2027-01-15T00:00:00.000Z");
  });

  it("periodEndFor month-end edge follows native Date overflow (no clamping)", () => {
    // Jan 31 + 1 month: Feb 2026 has 28 days, so Date semantics overflow
    // to Mar 3 — the implementation honestly does NOT clamp to Feb 28.
    expect(periodEndFor("2026-01-31T00:00:00.000Z", "monthly").slice(0, 10)).toBe("2026-03-03");
    // Leap year: Feb 2024 has 29 days → overflow lands on Mar 2.
    expect(periodEndFor("2024-01-31T00:00:00.000Z", "monthly").slice(0, 10)).toBe("2024-03-02");
  });

  it("usageAgainstLimit: limited, unlimited (percent null) and exceeded cases", () => {
    expect(usageAgainstLimit(5, 10)).toEqual({ used: 5, limit: 10, percent: 50, exceeded: false });
    expect(usageAgainstLimit(10, 10)).toEqual({ used: 10, limit: 10, percent: 100, exceeded: false });
    expect(usageAgainstLimit(7, null)).toEqual({ used: 7, limit: null, percent: null, exceeded: false });
    const over = usageAgainstLimit(12, 10);
    expect(over.percent).toBe(100); // capped for display
    expect(over.exceeded).toBe(true);
    expect(usageAgainstLimit(0, 10).percent).toBe(0);
  });
});

describe("Phase 4k — plans repo (local backend)", () => {
  it("plans.list seeds exactly the 3 canonical plans once, sorted by sort_order", async () => {
    const plans = await db.billing.plans.list();
    expect(plans.map((p) => p.id)).toEqual(["plan_starter", "plan_growth", "plan_enterprise"]);
    expect(plans.map((p) => p.sort_order)).toEqual([1, 2, 3]);
    const growth = plans[1];
    expect(growth.price_monthly).toBe(25);
    expect(growth.price_annual).toBe(20);
    expect(growth.limits.projects).toBeNull();
    expect(growth.highlighted).toBe(true);
    expect(plans[2].limits).toEqual({ members: null, projects: null, storage_gb: null });

    const again = await db.billing.plans.list();
    expect(again).toHaveLength(3);
    expect(await allRows("billing_plans")).toHaveLength(3); // no duplicate seeding
  });

  it("plans.update persists a price change (and restoring works)", async () => {
    const updated = await db.billing.plans.update("plan_enterprise", { price_monthly: 45 });
    expect(updated.price_monthly).toBe(45);
    expect(updated.price_annual).toBe(30); // untouched fields preserved
    const listed = await db.billing.plans.list();
    expect(listed.find((p) => p.id === "plan_enterprise")?.price_monthly).toBe(45);
    const restored = await db.billing.plans.update("plan_enterprise", { price_monthly: 40 });
    expect(restored.price_monthly).toBe(40);
  });
});

describe("Phase 4k — subscription.ensure (local backend)", () => {
  it("creates a demo/active Growth monthly subscription; second ensure returns the same row; no invoice", async () => {
    const ws = uniq("ws_sub");
    await seedMembers(ws, [ME, OTHER]);
    const sub = await db.billing.subscription.ensure(ws);
    expect(sub.workspace_id).toBe(ws);
    expect(sub.plan_id).toBe("plan_growth");
    expect(sub.billing_cycle).toBe("monthly");
    expect(sub.status).toBe("active");
    expect(sub.provider).toBe("demo");
    expect(sub.seats).toBe(2);
    expect(sub.current_period_end).toBe(periodEndFor(sub.current_period_start, "monthly"));

    const again = await db.billing.subscription.ensure(ws);
    expect(again.id).toBe(sub.id);
    expect(await db.billing.subscription.get(ws)).toMatchObject({ id: sub.id });
    // ensure never charges: no invoice rows exist for the workspace.
    expect(await db.billing.invoices.list(ws)).toHaveLength(0);
  });

  it("subscription.get returns null for a workspace with no subscription", async () => {
    expect(await db.billing.subscription.get(uniq("ws_none"))).toBeNull();
  });
});

describe("Phase 4k — changePlan (local backend)", () => {
  const ws = uniq("ws_change");

  it("monthly change: invoice = price_monthly × seats, numbered INV-0001, subscription updated, activity logged", async () => {
    await seedMembers(ws, [ME, OTHER, THIRD]); // 3 seats
    const { subscription, invoice } = await db.billing.changePlan(ws, "plan_enterprise", "monthly");
    expect(subscription.plan_id).toBe("plan_enterprise");
    expect(subscription.billing_cycle).toBe("monthly");
    expect(subscription.seats).toBe(3);
    expect(subscription.provider).toBe("demo");
    expect(subscription.current_period_end).toBe(periodEndFor(subscription.current_period_start, "monthly"));

    expect(invoice.number).toBe("INV-0001");
    expect(invoice.workspace_id).toBe(ws);
    expect(invoice.subscription_id).toBe(subscription.id);
    expect(invoice.plan_id).toBe("plan_enterprise");
    expect(invoice.plan_name).toBe("Enterprise");
    expect(invoice.unit_price).toBe(40);
    expect(invoice.amount).toBe(40 * 3);
    expect(invoice.seats).toBe(3);
    expect(invoice.billing_cycle).toBe("monthly");
    expect(invoice.status).toBe("demo_not_charged");
    expect(invoice.provider).toBe("demo");
    expect(invoice.description).toBe("Growth → Enterprise (monthly)");
    expect(invoice.period_start).toBe(subscription.current_period_start);
    expect(invoice.period_end).toBe(subscription.current_period_end);

    const stored = await db.billing.subscription.get(ws);
    expect(stored?.plan_id).toBe("plan_enterprise");

    const logs = await rows("activity_logs", "entity_id", subscription.id);
    const entry = logs.find((l) => l.action === "billing.plan_changed");
    expect(entry).toBeTruthy();
    expect(entry.workspace_id).toBe(ws);
    expect(entry.details).toMatchObject({
      from_plan: "plan_growth", to_plan: "plan_enterprise", cycle: "monthly", amount: 120,
    });
  });

  it("annual change: invoice = price_annual × seats × 12, numbered INV-0002", async () => {
    const { subscription, invoice } = await db.billing.changePlan(ws, "plan_starter", "annual");
    expect(subscription.plan_id).toBe("plan_starter");
    expect(subscription.billing_cycle).toBe("annual");
    expect(subscription.current_period_end).toBe(periodEndFor(subscription.current_period_start, "annual"));
    expect(invoice.number).toBe("INV-0002");
    expect(invoice.unit_price).toBe(10);
    expect(invoice.amount).toBe(10 * 3 * 12);
    expect(invoice.description).toBe("Enterprise → Starter (annual)");

    const invoices = await db.billing.invoices.list(ws);
    expect(invoices.map((i) => i.number)).toEqual(["INV-0002", "INV-0001"]); // newest first
  });

  it("changing to the same plan + cycle throws; a bogus plan throws", async () => {
    await expect(db.billing.changePlan(ws, "plan_starter", "annual"))
      .rejects.toThrow(/already on this plan and cycle/);
    await expect(db.billing.changePlan(ws, "plan_nope", "monthly"))
      .rejects.toThrow(/not found/);
    // Failed changes record no invoice.
    expect(await db.billing.invoices.list(ws)).toHaveLength(2);
  });
});

describe("Phase 4k — usage (local backend)", () => {
  it("counts members and projects, and sums files.size_bytes (missing size counts as 0)", async () => {
    const ws = uniq("ws_usage");
    const otherWs = uniq("ws_usage_other");
    await seedMembers(ws, [ME, OTHER]);
    await new LocalQueryBuilder("projects").insert([
      { workspace_id: ws, name: "Alpha" },
      { workspace_id: ws, name: "Beta" },
      { workspace_id: otherWs, name: "Not ours" },
    ]);
    await new LocalQueryBuilder("files").insert([
      { workspace_id: ws, name: "a.bin", size_bytes: 100 },
      { workspace_id: ws, name: "b.bin", size_bytes: 250 },
      { workspace_id: ws, name: "c.bin" }, // no size_bytes → 0
      { workspace_id: otherWs, name: "d.bin", size_bytes: 999999 }, // other workspace
    ]);
    const usage = await db.billing.usage(ws);
    expect(usage).toEqual({ members: 2, projects: 2, storage_bytes: 350 });
  });
});

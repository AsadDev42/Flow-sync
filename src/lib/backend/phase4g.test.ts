import { describe, it, expect, beforeEach, vi } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import {
  buildRunCsv, componentValue, computePayrollItem, formatMoney, monthPeriod,
  overtimeHoursForPeriod, summariseItems, trackedHoursInPeriod,
  unpaidLeaveDaysInPeriod, workingDaysInPeriod,
} from "../payroll";

const ME = DEMO_USER.id;
const OTHER = "usr_sarah_02";
let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }
async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}

describe("Phase 4g — payroll pure logic (mirrors functions/src/payroll.ts)", () => {
  it("componentValue handles fixed and percent_of_basic", () => {
    expect(componentValue({ type: "fixed", amount: 5000 }, 90000)).toBe(5000);
    expect(componentValue({ type: "percent_of_basic", amount: 10 }, 90000)).toBe(9000);
  });

  it("computePayrollItem: fixed + percent earnings and deductions", () => {
    const r = computePayrollItem({
      basicSalary: 90000,
      earnings: [
        { name: "HRA", type: "fixed", amount: 10000 },
        { name: "Transport", type: "percent_of_basic", amount: 10 }, // 9000
      ],
      deductions: [
        { name: "Tax", type: "fixed", amount: 5000 },
        { name: "PF", type: "percent_of_basic", amount: 5 }, // 4500
      ],
      workingDays: 30,
    });
    expect(r.earningsTotal).toBe(19000);
    expect(r.deductionsTotal).toBe(9500);
    expect(r.gross).toBe(109000);
    expect(r.totalDeductions).toBe(9500);
    expect(r.net).toBe(99500);
    expect(r.overtimePay).toBe(0);
    expect(r.unpaidLeaveDeduction).toBe(0);
  });

  it("computePayrollItem: unpaid leave deduction uses monthly salary (basic + earnings)", () => {
    // No earnings: 90000 / 30 = 3000 per day × 2 = 6000.
    const plain = computePayrollItem({ basicSalary: 90000, workingDays: 30, unpaidLeaveDays: 2 });
    expect(plain.unpaidLeaveDeduction).toBe(6000);
    expect(plain.net).toBe(84000);
    // With earnings: monthly = 90000 + 30000 = 120000 → 4000/day × 2 = 8000.
    const withEarnings = computePayrollItem({
      basicSalary: 90000,
      earnings: [{ type: "fixed", amount: 30000 }],
      workingDays: 30, unpaidLeaveDays: 2,
    });
    expect(withEarnings.unpaidLeaveDeduction).toBe(8000);
    expect(withEarnings.gross).toBe(120000);
    expect(withEarnings.net).toBe(112000);
  });

  it("computePayrollItem: overtime with derived hourly rate and with explicit hourlyRate", () => {
    // Derived: 80000 / (20 × 8) = 500/hr × 1.5 × 10h = 7500.
    const derived = computePayrollItem({ basicSalary: 80000, workingDays: 20, overtimeHours: 10 });
    expect(derived.overtimePay).toBe(7500);
    expect(derived.gross).toBe(87500);
    // Explicit rate wins: 1000 × 2 × 3h = 6000.
    const explicit = computePayrollItem({
      basicSalary: 80000, workingDays: 20, overtimeHours: 3, overtimeMultiplier: 2, hourlyRate: 1000,
    });
    expect(explicit.overtimePay).toBe(6000);
  });

  it("computePayrollItem: zero/empty inputs and default workingDays of 30", () => {
    const zero = computePayrollItem({ basicSalary: 0 });
    expect(zero).toEqual({
      basicSalary: 0, earningsTotal: 0, overtimePay: 0, unpaidLeaveDeduction: 0,
      deductionsTotal: 0, gross: 0, totalDeductions: 0, net: 0,
    });
    // Default workingDays = 30 → 30000/30 × 1 day.
    const def = computePayrollItem({ basicSalary: 30000, unpaidLeaveDays: 1 });
    expect(def.unpaidLeaveDeduction).toBe(1000);
  });

  it("computePayrollItem: outputs are rounded to 2dp", () => {
    const r = computePayrollItem({ basicSalary: 0, earnings: [{ type: "fixed", amount: 2.675 }] });
    expect(r.earningsTotal).toBe(2.68);
    expect(r.gross).toBe(2.68);
    const r2 = computePayrollItem({ basicSalary: 100000, workingDays: 30, unpaidLeaveDays: 1 });
    expect(r2.unpaidLeaveDeduction).toBe(3333.33);
  });

  it("workingDaysInPeriod: January 2026 has 22 working days; a weekend day is 0", () => {
    expect(workingDaysInPeriod("2026-01-01", "2026-01-31")).toBe(22);
    expect(workingDaysInPeriod("2026-01-03", "2026-01-03")).toBe(0); // Saturday
    expect(workingDaysInPeriod("2026-01-05", "2026-01-05")).toBe(1); // Monday
  });

  it("unpaidLeaveDaysInPeriod: full overlap, boundary intersection, weekends excluded", () => {
    const base = { status: "approved" as const, paid: false };
    // Mon Jan 5 – Fri Jan 9 2026, fully inside the month.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-01-05", end_date: "2026-01-09" }], "2026-01-01", "2026-01-31",
    )).toBe(5);
    // Spans the period start: Mon Dec 29 2025 – Fri Jan 2 2026 → only Jan 1 (Thu) + Jan 2 (Fri).
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2025-12-29", end_date: "2026-01-02" }], "2026-01-01", "2026-01-31",
    )).toBe(2);
    // Spans the period end: Fri Jan 30 – Tue Feb 3 → only Jan 30 (Fri) counts (Jan 31 is Sat).
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-01-30", end_date: "2026-02-03" }], "2026-01-01", "2026-01-31",
    )).toBe(1);
    // Weekend-only request counts nothing.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-01-03", end_date: "2026-01-04" }], "2026-01-01", "2026-01-31",
    )).toBe(0);
    // No overlap at all.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-03-02", end_date: "2026-03-03" }], "2026-01-01", "2026-01-31",
    )).toBe(0);
  });

  it("unpaidLeaveDaysInPeriod: half days apply only at the request's own edges", () => {
    const base = { status: "approved" as const, paid: false };
    // Half day at request start: Mon Jan 5 (half) + Tue Jan 6 = 1.5.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-01-05", end_date: "2026-01-06", half_day_start: true }], "2026-01-01", "2026-01-31",
    )).toBe(1.5);
    // Half-day flag on the request start, but the period cuts in later:
    // request Tue Dec 30 (half) – Fri Jan 2; period starts Jan 1 → Jan 1 + Jan 2 full = 2.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2025-12-30", end_date: "2026-01-02", half_day_start: true }], "2026-01-01", "2026-01-31",
    )).toBe(2);
    // Half day at request end inside the period: Thu Jan 8 + Fri Jan 9 (half) = 1.5.
    expect(unpaidLeaveDaysInPeriod(
      [{ ...base, start_date: "2026-01-08", end_date: "2026-01-09", half_day_end: true }], "2026-01-01", "2026-01-31",
    )).toBe(1.5);
  });

  it("unpaidLeaveDaysInPeriod: paid types and non-approved requests are excluded", () => {
    const range = { start_date: "2026-01-05", end_date: "2026-01-09" };
    expect(unpaidLeaveDaysInPeriod([{ ...range, status: "approved", paid: true }], "2026-01-01", "2026-01-31")).toBe(0);
    expect(unpaidLeaveDaysInPeriod([{ ...range, status: "pending", paid: false }], "2026-01-01", "2026-01-31")).toBe(0);
    expect(unpaidLeaveDaysInPeriod([{ ...range, status: "rejected", paid: false }], "2026-01-01", "2026-01-31")).toBe(0);
    // Two unpaid approved requests sum.
    expect(unpaidLeaveDaysInPeriod([
      { start_date: "2026-01-05", end_date: "2026-01-05", status: "approved", paid: false },
      { start_date: "2026-01-12", end_date: "2026-01-13", status: "approved", paid: false },
    ], "2026-01-01", "2026-01-31")).toBe(3);
  });

  it("trackedHoursInPeriod / overtimeHoursForPeriod", () => {
    const entries = [
      { dateKey: "2026-01-05", hours: 9 },
      { dateKey: "2026-01-31", hours: 8 },
      { dateKey: "2026-02-01", hours: 10 },
    ];
    expect(trackedHoursInPeriod(entries, "2026-01-01", "2026-01-31")).toBe(17);
    expect(overtimeHoursForPeriod(180, 22)).toBe(4); // 180 − 176
    expect(overtimeHoursForPeriod(100, 22)).toBe(0);
  });

  it("monthPeriod, formatMoney, summariseItems", () => {
    expect(monthPeriod(2026, 1)).toEqual({ start: "2026-01-01", end: "2026-01-31", label: "January 2026" });
    expect(monthPeriod(2026, 2).end).toBe("2026-02-28");
    expect(monthPeriod(2026, 12).label).toBe("December 2026");
    expect(formatMoney(1000, "PKR")).toContain("1,000");
    expect(formatMoney(1000, "NOTACURRENCY")).toBe("NOTACURRENCY 1000.00");
    const s = summariseItems([
      { gross: 100, total_deductions: 20, net: 80 } as any,
      { gross: 200.5, total_deductions: 50.25, net: 150.25 } as any,
    ]);
    expect(s).toEqual({ total_gross: 300.5, total_deductions: 70.25, total_net: 230.25, headcount: 2 });
  });

  it("buildRunCsv has header, employee rows and a totals row with escaping", () => {
    const csv = buildRunCsv(
      { total_gross: 110000, total_deductions: 15000, total_net: 95000 } as any,
      [{
        user_id: ME, user_name: "Asad, Farooq", basic_salary: 88000, earnings_total: 22000,
        overtime_hours: 0, overtime_pay: 0, unpaid_leave_days: 2, unpaid_leave_deduction: 10000,
        gross: 110000, total_deductions: 15000, net: 95000, status: "pending",
      } as any],
    );
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Employee,Basic,Earnings,Overtime Hours,Overtime Pay,Unpaid Leave Days,Unpaid Leave Deduction,Gross,Deductions,Net,Status");
    expect(lines[1]).toContain('"Asad, Farooq"');
    expect(lines[1]).toContain("95000");
    expect(lines[2]).toContain("Total");
    expect(lines[2]).toContain("110000");
    expect(lines[2]).toContain("95000");
  });
});

describe("Phase 4g — payroll repos (local backend)", () => {
  beforeEach(() => { localStorage.clear(); });

  async function seedRoster(ws: string, users = [ME, OTHER]) {
    await new LocalQueryBuilder("workspace_members").insert(users.map((user_id) => ({
      workspace_id: ws, user_id, role: "Member", status: "Active",
    })));
  }

  async function seedProfileWithLeave(ws: string) {
    await seedRoster(ws);
    const profile = await db.payroll.profiles.create({
      workspace_id: ws, user_id: ME, basic_salary: 88000, currency: "PKR",
      pay_schedule: "monthly", employment_type: "full-time", status: "active",
    });
    await db.payroll.components.create({
      workspace_id: ws, pay_profile_id: profile.id, user_id: ME,
      name: "House Rent Allowance", kind: "earning", type: "fixed", amount: 22000,
    });
    await db.payroll.components.create({
      workspace_id: ws, pay_profile_id: profile.id, user_id: ME,
      name: "Income Tax", kind: "deduction", type: "fixed", amount: 5000,
    });
    // Approved UNPAID leave: Mon Jan 5 – Tue Jan 6 2026 (2 working days).
    const { data: typeRows } = await new LocalQueryBuilder("leave_types").insert([{
      workspace_id: ws, name: "Unpaid", entitlement_days: null, paid: false, is_active: true,
    }]);
    await new LocalQueryBuilder("leave_requests").insert([{
      workspace_id: ws, user_id: ME, leave_type_id: typeRows[0].id,
      start_date: "2026-01-05", end_date: "2026-01-06", days_count: 2, status: "approved",
    }]);
    return profile;
  }

  function january(workspaceId: string) {
    return { workspaceId, periodStart: "2026-01-01", periodEnd: "2026-01-31",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME };
  }

  it("rejects empty and future-only runs without writing a payroll record", async () => {
    const ws = uniq("ws_no_eligible_payroll");
    await expect(db.payroll.runs.createDraft(january(ws))).rejects.toThrow(/no eligible pay profiles/i);
    const profile = await seedProfileWithLeave(ws);
    await db.payroll.profiles.update(profile.id, { joining_date: "2026-02-01" });
    await expect(db.payroll.runs.createDraft(january(ws))).rejects.toThrow(/no eligible pay profiles/i);
    expect(await db.payroll.runs.list(ws)).toEqual([]);
  });

  it("rejects combined currencies instead of adding unlike amounts", async () => {
    const ws = uniq("ws_mixed_currency_payroll");
    await seedProfileWithLeave(ws);
    await db.payroll.profiles.create({ workspace_id: ws, user_id: OTHER, basic_salary: 100, currency: "USD" });
    await expect(db.payroll.runs.createDraft(january(ws))).rejects.toThrow(/different currencies/i);
    expect(await db.payroll.runs.list(ws)).toEqual([]);
  });

  it("keeps the run a draft when saving its payslips fails, then retries safely", async () => {
    const ws = uniq("ws_payroll_atomic");
    await seedProfileWithLeave(ws);
    const run = await db.payroll.runs.createDraft(january(ws));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("Storage full"); });
    try {
      await expect(db.payroll.runs.finalise(run.id, { by: ME })).rejects.toThrow("Storage full");
    } finally {
      write.mockRestore();
    }
    expect((await db.payroll.runs.get(run.id))?.status).toBe("draft");
    expect(await db.payroll.payslips.listForRun(run.id)).toEqual([]);
    const attempts = await Promise.allSettled([
      db.payroll.runs.finalise(run.id, { by: ME }),
      db.payroll.runs.finalise(run.id, { by: ME }),
    ]);
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await db.payroll.payslips.listForRun(run.id)).toHaveLength(1);
  });

  it("blocks finalising an incomplete legacy draft", async () => {
    const ws = uniq("ws_payroll_incomplete");
    await seedProfileWithLeave(ws);
    const run = await db.payroll.runs.createDraft(january(ws));
    const [item] = await db.payroll.runs.items(run.id);
    await new LocalQueryBuilder("payroll_items").delete().eq("id", item.id);
    await expect(db.payroll.runs.finalise(run.id, { by: ME })).rejects.toThrow(/no eligible|missing employee/i);
    expect((await db.payroll.runs.get(run.id))?.status).toBe("draft");
  });

  it("profiles + components CRUD with enrichment", async () => {
    const ws = uniq("ws_profiles");
    const profile = await seedProfileWithLeave(ws);
    expect(profile.user_name).toBe("Asad Farooq");
    expect(profile.user_email).toBe("pixel2tech42@gmail.com");
    const listed = await db.payroll.profiles.list(ws);
    expect(listed).toHaveLength(1);
    const byUser = await db.payroll.profiles.getByUser(ws, ME);
    expect(byUser?.id).toBe(profile.id);
    expect(await db.payroll.profiles.getByUser(ws, "nobody")).toBeNull();
    const comps = await db.payroll.components.listForProfile(profile.id);
    expect(comps).toHaveLength(2);
    const updated = await db.payroll.profiles.update(profile.id, { basic_salary: 90000 });
    expect(updated.basic_salary).toBe(90000);
    const tax = comps.find((c) => c.kind === "deduction")!;
    await db.payroll.components.update(tax.id, { amount: 6000 });
    expect((await db.payroll.components.listForProfile(profile.id)).find((c) => c.id === tax.id)?.amount).toBe(6000);
    await db.payroll.components.remove(tax.id);
    expect(await db.payroll.components.listForProfile(profile.id)).toHaveLength(1);
  });

  it("recovers a demo payment record saved before its payslip, without rewriting the evidence", async () => {
    const ws = uniq("ws_payment_retry");
    await seedProfileWithLeave(ws);
    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-02-01", periodEnd: "2026-02-28",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    await db.payroll.runs.finalise(run.id, { by: ME });
    const [item] = await db.payroll.runs.items(run.id);
    const firstWriteAt = "2026-03-02T11:15:00.000Z";
    await new LocalQueryBuilder("payroll_items").update({
      status: "paid", paid_at: firstWriteAt, payment_reference: "SAMPLE-ORIGINAL",
    }).eq("id", item.id);
    expect((await db.payroll.payslips.listForRun(run.id))[0].status).toBe("issued");

    const settled = await db.payroll.runs.markAllPaid(run.id, { by: ME, reference: "SAMPLE-RETRY" });
    expect(settled.status).toBe("paid");
    const [slip] = await db.payroll.payslips.listForRun(run.id);
    const [paidItem] = await db.payroll.runs.items(run.id);
    expect(slip).toMatchObject({ status: "paid", paid_at: firstWriteAt });
    expect(paidItem).toMatchObject({ status: "paid", paid_at: firstWriteAt, payment_reference: "SAMPLE-ORIGINAL" });

    await db.payroll.runs.markItemPaid(item.id, { by: ME, reference: "SAMPLE-SECOND-RETRY" });
    expect((await db.payroll.runs.get(run.id))?.status_history.map((h) => h.status)).toEqual(["draft", "finalised", "paid"]);
    expect((await rows("notifications", "workspace_id", ws)).filter((n) => n.type === "payroll")).toHaveLength(1);
  });

  it("does not close a demo run until another item's interrupted slip is reconciled", async () => {
    const ws = uniq("ws_payment_pair_retry");
    await seedProfileWithLeave(ws);
    await db.payroll.profiles.create({
      workspace_id: ws, user_id: OTHER, basic_salary: 100, currency: "PKR",
      pay_schedule: "monthly", employment_type: "full-time", status: "active",
    });
    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-02-01", periodEnd: "2026-02-28",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    await db.payroll.runs.finalise(run.id, { by: ME });
    const items = await db.payroll.runs.items(run.id);
    const first = items.find((item) => item.user_id === ME)!;
    const second = items.find((item) => item.user_id === OTHER)!;
    await new LocalQueryBuilder("payroll_items").update({
      status: "paid", paid_at: "2026-03-02T11:15:00.000Z", payment_reference: "SAMPLE-ORIGINAL",
    }).eq("id", first.id);

    await db.payroll.runs.markItemPaid(second.id, { by: ME, reference: "SAMPLE-OTHER" });
    expect((await db.payroll.runs.get(run.id))?.status).toBe("finalised");
    expect((await rows("notifications", "workspace_id", ws)).filter((n) => n.type === "payroll")).toHaveLength(0);

    expect((await db.payroll.runs.markAllPaid(run.id, { by: ME })).status).toBe("paid");
    expect((await db.payroll.payslips.listForRun(run.id)).map((slip) => slip.status)).toEqual(["paid", "paid"]);
    expect((await rows("notifications", "workspace_id", ws)).filter((n) => n.type === "payroll")).toHaveLength(2);
  });

  it("leaves an item pending when its issued payslip is missing", async () => {
    const ws = uniq("ws_missing_slip");
    await seedProfileWithLeave(ws);
    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-02-01", periodEnd: "2026-02-28",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    await db.payroll.runs.finalise(run.id, { by: ME });
    const [item] = await db.payroll.runs.items(run.id);
    await new LocalQueryBuilder("payslips").delete().eq("payroll_item_id", item.id);

    await expect(db.payroll.runs.markItemPaid(item.id, { by: ME })).rejects.toThrow(/expected one issued payslip/);
    expect((await db.payroll.runs.items(run.id))[0].status).toBe("pending");
    expect((await db.payroll.runs.get(run.id))?.status).toBe("finalised");
  });

  it("createDraft assembles structure + unpaid leave; duplicate period throws; full lifecycle to paid", async () => {
    const ws = uniq("ws_run");
    await seedProfileWithLeave(ws);

    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-01-01", periodEnd: "2026-01-31",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME, createdByName: "Asad Farooq",
    });
    expect(run.status).toBe("draft");
    expect(run.period_label).toBe("January 2026");
    expect(run.working_days).toBe(22);
    expect(run.headcount).toBe(1);
    // monthly = 88000 + 22000 = 110000 → per-day 110000/22 = 5000 × 2 unpaid days = 10000.
    expect(run.total_gross).toBe(110000);
    expect(run.total_deductions).toBe(15000);
    expect(run.total_net).toBe(95000);

    const items = await db.payroll.runs.items(run.id);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.user_name).toBe("Asad Farooq");
    expect(item.basic_salary).toBe(88000);
    expect(item.earnings_total).toBe(22000);
    expect(item.deductions_total).toBe(5000);
    expect(item.unpaid_leave_days).toBe(2);
    expect(item.unpaid_leave_deduction).toBe(10000);
    expect(item.overtime_hours).toBe(0);
    expect(item.gross).toBe(110000);
    expect(item.total_deductions).toBe(15000);
    expect(item.net).toBe(95000);
    expect(item.status).toBe("pending");

    await expect(db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-01-01", periodEnd: "2026-01-31",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    })).rejects.toThrow(/already exists for this period/);

    // One-off earning on the draft: monthly becomes 120000 → unpaid deduction
    // recomputes to 120000/22 × 2 = 10909.09.
    const edited = await db.payroll.runs.updateItemLines(item.id, {
      earnings: [...item.earnings, { name: "Bonus", kind: "earning", type: "fixed", amount: 10000, computed_amount: 0, source: "one_off" }],
      deductions: item.deductions,
    });
    expect(edited.earnings_total).toBe(32000);
    expect(edited.earnings.find((l) => l.name === "Bonus")?.computed_amount).toBe(10000);
    expect(edited.unpaid_leave_deduction).toBe(10909.09);
    expect(edited.gross).toBe(120000);
    expect(edited.total_deductions).toBe(15909.09);
    expect(edited.net).toBe(104090.91);
    const refreshedRun = await db.payroll.runs.get(run.id);
    expect(refreshedRun?.total_net).toBe(104090.91);

    // Marking paid before finalise throws.
    await expect(db.payroll.runs.markItemPaid(item.id, { by: ME })).rejects.toThrow(/finalised/);

    // Finalise → payslips issued, editing locked.
    const finalised = await db.payroll.runs.finalise(run.id, { by: ME, byName: "Asad Farooq" });
    expect(finalised.status).toBe("finalised");
    expect(finalised.finalised_by).toBe(ME);
    const slips = await db.payroll.payslips.listForRun(run.id);
    expect(slips).toHaveLength(1);
    expect(slips[0].status).toBe("issued");
    expect(slips[0].net).toBe(104090.91);
    expect(slips[0].period_label).toBe("January 2026");
    await expect(db.payroll.runs.updateItemLines(item.id, { earnings: [], deductions: [] }))
      .rejects.toThrow(/Only draft runs can be edited/);
    await expect(db.payroll.runs.finalise(run.id, { by: ME })).rejects.toThrow(/draft/);
    await expect(db.payroll.runs.removeDraft(run.id)).rejects.toThrow(/draft/);

    // Pay the only item → run flips to paid, payslip paid, employee notified.
    const paidItem = await db.payroll.runs.markItemPaid(item.id, { method: "bank", reference: "TXN-1", by: ME });
    expect(paidItem.status).toBe("paid");
    expect(paidItem.payment_method).toBe("bank");
    expect(paidItem.payment_reference).toBe("TXN-1");
    const paidRun = await db.payroll.runs.get(run.id);
    expect(paidRun?.status).toBe("paid");
    expect(paidRun?.paid_by).toBe(ME);
    expect(paidRun?.status_history.map((h) => h.status)).toEqual(["draft", "finalised", "paid"]);
    const paidSlips = await db.payroll.payslips.listForRun(run.id);
    expect(paidSlips[0].status).toBe("paid");
    expect(paidSlips[0].paid_at).toBeTruthy();
    const notifs = (await rows("notifications", "user_id", ME)).filter((n) => n.workspace_id === ws && n.type === "payroll");
    expect(notifs).toHaveLength(1);
    expect(notifs[0].title).toBe("Payslip ready");

    // listMine: only the owner's payslips, enriched with the workspace name.
    await new LocalQueryBuilder("workspaces").insert([{ id: ws, name: "Payroll Test Workspace" }]);
    const mine = await db.payroll.payslips.listMine(ws, ME);
    expect(mine).toHaveLength(1);
    expect(mine[0].workspace_name).toBe("Payroll Test Workspace");
    expect(await db.payroll.payslips.listMine(ws, OTHER)).toHaveLength(0);
    const slip = await db.payroll.payslips.get(slips[0].id);
    expect(slip?.user_name).toBe("Asad Farooq");

    // CSV export carries the employee and totals.
    const csv = await db.payroll.runs.exportCsv(run.id);
    expect(csv).toContain("Asad Farooq");
    expect(csv).toContain("Total");
  });

  it("createDraft counts overtime from time entries only when enabled", async () => {
    const ws = uniq("ws_overtime");
    await seedRoster(ws);
    const profile = await db.payroll.profiles.create({
      workspace_id: ws, user_id: ME, basic_salary: 88000, currency: "PKR", status: "active",
    });
    void profile;
    // 22 working days × 8h = 176h standard. Seed 180h in January → 4 OT hours.
    await new LocalQueryBuilder("time_entries").insert([{
      workspace_id: ws, user_id: ME, start_time: "2026-01-05T09:00:00",
      end_time: "2026-01-05T17:00:00", duration_seconds: 180 * 3600,
    }]);
    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-01-01", periodEnd: "2026-01-31",
      overtimeEnabled: true, overtimeMultiplier: 1.5, createdBy: ME,
    });
    const [item] = await db.payroll.runs.items(run.id);
    expect(item.overtime_hours).toBe(4);
    // hourly = 88000 / (22 × 8) = 500 → 500 × 1.5 × 4 = 3000.
    expect(item.overtime_pay).toBe(3000);
    expect(item.gross).toBe(91000);

    const run2 = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-02-01", periodEnd: "2026-02-28",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    const [item2] = await db.payroll.runs.items(run2.id);
    expect(item2.overtime_hours).toBe(0);
    expect(item2.overtime_pay).toBe(0);
  });

  it("markAllPaid pays every pending item and completes the run once; removeDraft deletes draft runs", async () => {
    const ws = uniq("ws_bulk");
    await seedRoster(ws, [ME, OTHER, "usr_ali_03"]);
    await db.payroll.profiles.create({ workspace_id: ws, user_id: ME, basic_salary: 50000, currency: "PKR", status: "active" });
    await db.payroll.profiles.create({ workspace_id: ws, user_id: OTHER, basic_salary: 60000, currency: "PKR", status: "active" });
    await db.payroll.profiles.create({ workspace_id: ws, user_id: "usr_ali_03", basic_salary: 70000, currency: "PKR", status: "inactive" });

    const run = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-03-01", periodEnd: "2026-03-31",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    expect(run.headcount).toBe(2); // inactive profile excluded
    await db.payroll.runs.finalise(run.id, { by: ME });
    const paidRun = await db.payroll.runs.markAllPaid(run.id, { method: "bank", by: ME });
    expect(paidRun.status).toBe("paid");
    const items = await db.payroll.runs.items(run.id);
    expect(items.every((i) => i.status === "paid")).toBe(true);
    expect(await db.payroll.payslips.listMine(ws, OTHER)).toHaveLength(1);

    const draft = await db.payroll.runs.createDraft({
      workspaceId: ws, periodStart: "2026-04-01", periodEnd: "2026-04-30",
      overtimeEnabled: false, overtimeMultiplier: 1.5, createdBy: ME,
    });
    await db.payroll.runs.removeDraft(draft.id);
    expect(await db.payroll.runs.get(draft.id)).toBeNull();
    expect(await rows("payroll_items", "payroll_run_id", draft.id)).toHaveLength(0);
  });

  it("advances: create, recovery caps at the amount and flips status, cancel rules", async () => {
    const ws = uniq("ws_advances");
    const adv = await db.payroll.advances.create({
      workspace_id: ws, user_id: ME, amount: 20000, currency: "PKR",
      reason: "Emergency", requested_at: "2026-01-10", created_by: ME,
    });
    expect(adv.status).toBe("recorded");
    expect(adv.outstanding).toBe(20000);
    expect(adv.user_name).toBe("Asad Farooq");

    const partial = await db.payroll.advances.recordRecovery(adv.id, 8000);
    expect(partial.recovered_amount).toBe(8000);
    expect(partial.outstanding).toBe(12000);
    expect(partial.status).toBe("recorded");

    const over = await db.payroll.advances.recordRecovery(adv.id, 15000);
    expect(over.recovered_amount).toBe(20000); // capped
    expect(over.outstanding).toBe(0);
    expect(over.status).toBe("recovered");
    await expect(db.payroll.advances.cancel(adv.id)).rejects.toThrow(/recorded/);

    const adv2 = await db.payroll.advances.create({
      workspace_id: ws, user_id: ME, amount: 5000, currency: "PKR", requested_at: "2026-01-12",
    });
    const cancelled = await db.payroll.advances.cancel(adv2.id);
    expect(cancelled.status).toBe("cancelled");
    const listed = await db.payroll.advances.list(ws);
    expect(listed).toHaveLength(2);
    expect(listed.find((a) => a.id === adv.id)?.outstanding).toBe(0);
  });
});

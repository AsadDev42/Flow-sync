import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import type { LeaveBalance, LeaveRequest, LeaveType } from "../database.types";
import {
  DEFAULT_LEAVE_TYPES,
  isWorkingDay, eachDateKey, computeLeaveDays,
  rangesOverlap, findBlockingOverlap, computeBalances,
  leaveCoversDate, validateLeaveDates,
} from "../leave";

const ME = DEMO_USER.id;
const APPROVER = "usr_sarah_02";
let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }
async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}
function type(partial: Partial<LeaveType>): LeaveType {
  return { id: "t1", workspace_id: "ws", name: "Annual", entitlement_days: 20, paid: true, is_active: true, ...partial } as LeaveType;
}
function req(partial: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: "r1", workspace_id: "ws", user_id: ME, leave_type_id: "t1",
    start_date: "2027-01-04", end_date: "2027-01-08", days_count: 5, status: "approved",
    ...partial,
  } as LeaveRequest;
}
function adj(partial: Partial<LeaveBalance>): LeaveBalance {
  return { id: "a1", workspace_id: "ws", user_id: ME, leave_type_id: "t1", year: 2027, adjustment_days: 0, ...partial } as LeaveBalance;
}

describe("Phase 4f — leave pure logic", () => {
  it("DEFAULT_LEAVE_TYPES has the five spec types", () => {
    expect(DEFAULT_LEAVE_TYPES.map((t) => t.name)).toEqual(["Annual", "Sick", "Casual", "Unpaid", "Work From Home"]);
    const unpaid = DEFAULT_LEAVE_TYPES.find((t) => t.name === "Unpaid")!;
    expect(unpaid.paid).toBe(false); expect(unpaid.entitlement_days).toBeNull();
    const colors = new Set(DEFAULT_LEAVE_TYPES.map((t) => t.color));
    expect(colors.size).toBe(5);
  });
  it("isWorkingDay / eachDateKey", () => {
    expect(isWorkingDay("2027-01-04")).toBe(true); // Mon
    expect(isWorkingDay("2027-01-09")).toBe(false); // Sat
    expect(isWorkingDay("2027-01-10")).toBe(false); // Sun
    expect(eachDateKey("2027-01-30", "2027-02-02")).toEqual(["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"]);
    expect(eachDateKey("2027-02-02", "2027-01-30")).toEqual([]);
  });
  it("computeLeaveDays counts working days across weekends and month boundaries", () => {
    expect(computeLeaveDays("2027-01-04", "2027-01-08")).toBe(5); // Mon–Fri
    expect(computeLeaveDays("2027-01-08", "2027-01-11")).toBe(2); // Fri + Mon, weekend skipped
    expect(computeLeaveDays("2027-01-29", "2027-02-02")).toBe(3); // Fri Jan 29, Mon Feb 1, Tue Feb 2
    expect(computeLeaveDays("2027-01-09", "2027-01-10")).toBe(0); // weekend only
  });
  it("computeLeaveDays half-day cases", () => {
    expect(computeLeaveDays("2027-01-04", "2027-01-04", { halfDayStart: true })).toBe(0.5);
    expect(computeLeaveDays("2027-01-04", "2027-01-04", { halfDayEnd: true })).toBe(0.5);
    expect(computeLeaveDays("2027-01-04", "2027-01-04", { halfDayStart: true, halfDayEnd: true })).toBe(0.5);
    expect(computeLeaveDays("2027-01-04", "2027-01-08", { halfDayStart: true })).toBe(4.5);
    expect(computeLeaveDays("2027-01-04", "2027-01-08", { halfDayStart: true, halfDayEnd: true })).toBe(4);
    expect(computeLeaveDays("2027-01-09", "2027-01-09", { halfDayStart: true })).toBe(0); // Sat half day is still 0
    expect(computeLeaveDays("2027-01-08", "2027-01-11", { halfDayEnd: true })).toBe(1.5); // Fri full + Mon half
  });
  it("rangesOverlap / findBlockingOverlap", () => {
    expect(rangesOverlap("2027-01-04", "2027-01-08", "2027-01-08", "2027-01-12")).toBe(true);
    expect(rangesOverlap("2027-01-04", "2027-01-08", "2027-01-09", "2027-01-12")).toBe(false);
    const list = [
      req({ id: "a", status: "rejected", start_date: "2027-01-05", end_date: "2027-01-06" }),
      req({ id: "b", status: "pending", start_date: "2027-01-06", end_date: "2027-01-07" }),
      req({ id: "c", status: "cancelled", start_date: "2027-01-04", end_date: "2027-01-08" }),
    ];
    expect(findBlockingOverlap(list, "2027-01-04", "2027-01-08")?.id).toBe("b");
    expect(findBlockingOverlap(list, "2027-01-04", "2027-01-08", "b")).toBeUndefined();
    expect(findBlockingOverlap(list, "2027-02-01", "2027-02-02")).toBeUndefined();
  });
  it("validateLeaveDates", () => {
    expect(validateLeaveDates("2027-01-04", "2027-01-08")).toBeNull();
    expect(validateLeaveDates("2027-01-08", "2027-01-04")).toMatch(/before start/);
    expect(validateLeaveDates("2027-13-01", "2027-01-04")).toMatch(/Invalid start/);
    expect(validateLeaveDates("2027-01-04", "not-a-date")).toMatch(/Invalid end/);
    expect(validateLeaveDates("2027-02-30", "2027-03-01")).toMatch(/Invalid start/);
  });
  it("leaveCoversDate only for approved in-range", () => {
    expect(leaveCoversDate(req({}), "2027-01-06")).toBe(true);
    expect(leaveCoversDate(req({}), "2027-01-09")).toBe(false);
    expect(leaveCoversDate(req({ status: "pending" }), "2027-01-06")).toBe(false);
  });
  it("computeBalances — used/pending split, adjustment, remaining", () => {
    const types = [type({})];
    const requests = [
      req({ id: "u1", status: "approved", days_count: 5 }),
      req({ id: "p1", status: "pending", days_count: 3, start_date: "2027-02-01", end_date: "2027-02-03" }),
      req({ id: "x1", status: "rejected", days_count: 9, start_date: "2027-03-01", end_date: "2027-03-09" }),
      req({ id: "o1", status: "approved", days_count: 7, user_id: "someone_else" }),
      req({ id: "y1", status: "approved", days_count: 4, start_date: "2026-06-01", end_date: "2026-06-04" }),
    ];
    const [s] = computeBalances(types, requests, [adj({ adjustment_days: 2 })], ME, 2027);
    expect(s.used).toBe(5); expect(s.pending).toBe(3); expect(s.adjustment).toBe(2);
    expect(s.remaining).toBe(20 + 2 - 5); // pending does NOT reduce remaining
    expect(s.carry_over).toBe(0);
  });
  it("computeBalances — carry-over is capped and needs a capped type", () => {
    const types = [type({ carry_over_days: 5 })];
    const requests = [
      req({ id: "prev", status: "approved", days_count: 8, start_date: "2026-03-02", end_date: "2026-03-11" }),
      req({ id: "cur", status: "approved", days_count: 2 }),
    ];
    const [s] = computeBalances(types, requests, [], ME, 2027);
    // Prev-year remaining before carryover = 20 − 8 = 12 → capped at 5.
    expect(s.carry_over).toBe(5);
    expect(s.remaining).toBe(20 + 5 - 2);
    const [noCap] = computeBalances([type({ carry_over_days: 0 })], requests, [], ME, 2027);
    expect(noCap.carry_over).toBe(0);
  });
  it("computeBalances — null entitlement means remaining null and no carry-over", () => {
    const types = [type({ id: "tu", name: "Unpaid", entitlement_days: null, paid: false, carry_over_days: 5 })];
    const requests = [req({ id: "u", leave_type_id: "tu", status: "approved", days_count: 30 })];
    const [s] = computeBalances(types, requests, [], ME, 2027);
    expect(s.entitlement).toBeNull(); expect(s.remaining).toBeNull(); expect(s.carry_over).toBe(0); expect(s.used).toBe(30);
  });
  it("computeBalances — inactive types are excluded", () => {
    const types = [type({}), type({ id: "t2", name: "Old", is_active: false })];
    expect(computeBalances(types, [], [], ME, 2027)).toHaveLength(1);
  });
});

describe("Phase 4f — leave repos (local backend)", () => {
  beforeEach(() => { localStorage.clear(); });

  it("ensureDefaults creates 5 types and is idempotent", async () => {
    const ws = uniq("ws_defaults");
    const first = await db.leaveTypes.ensureDefaults(ws, ME);
    expect(first).toHaveLength(5);
    expect(first.map((t) => t.name)).toContain("Annual");
    const second = await db.leaveTypes.ensureDefaults(ws, ME);
    expect(second).toHaveLength(5);
    expect(await rows("leave_types", "workspace_id", ws)).toHaveLength(5);
  });

  it("create → pending with computed days_count, enriched, and approver notified", async () => {
    const ws = uniq("ws_create");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    const created = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-08", approver_id: APPROVER, reason: "Trip",
    });
    expect(created.status).toBe("pending");
    expect(created.days_count).toBe(5);
    expect(created.type_name).toBe("Annual");
    expect(created.user_name).toBe("Asad Farooq");
    const notifs = (await rows("notifications", "user_id", APPROVER)).filter((n) => n.workspace_id === ws && n.type === "leave");
    expect(notifs).toHaveLength(1);
    expect(notifs[0].title).toBe("Leave request awaiting approval");
    expect(notifs[0].link).toBe(`/leave?tab=approvals&request=${created.id}&workspace=${ws}`);
  });

  it("create computes half days and rejects weekend-only / reversed ranges", async () => {
    const ws = uniq("ws_half");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const casual = types.find((t) => t.name === "Casual")!;
    const half = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: casual.id,
      start_date: "2027-01-04", end_date: "2027-01-04", half_day_start: true, approver_id: APPROVER,
    });
    expect(half.days_count).toBe(0.5);
    await expect(db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: casual.id,
      start_date: "2027-01-09", end_date: "2027-01-10", approver_id: APPROVER,
    })).rejects.toThrow(/no working days/);
    await expect(db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: casual.id,
      start_date: "2027-02-08", end_date: "2027-02-04", approver_id: APPROVER,
    })).rejects.toThrow(/before start/);
  });

  it("overlapping create throws; non-overlapping succeeds", async () => {
    const ws = uniq("ws_overlap");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-08", approver_id: APPROVER,
    });
    await expect(db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-07", end_date: "2027-01-12", approver_id: APPROVER,
    })).rejects.toThrow(/Overlaps/);
    const ok = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-11", end_date: "2027-01-12", approver_id: APPROVER,
    });
    expect(ok.status).toBe("pending");
  });

  it("approver falls back to the workspace Owner when no approver/manager given", async () => {
    const ws = uniq("ws_fallback");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    await new LocalQueryBuilder("workspace_members").insert([
      { workspace_id: ws, user_id: ME, role: "Member" },
      { workspace_id: ws, user_id: APPROVER, role: "Owner" },
    ]);
    const created = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-05",
    });
    expect(created.approver_id).toBe(APPROVER);
  });

  it("insufficient balance blocks a paid capped type; allowInsufficient overrides", async () => {
    const ws = uniq("ws_balance");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    const big = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-25", approver_id: APPROVER,
    });
    expect(big.days_count).toBe(16);
    await db.leaveRequests.decide(big.id, "approved", { decidedBy: APPROVER });
    // Remaining is now 4; a 5-day request must throw…
    await expect(db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-02-01", end_date: "2027-02-05", approver_id: APPROVER,
    })).rejects.toThrow(/Insufficient leave balance/);
    // …and succeed with the admin override.
    const forced = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-02-01", end_date: "2027-02-05", approver_id: APPROVER,
    }, { allowInsufficient: true });
    expect(forced.status).toBe("pending");
    expect(forced.days_count).toBe(5);
  });

  it("decide approve updates status, records the decision and notifies the requester; re-decide throws", async () => {
    const ws = uniq("ws_decide");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const sick = types.find((t) => t.name === "Sick")!;
    const created = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: sick.id,
      start_date: "2027-01-04", end_date: "2027-01-05", approver_id: APPROVER,
    });
    const decided = await db.leaveRequests.decide(created.id, "approved", { note: "Get well soon", decidedBy: APPROVER });
    expect(decided.status).toBe("approved");
    expect(decided.decided_by).toBe(APPROVER);
    expect(decided.decision_note).toBe("Get well soon");
    expect(decided.decided_at).toBeTruthy();
    const notifs = (await rows("notifications", "user_id", ME)).filter((n) => n.workspace_id === ws && n.type === "leave");
    expect(notifs.find((n) => n.title === "Leave request approved")?.link).toBe(`/leave?tab=my&request=${created.id}&workspace=${ws}`);
    await expect(db.leaveRequests.decide(created.id, "rejected", { decidedBy: APPROVER })).rejects.toThrow(/pending/);
  });

  it("cancel pending works; cancel by another user throws", async () => {
    const ws = uniq("ws_cancel_pending");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    const created = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-05", approver_id: APPROVER,
    });
    await expect(db.leaveRequests.cancel(created.id, APPROVER)).rejects.toThrow(/requester/);
    const cancelled = await db.leaveRequests.cancel(created.id, ME);
    expect(cancelled.status).toBe("cancelled");
  });

  it("cancel approved future request restores the balance; balances reflect approved only", async () => {
    const ws = uniq("ws_cancel_approved");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    const created = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-08", approver_id: APPROVER,
    });
    await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-02-01", end_date: "2027-02-03", approver_id: APPROVER,
    }); // stays pending — must not count as used
    await db.leaveRequests.decide(created.id, "approved", { decidedBy: APPROVER });

    let summaries = await db.leaveBalances.forUser(ws, ME, 2027);
    let annualSummary = summaries.find((s) => s.leave_type_id === annual.id)!;
    expect(annualSummary.used).toBe(5);
    expect(annualSummary.pending).toBe(3);
    expect(annualSummary.remaining).toBe(15);

    await db.leaveRequests.cancel(created.id, ME);
    const cancelNote = (await rows("notifications", "user_id", APPROVER))
      .find((n) => n.workspace_id === ws && n.title === "Leave request cancelled");
    expect(cancelNote?.link).toBe(`/leave?tab=approvals&request=${created.id}&workspace=${ws}`);
    summaries = await db.leaveBalances.forUser(ws, ME, 2027);
    annualSummary = summaries.find((s) => s.leave_type_id === annual.id)!;
    expect(annualSummary.used).toBe(0);
    expect(annualSummary.remaining).toBe(20);
  });

  it("leaveBalances.adjust upserts one row and flows into forUser", async () => {
    const ws = uniq("ws_adjust");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    await db.leaveBalances.adjust(ws, ME, annual.id, 2027, 3, "Extra days", APPROVER);
    const updated = await db.leaveBalances.adjust(ws, ME, annual.id, 2027, 5, "Corrected", APPROVER);
    expect(updated.adjustment_days).toBe(5);
    expect(updated.note).toBe("Corrected");
    expect(await db.leaveBalances.adjustments(ws, ME, 2027)).toHaveLength(1);
    const summaries = await db.leaveBalances.forUser(ws, ME, 2027);
    const s = summaries.find((x) => x.leave_type_id === annual.id)!;
    expect(s.adjustment).toBe(5);
    expect(s.remaining).toBe(25);
  });

  it("list filters by user/status/approver and enriches names", async () => {
    const ws = uniq("ws_list");
    const types = await db.leaveTypes.ensureDefaults(ws, ME);
    const annual = types.find((t) => t.name === "Annual")!;
    const a = await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-01-04", end_date: "2027-01-05", approver_id: APPROVER,
    });
    await db.leaveRequests.create({
      workspace_id: ws, user_id: ME, leave_type_id: annual.id,
      start_date: "2027-02-01", end_date: "2027-02-02", approver_id: APPROVER,
    });
    await db.leaveRequests.decide(a.id, "rejected", { decidedBy: APPROVER });
    expect(await db.leaveRequests.list(ws)).toHaveLength(2);
    expect(await db.leaveRequests.list(ws, { status: "pending" })).toHaveLength(1);
    expect(await db.leaveRequests.list(ws, { status: "rejected" })).toHaveLength(1);
    expect(await db.leaveRequests.list(ws, { approverId: APPROVER })).toHaveLength(2);
    expect(await db.leaveRequests.list(ws, { userId: "nobody" })).toHaveLength(0);
    const [first] = await db.leaveRequests.list(ws, { status: "rejected" });
    expect(first.type_name).toBe("Annual");
    expect(first.approver_name).toBe("Sarah Khan");
  });
});

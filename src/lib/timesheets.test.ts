import { describe, expect, it } from "vitest";
import type { TimeEntry } from "./database.types";
import { createTimesheetService, currentTimesheetRevision, timesheetStatus, type TimesheetMember, type TimesheetRecord, type TimesheetStore } from "./timesheets";

const WS = "sample-workspace", OTHER = "sample-other-workspace";
const EMPLOYEE = "sample-employee", MANAGER = "sample-manager", ADMIN = "sample-unassigned-admin";
const WEEK = "2026-11-30", TZ = "Asia/Karachi";
const CURRENT = new Date("2026-12-08T12:15:00.000Z");

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    id: "sample-time-entry", workspace_id: WS, user_id: EMPLOYEE,
    start_time: "2026-11-29T19:00:00.000Z", end_time: "2026-11-29T20:00:00.000Z",
    paused_seconds: 600, entry_type: "timer",
    description: "Sample handoff", ...overrides,
  } as TimeEntry;
}

function setup() {
  const records = new Map<string, TimesheetRecord>();
  const key = (...parts: string[]) => JSON.stringify(parts);
  const members = new Map<string, TimesheetMember>([
    [key(WS, EMPLOYEE), { active: true, role: "Member", managerId: MANAGER }],
    [key(WS, MANAGER), { active: true, role: "Manager" }],
    [key(WS, ADMIN), { active: true, role: "Admin" }],
    [key(OTHER, MANAGER), { active: true, role: "Manager" }],
  ]);
  const entries = [entry()];
  const store: TimesheetStore = {
    async member(workspaceId, userId) { return members.get(key(workspaceId, userId)) ?? null; },
    async timeEntries() { return entries; },
    async load(workspaceId, employeeId, weekStart) { return records.get(key(workspaceId, employeeId, weekStart)) ?? null; },
    // Deliberately broad fixture tests filtering at the service boundary.
    async listForReviewer() { return [...records.values()]; },
    async compareAndSet(record, expected) {
      const recordKey = key(record.workspaceId, record.employeeId, record.weekStart);
      if ((records.get(recordKey)?.writeVersion ?? null) !== expected) return false;
      records.set(recordKey, structuredClone(record));
      return true;
    },
  };
  return { service: createTimesheetService(store, () => CURRENT), members, entries, records, key };
}

const employee = { workspaceId: WS, actorId: EMPLOYEE, weekStart: WEEK, timeZone: TZ };
const review = { workspaceId: WS, actorId: MANAGER, employeeId: EMPLOYEE, weekStart: WEEK, revision: 1 };

describe("weekly timesheet review domain (fictional identities)", () => {
  it("selects the employee's Monday-to-Monday week and excludes out-of-scope rows", async () => {
    const { service, entries } = setup();
    entries.push(
      entry({ id: "before", start_time: "2026-11-29T18:59:00Z", end_time: "2026-11-29T19:10:00Z", paused_seconds: 0 }),
      entry({ id: "following-week", start_time: "2026-12-06T19:00:00Z", end_time: "2026-12-06T19:10:00Z", paused_seconds: 0 }),
      entry({ id: "another-workspace", workspace_id: OTHER }),
      entry({ id: "another-employee", user_id: MANAGER }),
    );
    const draft = await service.preview(employee);
    expect(draft.period).toEqual({ weekStart: WEEK, weekEnd: "2026-12-07", timeZone: TZ });
    expect(draft.entries.map((row) => [row.id, row.day, row.seconds])).toEqual([["sample-time-entry", WEEK, 3000]]);
    expect(draft.totalSeconds).toBe(3000);
  });

  it("locks submitted entries even if source entries or returned views are later edited", async () => {
    const { service, entries } = setup();
    const submitted = await service.submit(employee);
    expect(timesheetStatus(submitted)).toBe("submitted");
    currentTimesheetRevision(submitted).entries[0].description = "Mutated view";
    entries[0].description = "Mutated source";
    await expect(service.submit(employee)).rejects.toThrow(/already submitted/);
    const queue = await service.pendingFor({ workspaceId: WS, actorId: MANAGER });
    expect(queue).toHaveLength(1);
    expect(currentTimesheetRevision(queue[0]).entries[0].description).toBe("Sample handoff");
    expect(currentTimesheetRevision(queue[0]).totalSeconds).toBe(3000);
  });

  it("shows pending work only to its assigned active reviewer in the same workspace", async () => {
    const { service } = setup();
    await service.submit(employee);
    await expect(service.pendingFor({ workspaceId: WS, actorId: EMPLOYEE })).rejects.toThrow(/cannot review/);
    expect(await service.pendingFor({ workspaceId: WS, actorId: ADMIN })).toEqual([]);
    expect(await service.pendingFor({ workspaceId: OTHER, actorId: MANAGER })).toEqual([]);
    expect(await service.get({ ...review, actorId: ADMIN })).toBeNull();
    expect(await service.get({ ...review, workspaceId: OTHER })).toBeNull();
    await expect(service.decide({ ...review, actorId: ADMIN, decision: "approved" })).rejects.toThrow(/not assigned/);
  });

  it("returns with a reason, keeps the prior snapshot, and approves a new revision", async () => {
    const { service, entries } = setup();
    await service.submit(employee);
    await expect(service.decide({ ...review, decision: "returned", reason: "  " })).rejects.toThrow(/Explain/);
    const returned = await service.decide({ ...review, decision: "returned", reason: "  Explain the handoff. " });
    expect(timesheetStatus(returned)).toBe("returned");
    expect(currentTimesheetRevision(returned).decision).toMatchObject({ by: MANAGER, reason: "Explain the handoff." });
    expect(await service.pendingFor({ workspaceId: WS, actorId: MANAGER })).toEqual([]);
    entries[0].description = "Sample handoff with details";
    expect((await service.preview({ ...employee, timeZone: "UTC" })).period.timeZone).toBe(TZ);
    const next = await service.submit({ ...employee, timeZone: "UTC" });
    expect(next.revisions.map((r) => [r.revision, r.period.timeZone, r.entries[0].description])).toEqual([
      [1, TZ, "Sample handoff"], [2, TZ, "Sample handoff with details"],
    ]);
    await expect(service.decide({ ...review, decision: "approved" })).rejects.toThrow(/revision changed/);
    const approved = await service.decide({ ...review, revision: 2, decision: "approved" });
    expect(timesheetStatus(approved)).toBe("approved");
    expect(approved.revisions[0].decision?.status).toBe("returned");
    await expect(service.submit(employee)).rejects.toThrow(/already submitted or approved/);
  });

  it("cannot assign a submission to itself or an inactive manager", async () => {
    const { service, members, key } = setup();
    members.set(key(WS, EMPLOYEE), { active: true, role: "Manager", managerId: EMPLOYEE });
    await expect(service.submit(employee)).rejects.toThrow(/assign a separate timesheet reviewer/);
    members.set(key(WS, EMPLOYEE), { active: true, role: "Member", managerId: MANAGER });
    members.set(key(WS, MANAGER), { active: false, role: "Manager" });
    await expect(service.submit(employee)).rejects.toThrow(/unavailable in this workspace/);
  });

  it("does not persist invalid, future, active-timer, or empty weeks", async () => {
    const { service, entries, records } = setup();
    await expect(service.submit({ ...employee, weekStart: "2026-12-01" })).rejects.toThrow(/Monday/);
    await expect(service.submit({ ...employee, timeZone: "not/a-zone" })).rejects.toThrow(/valid time zone/);
    await expect(service.submit({ ...employee, weekStart: "2026-12-14" })).rejects.toThrow(/future week/);
    entries[0].end_time = null;
    await expect(service.submit(employee)).rejects.toThrow(/Stop any running or paused timers/);
    entries.length = 0;
    await expect(service.submit(employee)).rejects.toThrow(/No closed entries/);
    expect(records.size).toBe(0);
  });

  it("keeps one snapshot and decision under competing writes", async () => {
    const { service } = setup();
    const writes = await Promise.allSettled([service.submit(employee), service.submit(employee)]);
    expect(writes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const decisions = await Promise.allSettled([
      service.decide({ ...review, decision: "approved" }),
      service.decide({ ...review, decision: "returned", reason: "Add details." }),
    ]);
    expect(decisions.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const saved = await service.get({ ...review, actorId: EMPLOYEE });
    expect(saved?.revisions).toHaveLength(1);
    expect(saved?.writeVersion).toBe(2);
    expect(await service.pendingFor({ workspaceId: WS, actorId: MANAGER })).toEqual([]);
  });
});

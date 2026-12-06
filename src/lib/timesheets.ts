import type { TimeEntry } from "./database.types";
import { entryElapsedSeconds } from "./time";

type DayKey = string;
export type TimesheetDecision = "approved" | "returned";
export type TimesheetStatus = "submitted" | TimesheetDecision;

export interface TimesheetPeriod {
  /** Inclusive Monday date, in the employee’s explicit time zone. */
  weekStart: DayKey;
  /** Exclusive following Monday. */
  weekEnd: DayKey;
  timeZone: string;
}

export type TimesheetEntry = {
  id: string;
  day: DayKey;
  startedAt: string;
  endedAt: string;
  seconds: number;
  description: string | null;
};

export interface TimesheetRevision {
  revision: number;
  reviewerId: string;
  submittedAt: string;
  period: TimesheetPeriod;
  entries: TimesheetEntry[];
  totalSeconds: number;
  decision: { status: TimesheetDecision; by: string; at: string; reason: string | null } | null;
}

export interface TimesheetRecord {
  workspaceId: string;
  employeeId: string;
  weekStart: DayKey;
  /** Incremented on every write, including a decision on the same revision. */
  writeVersion: number;
  revisions: TimesheetRevision[];
}

export interface TimesheetMember {
  role: string;
  active: boolean;
  managerId?: string | null;
}

/**
 * Host adapters own authentication/authorization and durability.
 * In production compareAndSet must be one transactional database write on
 * the unique (workspaceId, employeeId, weekStart) key, not read then write.
 */
export interface TimesheetStore {
  member(workspaceId: string, userId: string): Promise<TimesheetMember | null>;
  timeEntries(workspaceId: string, userId: string): Promise<TimeEntry[]>;
  load(workspaceId: string, employeeId: string, weekStart: DayKey): Promise<TimesheetRecord | null>;
  listForReviewer(workspaceId: string, reviewerId: string): Promise<TimesheetRecord[]>;
  compareAndSet(record: TimesheetRecord, expectedWriteVersion: number | null): Promise<boolean>;
}

const REVIEWER_ROLES = new Set(["Super Admin", "Owner", "Admin", "Manager", "Team Lead"]);

function selectedWeek(weekStart: DayKey, timeZone: string): TimesheetPeriod {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) throw new Error("Choose a calendar week.");
  const monday = new Date(weekStart + "T00:00:00.000Z");
  if (!Number.isFinite(monday.getTime()) || monday.toISOString().slice(0, 10) !== weekStart || monday.getUTCDay() !== 1) {
    throw new Error("Choose the Monday that starts the week.");
  }
  try { localDay(monday, timeZone); } catch { throw new Error("Set a valid time zone before submitting."); }
  monday.setUTCDate(monday.getUTCDate() + 7);
  return { weekStart, weekEnd: monday.toISOString().slice(0, 10), timeZone };
}

function localDay(value: Date, timeZone: string): DayKey {
  const formatter = new Intl.DateTimeFormat("en", { calendar: "gregory", numberingSystem: "latn", timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return dayWithFormatter(value, formatter);
}

function dayWithFormatter(value: Date, formatter: Intl.DateTimeFormat): DayKey {
  const parts = Object.fromEntries(formatter.formatToParts(value).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
}

export function currentTimesheetRevision(record: TimesheetRecord): TimesheetRevision {
  return record.revisions[record.revisions.length - 1];
}

export function timesheetStatus(record: TimesheetRecord): TimesheetStatus {
  return currentTimesheetRevision(record).decision?.status ?? "submitted";
}

function copyRecord(record: TimesheetRecord): TimesheetRecord {
  return {
    ...record,
    revisions: record.revisions.map((revision) => ({
      ...revision,
      period: { ...revision.period },
      entries: revision.entries.map((entry) => ({ ...entry })),
      decision: revision.decision ? { ...revision.decision } : null,
    })),
  };
}

function captureWeek(
  entries: TimeEntry[], period: TimesheetPeriod, workspaceId: string, employeeId: string, now: Date,
): TimesheetEntry[] {
  const formatter = new Intl.DateTimeFormat("en", { calendar: "gregory", numberingSystem: "latn", timeZone: period.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const captured: TimesheetEntry[] = [];
  const ids = new Set<string>();
  for (const entry of entries) {
    // Fail closed even if a repository adapter returns an over-broad list.
    if (entry.workspace_id !== workspaceId || entry.user_id !== employeeId) continue;
    const start = new Date(entry.start_time);
    if (!Number.isFinite(start.getTime())) throw new Error("A time entry has an invalid start. Correct it before submitting.");
    const day = dayWithFormatter(start, formatter);
    if (day < period.weekStart || day >= period.weekEnd) continue;
    if (!entry.end_time) throw new Error("Stop any running or paused timers in this week before submitting.");
    const end = new Date(entry.end_time);
    if (!Number.isFinite(end.getTime()) || end <= start || end > now) {
      throw new Error("A time entry has an invalid end. Correct it before submitting.");
    }
    if (ids.has(entry.id)) throw new Error("This week contains a duplicate entry. Refresh and try again.");
    const seconds = entryElapsedSeconds(entry, now);
    if (!Number.isFinite(seconds) || seconds > Math.floor((end.getTime() - start.getTime()) / 1000)) {
      throw new Error("A time entry has an invalid duration. Correct it before submitting.");
    }
    ids.add(entry.id);
    captured.push({ id: entry.id, day, startedAt: start.toISOString(), endedAt: end.toISOString(), seconds, description: entry.description ?? null });
  }
  return captured.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

/**
 * Trusted host usage only: actorId must be derived from the authenticated
 * session, never from a form field or a sample role-preview control.
 */
export function createTimesheetService(store: TimesheetStore, now = () => new Date()) {
  async function activeMember(workspaceId: string, actorId: string) {
    if (!workspaceId || !actorId) throw new Error("Choose a workspace and sign in.");
    const member = await store.member(workspaceId, actorId);
    if (!member?.active) throw new Error("Timesheets are unavailable in this workspace.");
    return member;
  }

  async function recordFor(workspaceId: string, employeeId: string, weekStart: DayKey) {
    const record = await store.load(workspaceId, employeeId, weekStart);
    return record?.workspaceId === workspaceId && record.employeeId === employeeId && record.weekStart === weekStart
      ? copyRecord(record) : null;
  }

  async function eligibleReviewer(workspaceId: string, reviewerId: string) {
    const member = await activeMember(workspaceId, reviewerId);
    if (!REVIEWER_ROLES.has(member.role)) throw new Error("This person cannot review timesheets.");
    return member;
  }

  return {
    async preview(input: { workspaceId: string; actorId: string; weekStart: DayKey; timeZone: string }) {
      await activeMember(input.workspaceId, input.actorId);
      const saved = await recordFor(input.workspaceId, input.actorId, input.weekStart);
      const period = selectedWeek(input.weekStart, saved ? currentTimesheetRevision(saved).period.timeZone : input.timeZone);
      const entries = captureWeek(await store.timeEntries(input.workspaceId, input.actorId), period, input.workspaceId, input.actorId, now());
      return { period, entries, totalSeconds: entries.reduce((sum, entry) => sum + entry.seconds, 0) };
    },

    async submit(input: { workspaceId: string; actorId: string; weekStart: DayKey; timeZone: string }) {
      const { workspaceId, actorId, weekStart } = input;
      const employee = await activeMember(workspaceId, actorId);
      const previous = await recordFor(workspaceId, actorId, weekStart);
      if (previous && timesheetStatus(previous) !== "returned") {
        throw new Error("This week is already submitted or approved.");
      }
      const reviewBy = employee.managerId;
      if (!reviewBy || reviewBy === actorId) throw new Error("Ask a workspace admin to assign a separate timesheet reviewer.");
      await eligibleReviewer(workspaceId, reviewBy);
      const period = selectedWeek(weekStart, previous ? currentTimesheetRevision(previous).period.timeZone : input.timeZone);
      const currentTime = now();
      if (weekStart > localDay(currentTime, period.timeZone)) throw new Error("You cannot submit a future week.");
      const entries = captureWeek(await store.timeEntries(workspaceId, actorId), period, workspaceId, actorId, currentTime);
      if (!entries.length) throw new Error("No closed entries in this week. Add or finish an entry first.");

      const revision: TimesheetRevision = {
        revision: (previous?.revisions.length ?? 0) + 1,
        reviewerId: reviewBy,
        submittedAt: currentTime.toISOString(),
        period,
        entries,
        totalSeconds: entries.reduce((sum, entry) => sum + entry.seconds, 0),
        decision: null,
      };
      const next: TimesheetRecord = {
        workspaceId, employeeId: actorId, weekStart, writeVersion: (previous?.writeVersion ?? 0) + 1,
        revisions: [...(previous?.revisions ?? []), revision],
      };
      if (!await store.compareAndSet(copyRecord(next), previous?.writeVersion ?? null)) {
        throw new Error("This week changed. Refresh before submitting again.");
      }
      return copyRecord(next);
    },

    async get(input: { workspaceId: string; actorId: string; employeeId: string; weekStart: DayKey }) {
      const member = await activeMember(input.workspaceId, input.actorId);
      const record = await recordFor(input.workspaceId, input.employeeId, input.weekStart);
      if (!record) return null;
      if (record.employeeId === input.actorId) return record;
      const assigned = currentTimesheetRevision(record).reviewerId === input.actorId;
      return assigned && REVIEWER_ROLES.has(member.role) ? record : null;
    },

    async pendingFor(input: { workspaceId: string; actorId: string }) {
      await eligibleReviewer(input.workspaceId, input.actorId);
      const rows = await store.listForReviewer(input.workspaceId, input.actorId);
      return rows.filter((record) =>
        record.workspaceId === input.workspaceId && timesheetStatus(record) === "submitted" &&
        currentTimesheetRevision(record).reviewerId === input.actorId && record.employeeId !== input.actorId,
      ).map(copyRecord).sort((a, b) =>
        currentTimesheetRevision(a).submittedAt.localeCompare(currentTimesheetRevision(b).submittedAt),
      );
    },

    async decide(input: {
      workspaceId: string; actorId: string; employeeId: string; weekStart: DayKey;
      revision: number; decision: TimesheetDecision; reason?: string;
    }) {
      await eligibleReviewer(input.workspaceId, input.actorId);
      const record = await recordFor(input.workspaceId, input.employeeId, input.weekStart);
      if (!record || input.employeeId === input.actorId || currentTimesheetRevision(record).reviewerId !== input.actorId) {
        throw new Error("This timesheet is not assigned to you.");
      }
      const current = currentTimesheetRevision(record);
      if (current.decision || current.revision !== input.revision) {
        throw new Error("This revision changed. Reload it before deciding.");
      }
      if (input.decision !== "approved" && input.decision !== "returned") throw new Error("Choose Approve or Return.");
      const reason = input.reason?.trim() || null;
      if (input.decision === "returned" && !reason) throw new Error("Explain what needs to change before returning.");
      if (reason && reason.length > 500) throw new Error("Keep the review note to 500 characters.");
      current.decision = { status: input.decision, by: input.actorId, at: now().toISOString(), reason };
      const expected = record.writeVersion;
      record.writeVersion += 1;
      if (!await store.compareAndSet(copyRecord(record), expected)) {
        throw new Error("Someone already changed this revision. Reload it before deciding.");
      }
      return copyRecord(record);
    },
  };
}

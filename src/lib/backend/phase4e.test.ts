import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import type { TimeEntry } from "../database.types";
import {
  localDateKey, dayRange, weekRange, monthRange,
  isOpenEntry, isPausedEntry, isRunningEntry,
  entryElapsedSeconds, filterEntriesByRange, sumEntriesSeconds,
  groupEntriesSeconds, dailySeconds, FULL_DAY_SECONDS,
  deriveAttendanceStatus, formatHMS, formatHM,
  entriesToCsv, teamSummaryToCsv,
} from "../time";

const ME = DEMO_USER.id;
let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }
async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}
function entry(partial: Partial<TimeEntry>): TimeEntry {
  return { id: "e1", workspace_id: "ws", user_id: ME, start_time: "2024-01-01T09:00:00.000Z", ...partial } as TimeEntry;
}

describe("Phase 4e — time helpers", () => {
  it("localDateKey / ranges", () => {
    expect(localDateKey(new Date(2024, 0, 5, 23, 59))).toBe("2024-01-05");
    const d = dayRange(new Date(2024, 0, 5, 15)); expect(localDateKey(d.from)).toBe("2024-01-05"); expect(localDateKey(d.to)).toBe("2024-01-06");
    const m = monthRange(new Date(2024, 1, 15)); expect(localDateKey(m.from)).toBe("2024-02-01"); expect(localDateKey(m.to)).toBe("2024-03-01");
  });
  it("weekRange is Monday-start", () => {
    const w = weekRange(new Date(2024, 0, 3)); // Wed
    expect(localDateKey(w.from)).toBe("2024-01-01"); expect(localDateKey(w.to)).toBe("2024-01-08");
    const sun = weekRange(new Date(2024, 0, 7)); expect(localDateKey(sun.from)).toBe("2024-01-01");
    const mon = weekRange(new Date(2024, 0, 1)); expect(localDateKey(mon.from)).toBe("2024-01-01");
  });
  it("open/paused/running predicates", () => {
    expect(isOpenEntry(entry({}))).toBe(true); expect(isRunningEntry(entry({}))).toBe(true); expect(isPausedEntry(entry({}))).toBe(false);
    expect(isPausedEntry(entry({ paused_at: "2024-01-01T10:00:00.000Z" }))).toBe(true);
    expect(isOpenEntry(entry({ end_time: "2024-01-01T10:00:00.000Z" }))).toBe(false);
  });
  it("entryElapsedSeconds — running with fixed now", () => {
    expect(entryElapsedSeconds(entry({ paused_seconds: 600 }), new Date("2024-01-01T11:00:00.000Z"))).toBe(6600);
  });
  it("entryElapsedSeconds — paused excludes paused stretch", () => {
    expect(entryElapsedSeconds(entry({ paused_at: "2024-01-01T10:00:00.000Z", paused_seconds: 0 }), new Date("2024-01-01T12:00:00.000Z"))).toBe(3600);
  });
  it("entryElapsedSeconds — completed with stored duration wins", () => {
    expect(entryElapsedSeconds(entry({ end_time: "2024-01-01T11:00:00.000Z", duration_seconds: 1234 }))).toBe(1234);
  });
  it("entryElapsedSeconds — completed computed (incl. paused tail)", () => {
    expect(entryElapsedSeconds(entry({ end_time: "2024-01-01T11:00:00.000Z", paused_seconds: 600 }))).toBe(6600);
    expect(entryElapsedSeconds(entry({ end_time: "2024-01-01T12:00:00.000Z", paused_at: "2024-01-01T11:00:00.000Z", paused_seconds: 0 }))).toBe(7200);
  });
  it("entryElapsedSeconds — never negative", () => {
    expect(entryElapsedSeconds(entry({ paused_seconds: 999999 }), new Date("2024-01-01T09:30:00.000Z"))).toBe(0);
  });
  it("filter / sum / group / dailySeconds attribution", () => {
    const es = [
      entry({ id: "a", start_time: "2024-01-01T09:00:00.000Z", end_time: "2024-01-01T10:00:00.000Z", project_id: "p1" }),
      entry({ id: "b", start_time: "2024-01-02T09:00:00.000Z", end_time: "2024-01-02T11:00:00.000Z", project_id: "p1" }),
      entry({ id: "c", start_time: "2024-01-02T12:00:00.000Z", end_time: "2024-01-02T12:30:00.000Z", project_id: "p2" }),
    ];
    expect(filterEntriesByRange(es, new Date("2024-01-02T00:00:00.000Z"), new Date("2024-01-03T00:00:00.000Z")).map(e => e.id)).toEqual(["b", "c"]);
    expect(sumEntriesSeconds(es)).toBe(3600 + 7200 + 1800);
    const g = groupEntriesSeconds(es, e => e.project_id ?? "none");
    expect(g[0]).toEqual({ key: "p1", seconds: 10800, count: 2 });
    const daily = dailySeconds(es);
    // Attribution is by local start day; both Jan-02 UTC entries share a local day in test TZ-agnostic check via total
    expect([...daily.values()].reduce((a, b) => a + b, 0)).toBe(12600);
    expect(daily.get(localDateKey(new Date(es[0].start_time)))).toBe(3600);
  });
  it("deriveAttendanceStatus matrix", () => {
    const now = new Date(2024, 0, 3); // Wed
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 6), seconds: 0, hasLog: false, now })).toBe("weekend"); // Sat
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 5), seconds: 0, hasLog: false, now })).toBe("future");
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 1), seconds: 0, hasLog: false, now })).toBe("absent");
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 1), seconds: FULL_DAY_SECONDS, hasLog: false, now })).toBe("full");
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 1), seconds: 3600, hasLog: false, now })).toBe("short");
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 1), seconds: 0, hasLog: true, now })).toBe("short");
    expect(deriveAttendanceStatus({ date: new Date(2024, 0, 3), seconds: 0, hasLog: false, now })).toBe("none");
  });
  it("formatHMS / formatHM", () => {
    expect(formatHMS(5100)).toBe("01:25:00"); expect(formatHMS(90061)).toBe("25:01:01"); expect(formatHMS(0)).toBe("00:00:00");
    expect(formatHM(5100)).toBe("1h 25m"); expect(formatHM(1500)).toBe("25m"); expect(formatHM(0)).toBe("0m");
  });
  it("entriesToCsv escapes commas/quotes/newlines and teamSummaryToCsv formats hours", () => {
    const e = entry({ description: 'a,b "quoted"\nnext', end_time: "2024-01-01T10:00:00.000Z", task_title: "Task, One", project_name: "Proj" });
    const csv = entriesToCsv([e], { userName: () => "Asad" });
    expect(csv.split("\n")[0]).toBe("Date,User,Project,Task,Description,Start,End,Duration,Type");
    expect(csv).toContain('"a,b ""quoted""\nnext"');
    expect(csv).toContain('"Task, One"');
    expect(csv).toContain("01:00:00");
    const team = teamSummaryToCsv([{ name: "Asad", daysPresent: 3, entries: 5, seconds: 5400 }]);
    expect(team).toBe("Member,Days Present,Entries,Total Hours\nAsad,3,5,1.50");
  });
});

describe("Phase 4e — timeEntries repo (local backend)", () => {
  beforeEach(() => { localStorage.clear(); });

  it("start creates an open entry and getRunning returns it on a fresh call", async () => {
    const ws = uniq("ws_start");
    const created = await db.timeEntries.start(ws, ME, {}, "2024-01-01T09:00:00.000Z");
    expect(created.end_time).toBeNull(); expect(created.entry_type).toBe("timer");
    const running = await db.timeEntries.getRunning(ws, ME);
    expect(running?.id).toBe(created.id);
  });
  it("start auto-stops a previous open entry", async () => {
    const ws = uniq("ws_autostop");
    const first = await db.timeEntries.start(ws, ME, {}, "2024-01-01T09:00:00.000Z");
    const second = await db.timeEntries.start(ws, ME, {}, "2024-01-01T11:00:00.000Z");
    const all = await db.timeEntries.list(ws, ME);
    const firstNow = all.find(e => e.id === first.id)!;
    expect(firstNow.end_time).toBe("2024-01-01T11:00:00.000Z"); expect(firstNow.duration_seconds).toBe(7200);
    expect((await db.timeEntries.getRunning(ws, ME))?.id).toBe(second.id);
  });
  it("pause → resume → stop yields exact duration (2.5h)", async () => {
    const ws = uniq("ws_prs");
    const e = await db.timeEntries.start(ws, ME, {}, "2024-01-01T09:00:00.000Z");
    await db.timeEntries.pause(e.id, "2024-01-01T10:00:00.000Z");
    const resumed = await db.timeEntries.resume(e.id, "2024-01-01T10:30:00.000Z");
    expect(resumed.paused_seconds).toBe(1800); expect(resumed.paused_at).toBeNull();
    const stopped = await db.timeEntries.stop(e.id, "2024-01-01T12:00:00.000Z");
    expect(stopped.duration_seconds).toBe(9000); expect(stopped.end_time).toBe("2024-01-01T12:00:00.000Z");
  });
  it("stop while paused excludes the paused tail; pause/resume no-ops are safe", async () => {
    const ws = uniq("ws_paused_stop");
    const e = await db.timeEntries.start(ws, ME, {}, "2024-01-01T09:00:00.000Z");
    const paused = await db.timeEntries.pause(e.id, "2024-01-01T10:00:00.000Z");
    const pausedAgain = await db.timeEntries.pause(e.id, "2024-01-01T10:15:00.000Z");
    expect(pausedAgain.paused_at).toBe(paused.paused_at);
    const stopped = await db.timeEntries.stop(e.id, "2024-01-01T12:00:00.000Z");
    expect(stopped.duration_seconds).toBe(3600);
    const stoppedAgain = await db.timeEntries.stop(e.id, "2024-01-01T13:00:00.000Z");
    expect(stoppedAgain.duration_seconds).toBe(3600);
  });
  it("manual create with start/end computes duration_seconds", async () => {
    const ws = uniq("ws_manual");
    const created = await db.timeEntries.create({ workspace_id: ws, user_id: ME, start_time: "2024-01-01T09:00:00.000Z", end_time: "2024-01-01T11:00:00.000Z", entry_type: "manual" });
    expect(created.duration_seconds).toBe(7200);
  });
  it("legacy sod/eod rows are ignored by list and getRunning", async () => {
    const ws = uniq("ws_legacy");
    await new LocalQueryBuilder("time_entries").insert([{ workspace_id: ws, user_id: ME, type: "sod", start_time: "2024-01-01T09:00:00.000Z", end_time: null }]);
    await new LocalQueryBuilder("time_entries").insert([{ workspace_id: ws, user_id: ME, type: "eod", start_time: "2024-01-01T18:00:00.000Z", end_time: null }]);
    expect(await db.timeEntries.list(ws, ME)).toHaveLength(0);
    expect(await db.timeEntries.getRunning(ws, ME)).toBeNull();
  });
  it("list enrichment returns task_title / project_name", async () => {
    const ws = uniq("ws_enrich");
    const taskId = uniq("task"); const projectId = uniq("proj");
    await new LocalQueryBuilder("tasks").insert([{ id: taskId, workspace_id: ws, title: "My Task" }]);
    await new LocalQueryBuilder("projects").insert([{ id: projectId, workspace_id: ws, name: "My Project" }]);
    await db.timeEntries.create({ workspace_id: ws, user_id: ME, task_id: taskId, project_id: projectId, start_time: "2024-01-01T09:00:00.000Z", end_time: "2024-01-01T10:00:00.000Z" });
    const list = await db.timeEntries.list(ws, ME);
    expect(list).toHaveLength(1); expect(list[0].task_title).toBe("My Task"); expect(list[0].project_name).toBe("My Project");
  });
});

describe("Phase 4e — dailyLogs repo (local backend)", () => {
  beforeEach(() => { localStorage.clear(); });
  it("submitSod then submitEod for same date → one row with both halves", async () => {
    const ws = uniq("ws_logs");
    await db.dailyLogs.submitSod(ws, ME, "2024-01-01", { goals: "G", priorities: "P", blockers: "B" });
    const afterEod = await db.dailyLogs.submitEod(ws, ME, "2024-01-01", { completed: "C", pending: "Pe", challenges: "Ch" });
    expect(afterEod.sod_goals).toBe("G"); expect(afterEod.eod_completed).toBe("C"); expect(afterEod.eod_challenges).toBe("Ch");
    expect(await rows("daily_logs", "workspace_id", ws)).toHaveLength(1);
    const listed = await db.dailyLogs.list(ws, ME); expect(listed).toHaveLength(1);
  });
  it("submitSod twice → still one row, fields updated", async () => {
    const ws = uniq("ws_logs2");
    await db.dailyLogs.submitSod(ws, ME, "2024-01-01", { goals: "G1", priorities: "P1", blockers: "" });
    const second = await db.dailyLogs.submitSod(ws, ME, "2024-01-01", { goals: "G2", priorities: "P2", blockers: "B2" });
    expect(second.sod_goals).toBe("G2");
    expect(await rows("daily_logs", "workspace_id", ws)).toHaveLength(1);
  });
  it("get returns null for another date", async () => {
    const ws = uniq("ws_logs3");
    await db.dailyLogs.submitSod(ws, ME, "2024-01-01", { goals: "G", priorities: "P", blockers: "" });
    expect(await db.dailyLogs.get(ws, ME, "2024-01-02")).toBeNull();
    expect((await db.dailyLogs.get(ws, ME, "2024-01-01"))?.sod_goals).toBe("G");
  });
});

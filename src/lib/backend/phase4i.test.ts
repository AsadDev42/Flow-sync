import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { db } from "../db";
import { DEMO_USER } from "./localData";
import {
  answerQuestion, buildWorkspaceSnapshot, parseModelAction, type WorkspaceSnapshot,
} from "../aiAssistant";
import type { Task, LeaveRequest, TimeEntry, CalendarEvent } from "../database.types";

const ME = DEMO_USER.id;
// Wednesday 7 January 2026, 10:00 local — a fixed "now" for every answer.
const NOW = new Date(2026, 0, 7, 10, 0, 0);

let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }

function task(partial: Partial<Task>): Task {
  return {
    id: uniq("task"), project_id: "proj_1", title: "Task", status: "To Do",
    projects: { name: "Website Redesign" },
    ...partial,
  } as Task;
}

function leave(partial: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: uniq("leave"), workspace_id: "ws", user_id: "usr_sarah_02", leave_type_id: "lt1",
    start_date: "2026-01-07", end_date: "2026-01-07", days_count: 1, status: "approved",
    user_name: "Sarah Chen", type_name: "Annual Leave",
    ...partial,
  } as LeaveRequest;
}

function emptySnap(): WorkspaceSnapshot {
  return {
    tasks: [], projects: [], approvedLeave: [], myLeave: [], myBalances: [],
    pendingApprovalsForMe: [], myEntries: [], meetings: [], myReminders: [], unavailable: [],
  };
}

describe("Phase 4i — local demo responder (pure, data-grounded)", () => {
  it("overdue: lists open tasks past due, excludes Done and future tasks", () => {
    const snap = emptySnap();
    snap.tasks = [
      task({ title: "Fix login redirect", status: "In Progress", due_date: "2026-01-05" }),
      task({ title: "Old finished item", status: "Done", due_date: "2026-01-02" }),
      task({ title: "Future item", status: "To Do", due_date: "2026-01-20" }),
    ];
    const r = answerQuestion("Show overdue tasks", snap, ME, NOW);
    expect(r.source).toBe("local-data");
    expect(r.text).toContain("Overdue tasks (1)");
    expect(r.text).toContain("Fix login redirect");
    expect(r.text).not.toContain("Old finished item");
    expect(r.text).not.toContain("Future item");
  });

  it("understands an ordinary personal task question without listing teammates’ tasks", () => {
    const snap = emptySnap();
    snap.tasks = [
      task({ title: "My open task", assignee_id: ME }),
      task({ title: "A teammate's task", assignee_id: "teammate" }),
    ];
    const result = answerQuestion("What tasks do I have?", snap, ME, NOW);
    expect(result.text).toContain("My open task");
    expect(result.text).not.toContain("A teammate's task");
  });

  it("routes a meeting time question to the calendar, not time tracking", () => {
    const result = answerQuestion("What time is my next meeting?", emptySnap(), ME, NOW);
    expect(result.text).toContain("No upcoming meetings");
    expect(result.text).not.toContain("tracked");
  });

  it("due today / due this week use real due dates (week ends Sunday)", () => {
    const snap = emptySnap();
    snap.tasks = [
      task({ title: "Due today item", due_date: "2026-01-07" }),
      task({ title: "Due sunday item", due_date: "2026-01-11" }),
      task({ title: "Due next monday item", due_date: "2026-01-12" }),
    ];
    const today = answerQuestion("Which tasks are due today?", snap, ME, NOW);
    expect(today.text).toContain("Due today (1)");
    expect(today.text).toContain("Due today item");
    const week = answerQuestion("What's due this week?", snap, ME, NOW);
    expect(week.text).toContain("Due this week (2)");
    expect(week.text).not.toContain("next monday");
  });

  it("who's on leave: only approved leave overlapping the asked range", () => {
    const snap = emptySnap();
    // The snapshot contract: approvedLeave is pre-filtered to status=approved
    // by the builder (db.leaveRequests.list with a status filter).
    snap.approvedLeave = [
      leave({ user_name: "Sarah Chen", start_date: "2026-01-06", end_date: "2026-01-08", days_count: 3 }),
      leave({ user_name: "Tom Reed", start_date: "2026-02-02", end_date: "2026-02-03", days_count: 2 }),
    ];
    const r = answerQuestion("Who is on leave today?", snap, ME, NOW);
    expect(r.text).toContain("On leave today (1)");
    expect(r.text).toContain("Sarah Chen");
    expect(r.text).not.toContain("Tom Reed");
  });

  it("leave balance comes from the computed summaries, incl. no-cap types", () => {
    const snap = emptySnap();
    snap.myBalances = [
      { leave_type_id: "lt1", type_name: "Annual Leave", paid: true, entitlement: 20, carry_over: 0, adjustment: 0, used: 8, pending: 2, remaining: 12, year: 2026 },
      { leave_type_id: "lt2", type_name: "Unpaid Leave", paid: false, entitlement: null, carry_over: 0, adjustment: 0, used: 1, pending: 0, remaining: null, year: 2026 },
    ];
    const r = answerQuestion("What is my leave balance?", snap, ME, NOW);
    expect(r.text).toContain("Annual Leave: 12 of 20 days remaining (8 used, 2 pending)");
    expect(r.text).toContain("Unpaid Leave: no fixed cap");
  });

  it("time tracked this week sums real entries via the time helpers", () => {
    const snap = emptySnap();
    const entry = (day: number, seconds: number): TimeEntry => ({
      id: uniq("te"), workspace_id: "ws", user_id: ME,
      start_time: new Date(2026, 0, day, 9).toISOString(),
      end_time: new Date(2026, 0, day, 11).toISOString(),
      duration_seconds: seconds,
    } as TimeEntry);
    snap.myEntries = [entry(5, 7200), entry(7, 3600), entry(12, 36000)]; // Mon + Wed in-week; next Mon out
    const r = answerQuestion("How much time did I track this week?", snap, ME, NOW);
    expect(r.text).toContain("3h 0m");
    expect(r.text).toContain("across 2 entries");
  });

  it("meetings today lists real calendar events with times", () => {
    const snap = emptySnap();
    snap.meetings = [{
      id: "ev1", workspace_id: "ws", title: "Design review",
      start_time: new Date(2026, 0, 7, 14, 30).toISOString(),
    } as CalendarEvent];
    const r = answerQuestion("What meetings do I have today?", snap, ME, NOW);
    expect(r.text).toContain("Meetings today (1)");
    expect(r.text).toContain("Design review");
  });

  it("daily summary composes overdue, meetings, leave and approvals", () => {
    const snap = emptySnap();
    snap.tasks = [task({ title: "Fix login redirect", status: "In Progress", due_date: "2026-01-05" })];
    snap.approvedLeave = [leave({})];
    snap.pendingApprovalsForMe = [leave({ user_id: "usr_tom_03", user_name: "Tom Reed", status: "pending" })];
    const r = answerQuestion("What needs my attention today?", snap, ME, NOW);
    expect(r.text).toContain("Overdue tasks (1)");
    expect(r.text).toContain("On leave today (1)");
    expect(r.text).toContain("waiting for your decision: 1");
  });

  it("create-task command proposes an action instead of executing it", () => {
    const r = answerQuestion("Create a task: Book the venue", emptySnap(), ME, NOW);
    expect(r.action).toEqual({ action: "create_task", payload: { title: "Book the venue" } });
    expect(r.text).toContain("confirm");
  });

  it("remind-me command parses tomorrow / weekday due dates", () => {
    const tomorrow = answerQuestion("Remind me to pay the hosting bill tomorrow", emptySnap(), ME, NOW);
    expect(tomorrow.action?.action).toBe("create_reminder");
    expect(tomorrow.action?.payload.title).toBe("Pay the hosting bill");
    expect(tomorrow.action?.payload.due_date).toBe("2026-01-08");
    const friday = answerQuestion("Remind me to call the client on friday", emptySnap(), ME, NOW);
    expect(friday.action?.payload.due_date).toBe("2026-01-09"); // Wed 7 Jan → Fri 9 Jan
  });

  it("unanswerable questions get the honest demo fallback — no invented prose", () => {
    const r = answerQuestion("Write a poem about the moon", emptySnap(), ME, NOW);
    expect(r.source).toBe("local-data");
    expect(r.text).toContain("can't answer that one from workspace data");
    expect(r.text).toContain("no AI model is connected yet");
    expect(r.action).toBeUndefined();
  });

  it("payroll questions are never answered with salary data", () => {
    const r = answerQuestion("What is Sarah's salary?", emptySnap(), ME, NOW);
    expect(r.text).toContain("can't answer that one from workspace data");
    expect(r.text).not.toMatch(/\$|PKR|salary is/i);
  });
});

describe("Assistant snapshot availability", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["tasks", "Show overdue tasks", "Tasks"],
    ["projects", "Are any projects late?", "Projects"],
    ["myBalances", "What is my leave balance?", "Your leave balances"],
    ["myLeave", "List my leave requests", "Your leave requests"],
    ["approvedLeave", "Who is on leave today?", "Approved leave"],
    ["pendingApprovalsForMe", "Any pending leave approvals?", "Leave approvals"],
    ["myEntries", "How much time did I track?", "Your time entries"],
    ["meetings", "What meetings are on the calendar today?", "Calendar"],
    ["myReminders", "List my reminders", "Your reminders"],
  ] as const)("distinguishes unavailable %s from empty", (source, question, label) => {
    const unavailable = answerQuestion(question, { ...emptySnap(), unavailable: [source] }, ME, NOW);
    const empty = answerQuestion(question, emptySnap(), ME, NOW);
    expect(unavailable.text).toContain(`Couldn’t load ${label}`);
    expect(empty.text).not.toContain("Couldn’t load");
    expect(unavailable.action).toBeUndefined();
  });

  it("lists checked results and names unavailable sources without making zero claims", () => {
    const snap = { ...emptySnap(), unavailable: ["tasks", "myEntries"] as const };
    snap.meetings = [{ id: "ev1", workspace_id: "ws", title: "Design review", start_time: new Date(2026, 0, 7, 14, 30).toISOString() } as CalendarEvent];
    const reply = answerQuestion("What needs my attention today?", snap, ME, NOW).text;
    expect(reply).toContain("summary is incomplete");
    expect(reply).toContain("Meetings today (1)");
    expect(reply).toContain("Design review");
    expect(reply).toContain("Couldn’t load: Tasks, Your time entries");
    expect(reply).not.toContain("No overdue tasks");
    expect(reply).not.toContain("Time you've tracked today");
  });

  it("marks rejected and non-array repository results while preserving successful empty reads", async () => {
    vi.spyOn(db.tasks, "listWorkspaceTasks").mockRejectedValueOnce(new Error("server details must stay private"));
    vi.spyOn(db.calendar, "list").mockResolvedValueOnce(null);
    vi.spyOn(db.projects, "list").mockResolvedValueOnce([]);
    const snap = await buildWorkspaceSnapshot("ws_assistant_availability", ME);
    expect(snap.unavailable).toEqual(expect.arrayContaining(["tasks", "meetings"]));
    expect(snap.unavailable).not.toContain("projects");
    expect(answerQuestion("Show overdue tasks", snap, ME, NOW).text).not.toContain("server details");
  });

  it("does not ask personal repositories for an unspecified user", async () => {
    const time = vi.spyOn(db.timeEntries, "list");
    const balances = vi.spyOn(db.leaveBalances, "forUser");
    const reminders = vi.spyOn(db.reminders, "list");
    const leaveRead = vi.spyOn(db.leaveRequests, "list");
    const snap = await buildWorkspaceSnapshot("ws_assistant_availability", "");
    expect(time).not.toHaveBeenCalled();
    expect(balances).not.toHaveBeenCalled();
    expect(reminders).not.toHaveBeenCalled();
    expect(leaveRead.mock.calls).toEqual([["ws_assistant_availability", { status: "approved" }]]);
    expect(snap.unavailable).toEqual(expect.arrayContaining(["myLeave", "myBalances", "pendingApprovalsForMe", "myEntries", "myReminders"]));
  });
});

describe("Phase 4i — parseModelAction", () => {
  it("extracts a valid action block and strips it from the text", () => {
    const raw = "Sure, I'll set that up.\n```json\n{\"action\": \"create_task\", \"payload\": {\"title\": \"X\"}}\n```";
    const { text, action } = parseModelAction(raw);
    expect(text).toBe("Sure, I'll set that up.");
    expect(action).toEqual({ action: "create_task", payload: { title: "X" } });
  });

  it("leaves malformed or non-action JSON untouched", () => {
    const bad = "Answer\n```json\n{not json}\n```";
    expect(parseModelAction(bad)).toEqual({ text: bad });
    const other = "Answer\n```json\n{\"foo\": 1}\n```";
    expect(parseModelAction(other).action).toBeUndefined();
    expect(parseModelAction("plain text")).toEqual({ text: "plain text" });
  });
});

describe("Phase 4i — conversation persistence (db.ai repo, local backend)", () => {
  const WS = uniq("ws_ai");
  let conversationId = "";

  beforeEach(async () => {
    const conv = await db.ai.createConversation({ workspace_id: WS, user_id: ME, title: "Test chat" });
    conversationId = conv.id;
  });

  it("creates a conversation with an updated_at stamp and lists it per user+workspace", async () => {
    const mine = await db.ai.listConversations(ME, WS);
    expect(mine.some((c) => c.id === conversationId)).toBe(true);
    const stamped = mine.find((c) => c.id === conversationId);
    expect(stamped?.updated_at).toBeTruthy();
    const otherWs = await db.ai.listConversations(ME, uniq("ws_other"));
    expect(otherWs.some((c) => c.id === conversationId)).toBe(false);
  });

  it("persists messages in order, with the denormalized owner id rules require", async () => {
    await db.ai.addMessage({ conversation_id: conversationId, user_id: ME, role: "user", content: "Show overdue tasks" });
    await db.ai.addMessage({ conversation_id: conversationId, user_id: ME, role: "assistant", content: "Overdue tasks (0)" });
    const messages = await db.ai.listMessages(conversationId);
    expect(messages.map((m) => m.content)).toEqual(["Show overdue tasks", "Overdue tasks (0)"]);
    expect(messages.every((m) => m.user_id === ME)).toBe(true);
  });

  it("rename goes through updateConversation; delete cascades to messages", async () => {
    await db.ai.addMessage({ conversation_id: conversationId, user_id: ME, role: "user", content: "hi" });
    const renamed = await db.ai.updateConversation(conversationId, { title: "Renamed" });
    expect(renamed.title).toBe("Renamed");
    await db.ai.deleteConversation(conversationId);
    expect(await db.ai.listMessages(conversationId)).toEqual([]);
    const mine = await db.ai.listConversations(ME, WS);
    expect(mine.some((c) => c.id === conversationId)).toBe(false);
  });
});

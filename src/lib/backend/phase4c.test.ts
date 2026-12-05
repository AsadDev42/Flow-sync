import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import { nextDueDate, occurrenceStarts } from "../recurrence";

/**
 * Phase 4c backend tests (LOCAL demo backend): recurrence helpers
 * (nextDueDate, occurrenceStarts) and the db.reminders repository —
 * create with schedules, normalised list, snooze, recurring complete
 * (next occurrence + shifted schedules), delete. Each test uses a unique
 * workspace id so the shared local store cannot leak rows between tests.
 */

const ME = DEMO_USER.id; // usr_asad_01
const SARAH = "usr_sarah_02";

let seq = 0;
function uniq(prefix: string) {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq}`;
}

async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}

describe("Phase 4c — nextDueDate", () => {
  it("advances Daily and Weekly", () => {
    expect(nextDueDate("2026-01-15", "Daily")).toBe("2026-01-16");
    expect(nextDueDate("2026-01-31", "Daily")).toBe("2026-02-01");
    expect(nextDueDate("2026-12-31", "Daily")).toBe("2027-01-01");
    expect(nextDueDate("2026-01-15", "Weekly")).toBe("2026-01-22");
    expect(nextDueDate("2026-12-28", "Weekly")).toBe("2027-01-04");
  });

  it("advances Monthly with month-end clamping", () => {
    expect(nextDueDate("2026-01-15", "Monthly")).toBe("2026-02-15");
    expect(nextDueDate("2026-01-31", "Monthly")).toBe("2026-02-28"); // non-leap Feb
    expect(nextDueDate("2028-01-31", "Monthly")).toBe("2028-02-29"); // leap Feb
    expect(nextDueDate("2026-03-31", "Monthly")).toBe("2026-04-30");
    expect(nextDueDate("2026-12-15", "Monthly")).toBe("2027-01-15");
  });

  it("advances Yearly, clamping Feb 29 to Feb 28", () => {
    expect(nextDueDate("2026-06-10", "Yearly")).toBe("2027-06-10");
    expect(nextDueDate("2028-02-29", "Yearly")).toBe("2029-02-28");
  });

  it("returns the input unchanged for None / unknown / unparseable", () => {
    expect(nextDueDate("2026-01-15", "None")).toBe("2026-01-15");
    expect(nextDueDate("2026-01-15", "Fortnightly")).toBe("2026-01-15");
    expect(nextDueDate("not-a-date", "Daily")).toBe("not-a-date");
  });
});

describe("Phase 4c — occurrenceStarts", () => {
  const rangeStart = new Date("2026-01-01T00:00:00");
  const rangeEnd = new Date("2026-01-31T23:59:59");

  it("non-recurring: [start] inside the range, [] outside", () => {
    const inside = occurrenceStarts({ start_time: "2026-01-10T09:00:00" }, rangeStart, rangeEnd);
    expect(inside).toHaveLength(1);
    expect(inside[0].getDate()).toBe(10);
    expect(inside[0].getHours()).toBe(9);

    expect(occurrenceStarts({ start_time: "2026-03-10T09:00:00" }, rangeStart, rangeEnd)).toEqual([]);
    // is_recurring without a known freq behaves as non-recurring
    expect(
      occurrenceStarts({ start_time: "2026-01-10T09:00:00", is_recurring: true, recurrence: null }, rangeStart, rangeEnd)
    ).toHaveLength(1);
  });

  it("weekly expansion yields every in-range occurrence, preserving time-of-day", () => {
    const starts = occurrenceStarts(
      { start_time: "2025-12-29T14:30:00", is_recurring: true, recurrence: { freq: "weekly" } },
      rangeStart,
      rangeEnd
    );
    expect(starts.map((d) => d.getDate())).toEqual([5, 12, 19, 26]);
    for (const d of starts) {
      expect(d.getHours()).toBe(14);
      expect(d.getMinutes()).toBe(30);
    }
  });

  it("daily expansion is capped at 400 occurrences", () => {
    const starts = occurrenceStarts(
      { start_time: "2026-01-01T08:00:00", is_recurring: true, recurrence: { freq: "daily" } },
      new Date("2026-01-01T00:00:00"),
      new Date("2028-12-31T23:59:59")
    );
    expect(starts).toHaveLength(400);
  });

  it("monthly expansion clamps to month-end", () => {
    const starts = occurrenceStarts(
      { start_time: "2026-01-31T10:00:00", is_recurring: true, recurrence: { freq: "monthly" } },
      new Date("2026-01-01T00:00:00"),
      new Date("2026-04-30T23:59:59")
    );
    expect(starts.map((d) => `${d.getMonth() + 1}/${d.getDate()}`)).toEqual(["1/31", "2/28", "3/31", "4/30"]);
  });
});

describe("Phase 4c — db.reminders (local backend)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("create with a schedule → list shows it with schedules attached; assignee gets a notification", async () => {
    const ws = uniq("ws_rem");
    const created = await db.reminders.create(
      {
        workspace_id: ws,
        user_id: SARAH, // created for someone else → notification linkage
        title: "Call the client",
        due_date: "2026-02-10",
        due_time: "09:30:00",
        status: "Upcoming",
        repeat_type: "None",
        priority: "High",
      },
      [{ schedule_type: "15 minutes before", notify_at: "2026-02-10T09:15:00.000Z", is_notified: false }]
    );
    expect(created.id).toBeTruthy();
    expect(created.schedules).toHaveLength(1);
    expect(created.schedules![0].reminder_id).toBe(created.id);
    expect(created.schedules![0].workspace_id).toBe(ws);
    expect(created.schedules![0].user_id).toBe(SARAH);

    const list = await db.reminders.list(ws, SARAH);
    const found = list.find((r: any) => r.id === created.id);
    expect(found).toBeTruthy();
    expect(found!.due_date).toBe("2026-02-10");
    expect(found!.schedules).toHaveLength(1);
    expect(found!.schedules![0].schedule_type).toBe("15 minutes before");

    const notifications = await rows("notifications", "user_id", SARAH);
    const note = notifications.find((n: any) => n.type === "reminder" && n.workspace_id === ws);
    expect(note).toBeTruthy();
    expect(note.link).toBe("/reminders");
  });

  it("list normalises a legacy ISO-timestamp due_date into due_date + due_time", async () => {
    const ws = uniq("ws_legacy");
    const { data: inserted } = await new LocalQueryBuilder("reminders").insert([{
      workspace_id: ws,
      user_id: ME,
      title: "Legacy row",
      due_date: "2026-03-05T07:45:30.000Z",
      status: "Upcoming",
      repeat_type: "None",
    }]).select();
    const legacyId = inserted[0].id;

    const list = await db.reminders.list(ws, ME);
    const found = list.find((r: any) => r.id === legacyId);
    expect(found).toBeTruthy();
    expect(found!.due_date).toBe("2026-03-05");
    expect(found!.due_time).toBe("07:45:30");
    expect(found!.schedules).toEqual([]);
  });

  it("update replaces schedules when given, keeps them when omitted", async () => {
    const ws = uniq("ws_upd");
    const created = await db.reminders.create(
      { workspace_id: ws, user_id: ME, title: "Updatable", due_date: "2026-02-01", status: "Upcoming", repeat_type: "None" },
      [{ schedule_type: "At exact time", notify_at: "2026-02-01T09:00:00.000Z", is_notified: false }]
    );

    const renamed = await db.reminders.update(created.id, { title: "Renamed" });
    expect(renamed.title).toBe("Renamed");
    expect(renamed.schedules).toHaveLength(1);

    const rescheduled = await db.reminders.update(created.id, { title: "Renamed again" }, [
      { schedule_type: "1 hour before", notify_at: "2026-02-01T08:00:00.000Z", is_notified: false },
      { schedule_type: "At exact time", notify_at: "2026-02-01T09:00:00.000Z", is_notified: false },
    ]);
    expect(rescheduled.schedules).toHaveLength(2);
    expect(rescheduled.schedules!.map((s: any) => s.schedule_type).sort()).toEqual(["1 hour before", "At exact time"]);

    const stored = await rows("reminder_schedules", "reminder_id", created.id);
    expect(stored).toHaveLength(2);
  });

  it("snooze → complete on a Weekly reminder creates the next occurrence with shifted schedule → delete removes both", async () => {
    const ws = uniq("ws_cycle");
    const created = await db.reminders.create(
      {
        workspace_id: ws,
        user_id: ME,
        title: "Weekly review",
        due_date: "2026-02-06", // a Friday
        due_time: "10:00:00",
        status: "Upcoming",
        repeat_type: "Weekly",
      },
      [{ schedule_type: "At exact time", notify_at: "2026-02-06T10:00:00.000Z", is_notified: false }]
    );

    const snoozed = await db.reminders.snooze(created.id, "2026-02-06T18:00:00.000Z");
    expect(snoozed.status).toBe("Snoozed");
    expect(snoozed.snoozed_until).toBe("2026-02-06T18:00:00.000Z");

    const { completed, next } = await db.reminders.complete(created.id);
    expect(completed.id).toBe(created.id);
    expect(completed.status).toBe("Completed");

    expect(next).toBeTruthy();
    expect(next!.id).not.toBe(created.id);
    expect(next!.title).toBe("Weekly review");
    expect(next!.due_date).toBe("2026-02-13"); // +7 days
    expect(next!.due_time).toBe("10:00:00");
    expect(next!.status).toBe("Upcoming");
    expect(next!.snoozed_until).toBeNull();
    expect(next!.schedules).toHaveLength(1);
    expect(next!.schedules![0].notify_at).toBe("2026-02-13T10:00:00.000Z"); // shifted by the same 7 days
    expect(next!.schedules![0].is_notified).toBe(false);

    // markScheduleNotified flips the flag
    const schedId = next!.schedules![0].id;
    await db.reminders.markScheduleNotified(schedId);
    const storedSchedules = await rows("reminder_schedules", "id", schedId);
    expect(storedSchedules[0].is_notified).toBe(true);

    // delete removes the reminder AND its schedules
    await db.reminders.delete(next!.id);
    expect(await rows("reminders", "id", next!.id)).toHaveLength(0);
    expect(await rows("reminder_schedules", "reminder_id", next!.id)).toHaveLength(0);

    const list = await db.reminders.list(ws, ME);
    expect(list.some((r: any) => r.id === next!.id)).toBe(false);
    expect(list.some((r: any) => r.id === created.id && r.status === "Completed")).toBe(true);
  });

  it("complete on a non-recurring reminder returns no next occurrence", async () => {
    const ws = uniq("ws_once");
    const created = await db.reminders.create({
      workspace_id: ws,
      user_id: ME,
      title: "One-off",
      due_date: "2026-02-01",
      status: "Upcoming",
      repeat_type: "None",
    });
    const { completed, next } = await db.reminders.complete(created.id);
    expect(completed.status).toBe("Completed");
    expect(next).toBeUndefined();
  });
});

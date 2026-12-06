import { describe, expect, it } from "vitest";
import { calendarEventStart, calendarReminderDelay } from "./calendarTime";

describe("calendar form time", () => {
  it("keeps midnight and uses local day without modifying the selected date", () => {
    const date = new Date(2030, 3, 6, 12);
    const start = calendarEventStart(date, "00:30");
    expect(start?.getDate()).toBe(date.getDate());
    expect(start?.getHours()).toBe(0);
    expect(start?.getMinutes()).toBe(30);
    expect(date.getHours()).toBe(12);
  });

  it("rejects empty, invalid and out-of-range inputs", () => {
    const date = new Date(2030, 3, 6, 12);
    expect(calendarEventStart(undefined, "10:00")).toBeNull();
    expect(calendarEventStart(new Date(NaN), "10:00")).toBeNull();
    expect(calendarEventStart(date, "")).toBeNull();
    expect(calendarEventStart(date, "24:00")).toBeNull();
    expect(calendarEventStart(date, "20:60")).toBeNull();
  });

  it("bypasses far-future and passed reminder times without overflowing timeout", () => {
    const now = Date.UTC(2030, 3, 1);
    const offset = 15 * 60_000;
    expect(calendarReminderDelay(new Date(now + 45 * 864e5), offset, now)).toBeNull();
    expect(calendarReminderDelay(new Date(now + offset), offset, now)).toBeNull();
    expect(calendarReminderDelay(new Date(now + offset + 60_000), offset, now)).toBe(60_000);
  });
});

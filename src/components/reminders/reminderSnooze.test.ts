import { describe, expect, it } from "vitest";
import { reminderSnoozeUntil } from "./reminderUtils";

describe("reminder snooze presets", () => {
  it("delays by exactly one hour", () => {
    const now = new Date(2026, 11, 31, 23, 40);
    expect(reminderSnoozeUntil("hour", now).getTime() - now.getTime()).toBe(3_600_000);
  });

  it("uses local tomorrow at 9 AM, including a year boundary", () => {
    const now = new Date(2026, 11, 31, 23, 40);
    expect(reminderSnoozeUntil("tomorrow", now)).toEqual(new Date(2027, 0, 1, 9, 0));
  });
});

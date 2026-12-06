import { describe, expect, it } from "vitest";
import type { TimeEntry } from "@/lib/database.types";
import { editedEntryDuration } from "./time";

const stopped = {
  start_time: "2026-08-01T23:30:00.000Z",
  end_time: "2026-08-02T01:00:00.000Z",
  paused_seconds: 600,
  duration_seconds: 4800,
} as TimeEntry;

describe("time entry edits", () => {
  it("preserves recorded seconds when timestamps do not change", () => {
    expect(editedEntryDuration(stopped, stopped)).toBe(4800);
  });
  it("recomputes overnight edits while preserving paused time", () => {
    expect(editedEntryDuration(stopped, { ...stopped, end_time: "2026-08-02T02:00:00.000Z" })).toBe(8400);
  });
});

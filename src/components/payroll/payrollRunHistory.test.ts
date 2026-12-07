import { describe, expect, it } from "vitest";
import type { PayrollRun } from "@/lib/database.types";
import { emptyRunFilters, filterRunHistory, runHistoryYears } from "./payrollRunHistory";

const run = (id: string, period_start: string, status: PayrollRun["status"], created_at?: string) => ({
  id, period_start, status, created_at,
}) as PayrollRun;
const data = [
  run("a", "2025-12-01", "paid"),
  run("b", "2026-01-01", "finalised"),
  run("c", "2026-12-01", "draft"),
  run("d", "2025-12-01", "paid", "2026-01-02T09:00:00Z"),
];

describe("payroll run history", () => {
  it("lists periods in descending order and sorts ties by creation date", () => {
    expect(runHistoryYears(data)).toEqual(["2026", "2025"]);
    expect(filterRunHistory(data, emptyRunFilters).matches.map(({ id }) => id)).toEqual(["c", "b", "d", "a"]);
    expect(data[0].id).toBe("a");
  });
  it("combines month, year and status and counts only visible results", () => {
    const { counts, matches } = filterRunHistory(data, { year: "2025", month: "12", status: "paid" });
    expect(matches.map(({ id }) => id)).toEqual(["d", "a"]);
    expect(counts).toEqual({ draft: 0, finalised: 0, paid: 2 });
    expect(filterRunHistory(data, { year: "2026", month: "12", status: "paid" }).matches).toEqual([]);
  });
  it("allows filtering across years by month and ignores malformed dates only for period filters", () => {
    const rows = [...data, run("unknown", "Unrecorded", "draft")];
    expect(runHistoryYears(rows)).toEqual(["2026", "2025"]);
    expect(filterRunHistory(rows, { ...emptyRunFilters, month: "12" }).matches.map(({ id }) => id)).toEqual(["c", "d", "a"]);
    expect(filterRunHistory(rows, emptyRunFilters).counts.draft).toBe(2);
  });
});

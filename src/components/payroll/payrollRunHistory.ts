import type { PayrollRun } from "@/lib/database.types";

export type RunStatus = PayrollRun["status"];
export type RunFilters = { year: string; month: string; status: string };
export const emptyRunFilters: RunFilters = { year: "", month: "", status: "" };
export const runHistoryPageSize = 25;

const periodPattern = /^(\d{4})-(0[1-9]|1[0-2])-\d{2}$/;
const periodParts = (period: string) => periodPattern.exec(period);

export function runHistoryYears(runs: readonly PayrollRun[]) {
  const years = new Set<string>();
  for (const run of runs) {
    const year = periodParts(run.period_start)?.[1];
    if (year) years.add(year);
  }
  return [...years].sort().reverse();
}

export function filterRunHistory(runs: readonly PayrollRun[], { year, month, status }: RunFilters) {
  const counts: Record<RunStatus, number> = { draft: 0, finalised: 0, paid: 0 };
  const matches = runs.filter((run) => {
    const period = periodParts(run.period_start);
    if ((year && period?.[1] !== year) || (month && period?.[2] !== month) || (status && run.status !== status)) return false;
    if (Object.prototype.hasOwnProperty.call(counts, run.status)) counts[run.status] += 1;
    return true;
  }).sort((a, b) => b.period_start.localeCompare(a.period_start)
    || (b.created_at ?? "").localeCompare(a.created_at ?? "") || a.id.localeCompare(b.id));
  return { counts, matches };
}

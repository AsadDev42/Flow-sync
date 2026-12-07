import { useId, useMemo, useState, type ReactNode, type Ref } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { PayrollRun } from "@/lib/database.types";
import { formatMoney } from "@/lib/payroll";
import PayrollStatusChip from "./PayrollStatusChip";
import { formatPayrollDate } from "./payrollUtils";
import { emptyRunFilters, filterRunHistory, runHistoryPageSize, runHistoryYears, type RunFilters } from "./payrollRunHistory";

const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function HistoryFilter({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [color-scheme:light] dark:[color-scheme:dark]"
      >
        {children}
      </select>
    </div>
  );
}

export default function PayrollRunHistory({ runs, onCreate, onOpen, headingRef }: {
  runs: readonly PayrollRun[]; onCreate: () => void;
  onOpen: (run: PayrollRun, trigger: HTMLButtonElement) => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const [filters, setFilters] = useState(emptyRunFilters);
  const [page, setPage] = useState(1);
  const years = useMemo(() => runHistoryYears(runs), [runs]);
  const { counts, matches } = useMemo(() => filterRunHistory(runs, filters), [runs, filters]);
  const pageCount = Math.max(1, Math.ceil(matches.length / runHistoryPageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * runHistoryPageSize;
  const shown = matches.slice(start, start + runHistoryPageSize);
  const hasFilters = Object.values(filters).some(Boolean);
  const changeFilter = (key: keyof RunFilters, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(1);
  };
  const reset = () => {
    setFilters(emptyRunFilters);
    setPage(1);
  };

  return (
    <section className="space-y-4" aria-label="Payroll run history">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="scroll-m-4 text-lg font-semibold text-foreground focus:outline-none">Payroll run history</h2>
          <p className="mt-1 text-sm text-muted-foreground">Open a month to review payment records, run history and payslips.</p>
        </div>
        <Button size="sm" className="rounded-full" onClick={onCreate}>
          <Plus aria-hidden="true" className="mr-2 size-4" /> New payroll run
        </Button>
      </div>
      {runs.length === 0 ? (
        <Card className="p-6 text-center sm:p-8">
          <p className="font-medium text-foreground">No payroll runs yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Create the first run after setting up pay profiles.</p>
        </Card>
      ) : (
        <>
          <Card className="space-y-4 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <HistoryFilter label="Payroll year" value={filters.year} onChange={(value) => changeFilter("year", value)}>
                <option value="">All years</option>
                {years.map((year) => <option key={year} value={year}>{year}</option>)}
              </HistoryFilter>
              <HistoryFilter label="Payroll month" value={filters.month} onChange={(value) => changeFilter("month", value)}>
                <option value="">All months</option>
                {monthNames.map((month, index) => <option key={month} value={String(index + 1).padStart(2, "0")}>{month}</option>)}
              </HistoryFilter>
              <HistoryFilter label="Run status" value={filters.status} onChange={(value) => changeFilter("status", value)}>
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="finalised">Finalised · payments pending</option>
                <option value="paid">Paid</option>
              </HistoryFilter>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" role="status">
                {matches.length} {matches.length === 1 ? "run" : "runs"}{hasFilters ? " matching" : ""} ·{" "}
                {counts.draft} draft · {counts.finalised} awaiting payment · {counts.paid} paid
              </p>
              {hasFilters && <Button variant="ghost" size="sm" onClick={reset}>Clear filters</Button>}
            </div>
          </Card>
          {matches.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="font-medium text-foreground">No payroll runs match these filters</p>
              <p className="mt-1 text-sm text-muted-foreground">Choose another period or clear the filters to see all runs.</p>
            </Card>
          ) : (
            <ul className="space-y-2" aria-label="Payroll runs">
              {shown.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={(event) => onOpen(run, event.currentTarget)}
                    className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4 text-left text-card-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:gap-3"
                  >
                    <span className="min-w-0 basis-full sm:flex-1">
                      <span className="block break-words text-sm font-semibold">{run.period_label}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {run.created_at ? `Created ${formatPayrollDate(run.created_at)} · ` : ""}
                        {run.headcount} {run.headcount === 1 ? "person" : "people"}
                      </span>
                    </span>
                    <span className="min-w-0 break-words text-sm tabular-nums">Net {formatMoney(run.total_net, run.currency)}</span>
                    <PayrollStatusChip status={run.status} />
                    <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground sm:ml-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pageCount > 1 && (
            <nav aria-label="Payroll history pagination" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>Showing {start + 1}–{start + shown.length} of {matches.length} runs</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>Next</Button>
              </div>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

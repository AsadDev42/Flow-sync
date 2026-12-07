import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatProjectFinance, localProjectFinance, projectFinanceCurrencies, type ProjectFinanceEntry } from "@/lib/backend/localProjectFinance";

type Target = Parameters<typeof localProjectFinance.read>[0];
type Snapshot = ReturnType<typeof localProjectFinance.read>;
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const labelClass = "block space-y-1.5 text-sm font-medium";
function FormIssue({ value }: { value: { message: string } | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (value) ref.current?.focus(); }, [value]);
  if (!value) return null;
  return <p ref={ref} role="alert" tabIndex={-1} className="scroll-m-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive outline-none focus:ring-2 focus:ring-destructive/50">{value.message}</p>;
}

const message = (error: unknown) => error instanceof Error ? error.message : "The demo ledger could not be updated.";

export function ProjectFinances({ workspaceId, projectId, actorId }: Target) {
  const id = useId();
  const target = { workspaceId, projectId, actorId };
  const [ledger, setLedger] = useState<Snapshot>();
  const [loadIssue, setLoadIssue] = useState("");
  const [entryIssue, setEntryIssue] = useState<{ message: string } | null>(null);
  const [entryFeedback, setEntryFeedback] = useState("");
  const [voidIssue, setVoidIssue] = useState<{ message: string } | null>(null);
  const [voidFeedback, setVoidFeedback] = useState("");
  const voidStatus = useRef<HTMLParagraphElement>(null);
  const [currency, setCurrency] = useState("");
  const [kind, setKind] = useState<"" | "income" | "expense">("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [month, setMonth] = useState("");
  const [shown, setShown] = useState(20);
  const [voiding, setVoiding] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    const refresh = () => {
      try {
        setLedger(localProjectFinance.read({ workspaceId, projectId, actorId }));
        setLoadIssue("");
      } catch (error) {
        setLedger(undefined);
        setLoadIssue(message(error));
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key === "flowsync_local_db_v1" || event.key === null) refresh();
    };
    refresh();
    window.addEventListener("storage", storage);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", refresh);
    };
  }, [workspaceId, projectId, actorId]);

  const add = (event: FormEvent) => {
    event.preventDefault();
    setEntryIssue(null);
    setEntryFeedback("");
    try {
      if (!kind) throw new Error("Choose income or expense.");
      localProjectFinance.add(target, { currency: ledger?.currency ?? currency, kind, amount, date, description });
      setLedger(localProjectFinance.read(target));
      setAmount("");
      setDescription("");
      setKind("");
      setDate("");
      setEntryFeedback("Demo entry recorded.");
    } catch (error) {
      setEntryIssue({ message: message(error) });
    }
  };

  const voidEntry = (event: FormEvent, entry: ProjectFinanceEntry) => {
    event.preventDefault();
    setVoidIssue(null);
    setVoidFeedback("");
    try {
      localProjectFinance.void(target, entry.id, reason);
      setLedger(localProjectFinance.read(target));
      setVoiding("");
      setReason("");
      setVoidFeedback("Entry voided and kept in history.");
    } catch (error) {
      setVoidIssue({ message: message(error) });
    }
  };


  useEffect(() => {
    if (voidFeedback) voidStatus.current?.focus();
  }, [voidFeedback]);

  const entries = ledger?.entries ?? [];
  const totals = entries.reduce((result, entry) => {
    if (!entry.voided) result[entry.kind] += entry.amountMinor;
    return result;
  }, { income: 0, expense: 0 });
  const money = (minor: number) => ledger?.currency ? formatProjectFinance(minor, ledger.currency) : "—";
  const filtered = entries.filter((entry) =>
    (!month || entry.date.startsWith(month + "-")) &&
    (kindFilter === "all" || (kindFilter === "voided" ? !!entry.voided : !entry.voided && entry.kind === kindFilter)),
  );

  return <section className="space-y-4" aria-labelledby={id}>
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-lg font-semibold">Project finances</h2>
        <Badge variant="outline">Demo only</Badge>
      </div>
      <p className="text-sm text-muted-foreground">Track fictional income and expenses for this project. Records stay in this browser. No invoices, payments, or payroll entries are created.</p>
    </div>
    {loadIssue && <p role="alert" className="text-sm text-destructive">{loadIssue}</p>}
    {ledger && <>
      <section aria-label="Project finance totals" className="grid gap-3 sm:grid-cols-3">
        {[
          ["Income", totals.income], ["Expenses", totals.expense], ["Net", totals.income - totals.expense],
        ].map(([name, value]) => <Card className="min-w-0 p-4" key={name}>
          <p className="text-sm text-muted-foreground">{name}</p>
          <p className="mt-1 break-words text-xl font-semibold tabular-nums">{money(Number(value))}</p>
        </Card>)}
      </section>
      <p className="text-xs text-muted-foreground">Totals cover all active entries for this project, regardless of the history filters.</p>
      {ledger.archived ? <p className="rounded-lg border border-border p-4 text-sm">This project is archived. You can view the history, but you can’t record or void entries.</p> :
        <Card className="p-4 sm:p-5">
          <h3 id={id + "-record"} className="text-base font-semibold">Record a demo entry</h3>
          <form aria-labelledby={id + "-record"} onSubmit={add} className="mt-3">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <label className={labelClass}>Workspace currency
                {ledger.currency
                  ? <Input readOnly value={ledger.currency} />
                  : <select aria-label="Workspace currency" className={selectClass} value={currency} required onChange={e => setCurrency(e.target.value)}><option value="">Choose currency</option>{Object.keys(projectFinanceCurrencies).map(code => <option key={code}>{code}</option>)}</select>}
              </label>
              <label className={labelClass}>Type
                <select aria-label="Type" className={selectClass} value={kind} required onChange={e => setKind(e.target.value as typeof kind)}><option value="">Choose type</option><option value="income">Income</option><option value="expense">Expense</option></select>
              </label>
              <label className={labelClass}>Amount<Input required inputMode="decimal" value={amount} maxLength={15} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></label>
              <label className={labelClass}>Date<Input required type="date" min="1900-01-01" max="9999-12-31" value={date} onChange={e => setDate(e.target.value)} /></label>
              <label className={labelClass + " sm:col-span-2 xl:col-span-4"}>Description<Input required value={description} maxLength={160} onChange={e => setDescription(e.target.value)} placeholder="e.g. Sample hosting invoice" /></label>
            </div>
            {!ledger.currency && <p className="mt-2 text-xs text-muted-foreground">The first entry sets the currency for all project finances in this workspace.</p>}
            <div className="mt-3 space-y-2">
              <FormIssue value={entryIssue} />
              <Button type="submit" className="w-full sm:w-auto">Record entry</Button>
              <p role="status" className="empty:hidden text-sm font-medium text-foreground">{entryFeedback}</p>
            </div>
          </form>
        </Card>}
      <Card role="region" aria-labelledby={id + "-history"} className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 id={id + "-history"} className="text-base font-semibold">Entry history</h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <label className={labelClass + " min-w-32 flex-1"}>Show
              <select aria-label="Show" className={selectClass} value={kindFilter} onChange={e => { setKindFilter(e.target.value); setShown(20); }}><option value="all">All entries</option><option value="income">Active income</option><option value="expense">Active expenses</option><option value="voided">Voided entries</option></select>
            </label>
            <label className={labelClass + " min-w-36 flex-1"}>Month<Input type="month" value={month} onChange={e => { setMonth(e.target.value); setShown(20); }} /></label>
            {month && <Button className="self-end" variant="ghost" onClick={() => setMonth("")}>Clear month</Button>}
          </div>
        </div>
        <p ref={voidStatus} role="status" tabIndex={-1} className="mt-3 scroll-m-4 text-sm font-medium text-foreground empty:hidden">{voidFeedback}</p>
        {!filtered.length ? <p className="mt-4 text-sm text-muted-foreground">{entries.length ? "No entries match these filters." : "No entries for this project yet."}</p> :
          <ul className="mt-3 divide-y divide-border">
            {filtered.slice(0, shown).map(entry => <li className="space-y-2 py-3 text-sm" key={entry.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="break-words font-medium">{entry.description}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{entry.date} · {entry.kind === "income" ? "Income" : "Expense"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums">{money(entry.amountMinor)}</span>
                  {entry.voided ? <Badge variant="outline">Voided</Badge> : !ledger.archived &&
                    <Button type="button" size="sm" variant="outline" aria-label={"Void entry: " + entry.description} onClick={() => { setVoiding(entry.id); setReason(""); setVoidIssue(null); setVoidFeedback(""); }}>Void entry</Button>}
                </div>
              </div>
              {entry.voided && <p className="break-words text-xs text-muted-foreground">Voided {entry.voided.at.slice(0, 10)}: {entry.voided.reason}</p>}
              {!entry.voided && !ledger.archived && voiding === entry.id && <form aria-label={"Void entry: " + entry.description} className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/40 p-3" onSubmit={e => voidEntry(e, entry)}>
                <div className="w-full empty:hidden"><FormIssue value={voidIssue} /></div>
                <label className={labelClass + " min-w-44 flex-1"}>Void reason<Input value={reason} onChange={e => setReason(e.target.value)} maxLength={160} required autoFocus /></label>
                <Button type="submit" variant="destructive" size="sm">Confirm void</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => { setVoiding(""); setVoidIssue(null); }}>Cancel</Button>
              </form>}
            </li>)}
          </ul>}
        {shown < filtered.length && <Button variant="outline" onClick={() => setShown(value => value + 20)}>Show more entries</Button>}
      </Card>
    </>}
  </section>;
}

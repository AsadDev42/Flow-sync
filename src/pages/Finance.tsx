import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Banknote, Receipt, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, PageContainer, PageHeader } from "@/components/ui/page-shell";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { isPagesDemo } from "@/lib/appRouting";
import { backendMode } from "@/lib/backend";
import { canReviewCompanyFinance, expenseCategories, localCompanyFinance, type ExpenseEntry, type ExpenseStatus } from "@/lib/backend/localCompanyFinance";
import { formatProjectFinance, projectFinanceCurrencies } from "@/lib/backend/localProjectFinance";
import { localDateKey, taskDateLocal } from "@/lib/taskStatus";

const pagesFinance = isPagesDemo && backendMode === "local";
const statusLabels = { submitted: "Awaiting review", approved: "Approved, unpaid", rejected: "Rejected", paid: "Payment recorded" };
const fieldStyle = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm";
const demoNote = "Fictional sample data in this browser only. Do not enter real expense, payroll or bank details. Recording a payment does not transfer money.";
const readError = (error: unknown) => error instanceof Error ? error.message : "The demo ledger could not be loaded.";
type Target = Parameters<typeof localCompanyFinance.expenses>[0];

function useRefresh() {
  const [revision, setRevision] = useState(0);
  const bump = () => setRevision((current) => current + 1);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === "flowsync_local_db_v1" || event.key === null) bump();
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  return { revision, bump };
}

function FinanceGate({ overview }: { overview: boolean }) {
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  const heading = overview ? "Finance overview" : canReviewCompanyFinance(userRole) ? "Company expenses" : "My expenses";
  if (!pagesFinance || !activeWorkspace?.id || !userProfile?.id || userRole === "Client" || (overview && !canReviewCompanyFinance(userRole))) {
    return <PageContainer>
      <PageHeader title={heading} />
      <EmptyState icon={Wallet} title="Finance not available" description={!pagesFinance
        ? "This finance ledger is only available in the browser-local sample workspace. Hosted company expense management is not available."
        : "This finance view is not available for your current account or workspace."}
        action={<Button variant="outline" asChild><Link to="/dashboard">Back to overview</Link></Button>} />
    </PageContainer>;
  }
  const target = { workspaceId: activeWorkspace.id, actorId: userProfile.id };
  const key = JSON.stringify([target.workspaceId, target.actorId, userRole]);
  return overview ? <Overview key={key} target={target} /> : <ExpenseLedger key={key} target={target} />;
}

export default function FinanceOverview() { return <FinanceGate overview />; }
export function CompanyExpenses() { return <FinanceGate overview={false} />; }

function Overview({ target }: { target: Target }) {
  const { revision, bump } = useRefresh();
  const [data, setData] = useState<ReturnType<typeof localCompanyFinance.overview> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    try { setData(localCompanyFinance.overview(target)); setError(""); }
    catch (err) { setError(readError(err)); setData(null); }
  }, [target.workspaceId, target.actorId, revision]);
  return <PageContainer>
    <PageHeader title="Finance overview" badge={<Badge variant="outline">Sample workspace</Badge>} description={demoNote} actions={<>
      <Button asChild><Link to="/finance/expenses"><Receipt aria-hidden /> Company expenses</Link></Button>
      <Button variant="outline" asChild><Link to="/payroll"><Banknote aria-hidden /> Payroll</Link></Button>
    </>} />
    {error ? <Card className="space-y-3 p-4 sm:p-6"><p role="alert">{error}</p><Button variant="outline" onClick={bump}>Retry finance overview</Button></Card>
      : data ? <>
        <Card className="space-y-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold">Expenses by category</h2>
          <p className="text-sm text-muted-foreground">Totals use saved expenses in this workspace. Currencies are kept separate; rejected expenses are excluded.</p>
          {data.categories.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.categories.map((row) => <li key={row.category + row.currency} className="min-w-0 rounded-xl border border-border p-3">
              <h3 className="mb-2 text-sm font-semibold">{row.category} · {row.currency}</h3>
              <dl className="space-y-1.5 text-sm">
                {(["submitted", "approved", "paid"] as const).map((status) => <div className="flex flex-wrap justify-between gap-x-3 gap-y-1" key={status}>
                  <dt className="text-muted-foreground">{statusLabels[status]}</dt>
                  <dd className="font-medium tabular-nums">{formatProjectFinance(row[status], row.currency)}</dd>
                </div>)}
              </dl>
            </li>)}</ul> : <p className="text-sm text-muted-foreground">No submitted, approved or paid expenses yet.</p>}
        </Card>
        <Card className="space-y-3 p-4 sm:p-6">
          <h2 className="text-base font-semibold">Finalised payroll</h2>
          {!data.payroll.runs ? <p className="text-sm text-muted-foreground">No finalised sample payroll runs yet.</p> : <>
            <p className="text-sm text-muted-foreground">Net payroll from complete finalised or paid runs, grouped by employee item currency. Finalised payroll is not a record of money transferred.</p>
            {data.payroll.skipped > 0 && <p role="status" className="text-sm text-muted-foreground">{data.payroll.skipped} {data.payroll.skipped === 1 ? "run omitted" : "runs omitted"} because saved employee records or currency amounts could not be verified. Review them in Payroll.</p>}
            {data.payroll.totals.length > 0 && <dl className="space-y-1.5 text-sm">
              {data.payroll.totals.map(([currency, minor]) => <div key={currency} className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-muted-foreground">{currency}</dt><dd className="font-medium tabular-nums">{formatProjectFinance(minor, currency)}</dd>
              </div>)}
            </dl>}
          </>}
        </Card>
      </> : <p role="status">Loading sample finance overview…</p>}
  </PageContainer>;
}

type Confirmation = { expense: ExpenseEntry; action: "reject" | "recordPaid" };
const freshExpense = () => ({ title: "", amount: "", currency: "PKR", date: localDateKey(new Date()), category: "" });
function ExpenseLedger({ target }: { target: Target }) {
  const { revision, bump } = useRefresh();
  const [data, setData] = useState<ReturnType<typeof localCompanyFinance.expenses> | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [draft, setDraft] = useState(freshExpense);
  const lastSubmission = useRef<typeof draft | null>(null);
  const [visibility, setVisibility] = useState<"all" | "mine">("all");
  const [status, setStatus] = useState<"all" | ExpenseStatus>("all");
  const [limit, setLimit] = useState(20);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [reason, setReason] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const formErrorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    try { setData(localCompanyFinance.expenses(target)); setError(""); }
    catch (err) { setError(readError(err)); setData(null); }
  }, [target.workspaceId, target.actorId, revision]);
  useEffect(() => { if (formError) formErrorRef.current?.focus(); }, [formError]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft === lastSubmission.current) return;
    setFormError("");
    setMessage("");
    try {
      localCompanyFinance.submit(target, draft);
      lastSubmission.current = draft;
      setDraft(freshExpense()); setStatus("all"); setLimit(20);
      setMessage("Sample expense submitted for review.");
      bump();
    } catch (err) { setFormError(readError(err)); }
  };
  const transition = (expense: ExpenseEntry, action: "approve" | "reject" | "recordPaid", note?: string) => {
    setMessage(""); setFormError(""); setConfirmError("");
    try {
      localCompanyFinance.transition(target, expense.id, action, note);
      setConfirm(null);
      setMessage(action === "recordPaid" ? "Sample payment recorded. No money was transferred." : action === "approve" ? "Sample expense approved." : "Sample expense rejected.");
      bump();
    } catch (err) {
      if (action === "approve") setFormError(readError(err));
      else setConfirmError(readError(err));
    }
  };
  const rows = (data?.entries ?? []).filter((row) => (status === "all" || row.status === status) && (visibility === "all" || row.submittedBy === target.actorId));
  return <PageContainer>
    <PageHeader title={data?.reviewer ? "Company expenses" : "My expenses"} badge={<Badge variant="outline">Sample workspace</Badge>} description={demoNote}
      actions={data?.reviewer && <Button variant="outline" asChild><Link to="/finance">Finance overview</Link></Button>} />
    {error ? <Card className="space-y-3 p-4 sm:p-6"><p role="alert">{error}</p><Button variant="outline" onClick={bump}>Retry expenses</Button></Card>
      : data ? <>
        <Card className="space-y-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold">Submit an expense</h2>
          <form onSubmit={submit} className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-3"><Label htmlFor="expense-title">Expense description</Label><Input id="expense-title" required maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Example: Sample office supplies" /></div>
            <div className="min-w-0 space-y-1.5"><Label htmlFor="expense-date">Expense date</Label><Input id="expense-date" type="date" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></div>
            <div className="min-w-0 space-y-1.5"><Label htmlFor="expense-category">Category</Label><select id="expense-category" className={fieldStyle} required value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}><option value="">Select a category</option>{expenseCategories.map((name) => <option key={name}>{name}</option>)}</select></div>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <div className="min-w-0 space-y-1.5"><Label htmlFor="expense-currency">Currency</Label><select id="expense-currency" className={fieldStyle} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>{Object.keys(projectFinanceCurrencies).map((code) => <option key={code}>{code}</option>)}</select></div>
              <div className="min-w-0 space-y-1.5"><Label htmlFor="expense-amount">Amount</Label><Input id="expense-amount" required inputMode="decimal" maxLength={16} value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0.00" /></div>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 xl:col-span-3">
              <Button type="submit">Submit expense</Button>
              {formError && <p role="alert" ref={formErrorRef} tabIndex={-1} className="text-sm text-foreground">{formError}</p>}
              {message && <p role="status" className="text-sm text-foreground">{message}</p>}
            </div>
          </form>
        </Card>
        <Card className="space-y-3 p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-base font-semibold">Expense ledger</h2>
            <div className="flex flex-wrap gap-2">
              {data.reviewer && <select aria-label="Filter expense ownership" className={fieldStyle + " max-w-44"} value={visibility} onChange={(e) => { setVisibility(e.target.value === "mine" ? "mine" : "all"); setLimit(20); }}>
                <option value="all">All workspace expenses</option><option value="mine">My expenses</option>
              </select>}
              <select aria-label="Filter expense status" className={fieldStyle + " max-w-44"} value={status} onChange={(e) => { setStatus(e.target.value as ExpenseStatus | "all"); setLimit(20); }}>
                <option value="all">All statuses</option>
                {Object.entries(statusLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
              </select>
            </div>
          </div>
          {!rows.length ? <p className="text-sm text-muted-foreground">{data.entries.length ? "No expenses match these filters." : "No sample expenses have been submitted."}</p>
            : <ul className="divide-y divide-border">
              {rows.slice(0, limit).map((entry) => <li key={entry.id} className="flex min-w-0 flex-wrap justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <h3 className="break-words text-sm font-medium">{entry.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{entry.category} · {taskDateLocal(entry.date).toLocaleDateString(undefined, { dateStyle: "medium" })}{data.reviewer && (entry.submittedBy === target.actorId ? " · You" : " · Workspace member")}</p>
                  {entry.reviewed?.reason && <p className="mt-1 break-words text-sm text-muted-foreground">Reason: {entry.reviewed.reason}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold tabular-nums">{formatProjectFinance(entry.amountMinor, entry.currency)}</p>
                  <Badge variant="outline">{statusLabels[entry.status]}</Badge>
                  {data.reviewer && entry.status === "submitted" && <>
                    <Button size="sm" variant="outline" onClick={() => transition(entry, "approve")}>Approve</Button>
                    <Button size="sm" variant="outline" onClick={() => { setConfirm({ expense: entry, action: "reject" }); setReason(""); setConfirmError(""); }}>Reject</Button>
                  </>}
                  {data.reviewer && entry.status === "approved" && <Button size="sm" variant="outline" onClick={() => { setConfirm({ expense: entry, action: "recordPaid" }); setConfirmError(""); }}>Record paid</Button>}
                </div>
              </li>)}
            </ul>}
          {rows.length > limit && <Button variant="outline" onClick={() => setLimit((current) => current + 20)}>Show more expenses</Button>}
        </Card>
        <Dialog open={!!confirm} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
          <DialogContent>
            {confirm && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); transition(confirm.expense, confirm.action, reason); }}>
              <DialogHeader>
                <DialogTitle>{confirm.action === "reject" ? "Reject expense" : "Record demo payment"}</DialogTitle>
                <DialogDescription className="break-words">{confirm.action === "reject" ? confirm.expense.title : "This updates the sample ledger. It does not move money."}</DialogDescription>
              </DialogHeader>
              {confirm.action === "reject" && <div className="space-y-2"><Label htmlFor="expense-reason">Reason</Label><Textarea id="expense-reason" required maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
              {confirmError && <p role="alert" className="text-sm">{confirmError}</p>}
              <DialogFooter><Button variant="outline" type="button" onClick={() => setConfirm(null)}>Cancel</Button><Button type="submit">{confirm.action === "reject" ? "Reject expense" : "Confirm payment record"}</Button></DialogFooter>
            </form>}
          </DialogContent>
        </Dialog>
      </> : <p role="status">Loading sample expenses…</p>}
  </PageContainer>;
}

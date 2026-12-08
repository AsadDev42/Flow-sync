import { DEMO_USER } from "./localData";
import { verifyWorkspaceRole, workspaceRoles } from "./workspaceMembership";
import { isProjectFinanceCurrency, parseFinanceMinor, projectFinanceCurrencies, type ProjectFinanceCurrency } from "./localProjectFinance";

const DB_KEY = "flowsync_local_db_v1";
const MAX_ENTRIES = 1_000;
const REVIEWERS = new Set(["Super Admin", "Owner", "Admin"]);
export const canReviewCompanyFinance = (role: string) => REVIEWERS.has(role);
export const expenseCategories = ["Travel", "Meals", "Office supplies", "Software", "Equipment", "Other"] as const;
type ExpenseCategory = typeof expenseCategories[number];
export type ExpenseStatus = "submitted" | "approved" | "rejected" | "paid";
export type ExpenseEntry = {
  id: string;
  workspaceId: string;
  submittedBy: string;
  title: string;
  currency: ProjectFinanceCurrency;
  category: ExpenseCategory;
  date: string;
  amountMinor: number;
  status: ExpenseStatus;
  submittedAt: string;
  reviewed?: { by: string; at: string; reason?: string };
  paid?: { by: string; at: string };
};
type ExpenseTarget = { workspaceId: string; actorId: string };
type Tables = {
  workspaces?: Array<{ id?: string }>;
  workspace_members?: Parameters<typeof verifyWorkspaceRole>[0];
  company_expenses?: ExpenseEntry[];
  payroll_runs?: { id?: string; workspace_id?: string; headcount?: number; status?: string }[];
  payroll_items?: { id?: string; workspace_id?: string; payroll_run_id?: string; user_id?: string; currency?: string; net?: number }[];
};
const unavailable = () => new Error("Company finances are not available for this account.");
function scope(target: ExpenseTarget) {
  if (!target.workspaceId || target.actorId !== DEMO_USER.id) throw unavailable();
  const raw = localStorage.getItem(DB_KEY);
  if (!raw) throw unavailable();
  const tables = JSON.parse(raw) as Tables;
  if ((tables.workspaces ?? []).filter(({ id }) => id === target.workspaceId).length !== 1) throw unavailable();
  const membership = verifyWorkspaceRole(tables.workspace_members ?? [], target.workspaceId, target.actorId, true);
  const preview = sessionStorage.getItem(`flowsync.demo.role.${target.workspaceId}`);
  if (!membership || membership.role === "Client" ||
      (preview !== null && (preview === "Client" || !workspaceRoles.some((role) => role === preview)))) throw unavailable();
  const reviewer = canReviewCompanyFinance(membership.role) && (preview === null || canReviewCompanyFinance(preview));
  const all = tables.company_expenses ?? [];
  if (!Array.isArray(all)) throw new Error("Saved demo expenses could not be loaded.");
  const entries = all.filter((entry) => entry?.workspaceId === target.workspaceId);
  return { tables, entries, reviewer };
}

function validDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || value < "1900-01-01") return false;
  const timestamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function save(tables: Tables, rows: ExpenseEntry[]) {
  try { localStorage.setItem(DB_KEY, JSON.stringify({ ...tables, company_expenses: rows })); }
  catch { throw new Error("The demo expense was not saved. Check browser storage and try again."); }
}

function payrollSnapshot(tables: Tables, workspaceId: string) {
  const allRuns = tables.payroll_runs ?? [];
  const runs = allRuns.filter((row) => row.workspace_id === workspaceId && (row.status === "finalised" || row.status === "paid"));
  const totals = new Map<ProjectFinanceCurrency, number>();
  let skipped = 0;
  for (const run of runs) {
    const items = (tables.payroll_items ?? []).filter((item) => item.workspace_id === workspaceId && item.payroll_run_id === run.id);
    const next = new Map(totals);
    const seen = new Set<string>();
    const employees = new Set<string>();
    const valid = Boolean(run.id) && allRuns.filter((candidate) => candidate.id === run.id).length === 1 &&
      items.length > 0 && items.length === run.headcount && items.every((item) => {
        if (!item.id || !item.user_id || seen.has(item.id) || employees.has(item.user_id) || !item.currency || !isProjectFinanceCurrency(item.currency) ||
          typeof item.net !== "number" || !Number.isFinite(item.net) || item.net < 0) return false;
        const scale = 10 ** projectFinanceCurrencies[item.currency];
        const minor = Math.round(item.net * scale);
        const total = (next.get(item.currency) ?? 0) + minor;
        if (!Number.isSafeInteger(minor) || minor / scale !== item.net || !Number.isSafeInteger(total)) return false;
        seen.add(item.id);
        employees.add(item.user_id);
        next.set(item.currency, total);
        return true;
      });
    if (valid) next.forEach((amount, currency) => totals.set(currency, amount));
    else skipped++;
  }
  return { runs: runs.length, skipped, totals: [...totals].sort(([a], [b]) => a.localeCompare(b)) };
}

export const localCompanyFinance = {
  expenses(target: ExpenseTarget) {
    const { entries, reviewer } = scope(target);
    return { reviewer, entries: entries.filter((entry) => reviewer || entry.submittedBy === target.actorId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)) };
  },
  submit(target: ExpenseTarget, input: { title: string; date: string; amount: string; currency: string; category: string }) {
    const { tables, entries } = scope(target);
    const title = input.title.trim();
    if (!title || title.length > 120) throw new Error("Enter a short expense description (up to 120 characters).");
    if (!validDate(input.date)) throw new Error("Enter a valid expense date.");
    const category = expenseCategories.find((value) => value === input.category);
    if (!category) throw new Error("Select an expense category.");
    if (!isProjectFinanceCurrency(input.currency)) throw new Error("Select a supported expense currency.");
    const amountMinor = parseFinanceMinor(input.amount, input.currency);
    if (entries.length >= MAX_ENTRIES) throw new Error("This sample workspace reached its 1,000-expense limit.");
    const row: ExpenseEntry = {
      id: crypto.randomUUID(), workspaceId: target.workspaceId, submittedBy: target.actorId,
      title, date: input.date, category, currency: input.currency, amountMinor,
      status: "submitted", submittedAt: new Date().toISOString(),
    };
    save(tables, [...(tables.company_expenses ?? []), row]);
    return row;
  },
  transition(target: ExpenseTarget, id: string, action: "approve" | "reject" | "recordPaid", reason?: string) {
    const { tables, entries, reviewer } = scope(target);
    if (!reviewer) throw unavailable();
    const matches = entries.filter((row) => row.id === id);
    const row = matches[0];
    if (matches.length !== 1) throw new Error("The expense is unavailable in this workspace.");
    const next = action === "approve" && row.status === "submitted" ? "approved"
      : action === "reject" && row.status === "submitted" ? "rejected"
      : action === "recordPaid" && row.status === "approved" ? "paid" : null;
    if (!next) throw new Error("The expense is no longer in the required state. Refresh the ledger.");
    const note = reason?.trim();
    if (next === "rejected" && (!note || note.length > 160)) throw new Error("Enter a reason for rejecting the expense (up to 160 characters).");
    const stamp = { by: target.actorId, at: new Date().toISOString() };
    const updated: ExpenseEntry = next === "paid" ? { ...row, status: next, paid: stamp }
      : { ...row, status: next, reviewed: { ...stamp, ...(next === "rejected" ? { reason: note } : {}) } };
    save(tables, (tables.company_expenses ?? []).map((entry) => entry === row ? updated : entry));
    return updated;
  },
  overview(target: ExpenseTarget) {
    const { tables, reviewer, entries } = scope(target);
    if (!reviewer) throw unavailable();
    const categories = expenseCategories.flatMap((category) => Object.keys(projectFinanceCurrencies).flatMap((currency) => {
      if (!isProjectFinanceCurrency(currency)) return [];
      const matches = entries.filter((entry) => entry.category === category && entry.currency === currency && entry.status !== "rejected");
      if (!matches.length) return [];
      const sum = (status: ExpenseStatus) => matches.filter((entry) => entry.status === status).reduce((minor, entry) => minor + entry.amountMinor, 0);
      return [{ category, currency, submitted: sum("submitted"), approved: sum("approved"), paid: sum("paid") }];
    }));
    return { categories, payroll: payrollSnapshot(tables, target.workspaceId) };
  },
};

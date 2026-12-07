import { DEMO_USER } from "./localData";
import { verifyWorkspaceRole } from "./workspaceMembership";

const DB_KEY = "flowsync_local_db_v1";
const MAX_MINOR = 10_000_000_000;
const MAX_ENTRIES = 1000;

export const projectFinanceCurrencies = {
  PKR: 2, USD: 2, EUR: 2, GBP: 2, AED: 2, SAR: 2, CAD: 2, AUD: 2,
  SGD: 2, HKD: 2, INR: 2, CHF: 2, JPY: 0, KWD: 3, BHD: 3,
} as const;
export type ProjectFinanceCurrency = keyof typeof projectFinanceCurrencies;
type FinanceKind = "income" | "expense";
type FinanceTarget = { workspaceId: string; projectId: string; actorId: string };
export type ProjectFinanceEntry = {
  id: string;
  workspaceId: string;
  projectId: string;
  kind: FinanceKind;
  amountMinor: number;
  date: string;
  description: string;
  recordedAt: string;
  recordedBy: string;
  voided?: { at: string; by: string; reason: string };
};
type Book = { workspaceId: string; currency: ProjectFinanceCurrency; entries: ProjectFinanceEntry[] };
type Tables = {
  workspaces?: { id?: unknown }[];
  workspace_members?: Parameters<typeof verifyWorkspaceRole>[0];
  projects?: { id?: unknown; workspace_id?: unknown; is_archived?: unknown; status?: unknown }[];
  project_finance_ledgers?: Book[];
};

export function canUseLocalProjectFinance(role: unknown): boolean {
  return role === "Owner" || role === "Super Admin" || role === "Admin";
}

export function isProjectFinanceCurrency(value: string): value is ProjectFinanceCurrency {
  return Object.prototype.hasOwnProperty.call(projectFinanceCurrencies, value);
}

export function parseFinanceMinor(value: string, currency: ProjectFinanceCurrency): number {
  const digits = projectFinanceCurrencies[currency];
  const raw = value.trim();
  const pattern = digits === 0 ? /^\d{1,11}$/ : new RegExp(`^\\d{1,11}(?:\\.\\d{1,${digits}})?$`);
  if (!pattern.test(raw)) throw new Error(digits ? `Enter a positive amount with up to ${digits} decimal places, without commas.` : "Enter a positive whole amount, without commas.");
  const [whole, fraction = ""] = raw.split(".");
  const amount = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, "0"));
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_MINOR) throw new Error("Amount must be positive and within the demo limit.");
  return amount;
}

export function formatProjectFinance(amount: number, currency: ProjectFinanceCurrency): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: projectFinanceCurrencies[currency],
    maximumFractionDigits: projectFinanceCurrencies[currency],
  }).format(amount / 10 ** projectFinanceCurrencies[currency]);
}

function getScope({ actorId, workspaceId, projectId }: FinanceTarget) {
  const unavailable = () => new Error("Project finances are not available.");
  if (!workspaceId || !projectId || actorId !== DEMO_USER.id) throw unavailable();
  const raw = localStorage.getItem(DB_KEY);
  if (!raw) throw unavailable();
  const tables = JSON.parse(raw) as Tables;
  const projects = (tables.projects ?? []).filter((row) => row.id === projectId);
  const membership = verifyWorkspaceRole(tables.workspace_members ?? [], workspaceId, actorId, true);
  const preview = sessionStorage.getItem(`flowsync.demo.role.${workspaceId}`);
  if ((tables.workspaces ?? []).filter((row) => row.id === workspaceId).length !== 1 ||
      !canUseLocalProjectFinance(membership?.role) || (preview !== null && !canUseLocalProjectFinance(preview)) ||
      projects.length !== 1 || projects[0].workspace_id !== workspaceId) throw unavailable();
  const all = tables.project_finance_ledgers ?? [];
  const matches = all.filter((book) => book.workspaceId === workspaceId);
  if (matches.length > 1 || (matches.length && (!isProjectFinanceCurrency(matches[0].currency) || !Array.isArray(matches[0].entries)))) {
    throw new Error("The demo finances could not be read.");
  }
  const archived = projects[0].is_archived === true || String(projects[0].status).toLowerCase() === "archived";
  return { tables, book: matches[0], archived };
}

function saveBook(tables: Tables, book: Book) {
  tables.project_finance_ledgers = [
    ...(tables.project_finance_ledgers ?? []).filter((entry) => entry.workspaceId !== book.workspaceId),
    book,
  ];
  // Strict single-write persistence: quota failure cannot show a falsely successful save.
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(tables));
  } catch {
    throw new Error("The demo ledger was not saved. Check your browser storage and try again.");
  }
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01" || date > "9999-12-31") return false;
  const parsed = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date;
}

export const localProjectFinance = {
  read(target: FinanceTarget) {
    const { book, archived } = getScope(target);
    const entries = (book?.entries ?? []).filter((row) => row.workspaceId === target.workspaceId && row.projectId === target.projectId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt));
    return { currency: book?.currency, entries, archived };
  },
  add(target: FinanceTarget, input: { currency: string; kind: FinanceKind; amount: string; date: string; description: string }) {
    const { tables, book, archived } = getScope(target);
    if (archived) throw new Error("Archived projects are read-only.");
    if (!isProjectFinanceCurrency(input.currency) || (book && input.currency !== book.currency)) throw new Error("Use the workspace ledger currency.");
    if (input.kind !== "income" && input.kind !== "expense") throw new Error("Choose income or expense.");
    const description = input.description.trim();
    if (!description || description.length > 160) throw new Error("Enter a description up to 160 characters.");
    if (!validDate(input.date)) throw new Error("Enter a valid transaction date.");
    const amountMinor = parseFinanceMinor(input.amount, input.currency);
    const entries = book?.entries ?? [];
    if (entries.length >= MAX_ENTRIES) throw new Error("This workspace demo has reached its 1,000-entry limit.");
    saveBook(tables, {
      workspaceId: target.workspaceId, currency: input.currency,
      entries: [...entries, {
        id: crypto.randomUUID(), workspaceId: target.workspaceId, projectId: target.projectId,
        kind: input.kind, amountMinor, date: input.date, description,
        recordedAt: new Date().toISOString(), recordedBy: target.actorId,
      }],
    });
  },
  void(target: FinanceTarget, id: string, reason: string) {
    const { tables, book, archived } = getScope(target);
    if (archived) throw new Error("Archived projects are read-only.");
    const cleaned = reason.trim();
    if (!cleaned || cleaned.length > 160) throw new Error("Enter a void reason up to 160 characters.");
    const entries = book?.entries.filter((row) => row.id === id && row.workspaceId === target.workspaceId && row.projectId === target.projectId) ?? [];
    if (!book || entries.length !== 1 || entries[0].voided) throw new Error("This entry is no longer available to void.");
    saveBook(tables, { ...book, entries: book.entries.map((row) => row === entries[0]
      ? { ...row, voided: { at: new Date().toISOString(), by: target.actorId, reason: cleaned } } : row) });
  },
};

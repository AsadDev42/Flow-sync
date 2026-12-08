import { checkPayrollRows, type FinalisePayroll, type PayrollRow } from "./payrollWrites";
import { computeInvoiceAmount, periodEndFor, planPriceForCycle, type BillingCycle, type BillingInvoice, type BillingPlan, type Subscription } from "../billing";
/**
 * LOCAL backend implementation — the clearly-flagged demo fallback.
 *
 * Used only when no Firebase project is configured (see src/lib/backend).
 * Data lives in browser localStorage, seeded from localData.ts. This is a
 * development convenience so the app stays runnable with the demo user; it
 * is NOT the real backend and must never ship as one.
 *
 * The query-builder surface intentionally mirrors the repository calls in
 * src/lib/db.ts (from/select/insert/update/delete/upsert + eq/in/is/order/
 * limit/single/maybeSingle) so the repository layer is backend-agnostic:
 * the Firestore implementation in firestore.ts exposes the same surface.
 */
import {
  DEMO_USER,
  DEMO_SESSION,
  DEFAULT_WORKSPACE,
  DEFAULT_TEAM_MEMBERS,
  localStore,
} from './localData';

import { allowsDefaultProjectCreation, projectAccess, isProjectVisible } from "../projectAccess";
import { resolveMentionedMembers } from "../messageMentions";
import { parseProjectStarterTasks } from "../projectStarter";
import { taskAccess } from "../taskAccess";
import { parseTaskEstimate, validateTaskDates } from "../taskPlanning";
import { payrollRosterIds, verifyWorkspaceRole } from "./workspaceMembership";
import { canAddDemoEmployee, demoEmployeeRole, normalizeDemoEmployeeName } from "./demoEmployee";
import { canSaveWorkspaceGeneral, workspaceSettingsRecord, type WorkspaceGeneralValues } from "./workspaceGeneral";

import { scopeTaskCommentReplies, stageTaskCommentReply, type ReplyTarget } from "./taskCommentReplies";

const DB_KEY = 'flowsync_local_db_v1';
const READ_SNAPSHOT_MIN_CHARS = 100_000;
const READ_SNAPSHOT_TTL_MS = 100;

const EMPTY_TABLES = [
  'organizations', 'organization_members', 'workspace_settings',
  'project_members', 'project_comments', 'subtasks', 'task_comments', 'task_attachments',
  'channel_members', 'message_reactions', 'calendar_event_participants',
  'reminder_schedules', 'screen_recordings', 'sop_documents', 'integrations',
  'api_keys',
  'workspace_invites', 'notifications', 'activity_logs', 'ai_conversations',
  'ai_messages', 'time_entries', 'leave_types', 'leave_balances', 'clients',
  'leave_requests', 'pay_profiles', 'salary_components', 'payroll_runs',
  'payroll_items', 'payslips', 'advances', 'daily_logs',
  'billing_plans', 'subscriptions', 'billing_invoices',
];

type Row = Record<string, any>;

// ── Realtime event bus ──────────────────────────────────────────────────────
// Every LocalQueryBuilder write emits an event here; localChannel() (below)
// subscribes handlers to it and replays matching events in the realtime
// payload shape the pages expect ({ eventType, new, old, table }).

export interface LocalBusEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Row | null;
  old: Row | null;
}

type BusListener = (event: LocalBusEvent) => void;
const busListeners = new Set<BusListener>();

export function emitLocalEvent(event: LocalBusEvent) {
  for (const listener of [...busListeners]) {
    try { listener(event); } catch { /* a bad listener must not break writes */ }
  }
}

export function subscribeLocalBus(listener: BusListener): () => void {
  busListeners.add(listener);
  return () => { busListeners.delete(listener); };
}

function seed(): Record<string, Row[]> {
  const tables: Record<string, Row[]> = {};
  for (const t of EMPTY_TABLES) tables[t] = [];
  tables.projects = localStore.getProjects();
  tables.tasks = localStore.getTasks();
  tables.channels = localStore.getChannels();
  tables.messages = localStore.getMessages();
  tables.calendar_events = localStore.getCalendar();
  tables.reminders = localStore.getReminders();
  tables.files = localStore.getFiles();
  tables.folders = [];
  tables.workspaces = [DEFAULT_WORKSPACE as Row];
  tables.workspace_settings = [
    { workspace_id: (DEFAULT_WORKSPACE as Row).id, settings: (DEFAULT_WORKSPACE as Row).appearance },
  ];
  tables.profiles = DEFAULT_TEAM_MEMBERS as Row[];
  tables.workspace_members = (DEFAULT_TEAM_MEMBERS as Row[]).map((m) => ({
    workspace_id: (DEFAULT_WORKSPACE as Row).id,
    user_id: m.id,
    role: m.role,
    status: m.status,
    profiles: m,
  }));
  tables.activity_logs = [
    { id: 'act_1', action: 'Deployed FlowSync v2 to Production', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString() },
    { id: 'act_2', action: 'Updated task "Interactive Kanban drag & drop"', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString() },
  ];
  return tables;
}

function loadDb(): Record<string, Row[]> {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* corrupted storage → reseed */ }
  const tables = seed();
  saveDb(tables);
  return tables;
}

// Large demo workspaces keep all tables in one storage record. Multiple
// simultaneous queries should not repeatedly parse that entire record.
// Read the current bytes on every call so same-tab direct writes and
// browser-tab changes cannot be missed. Only read paths use this snapshot.
type LocalTables = Record<string, Row[]>;
let readSnapshot: { raw: string; tables: LocalTables } | undefined;
let snapshotExpiry: ReturnType<typeof setTimeout> | undefined;

function reusableReadSnapshot(): LocalTables | undefined {
  let raw: string | null;
  try { raw = localStorage.getItem(DB_KEY); } catch { return undefined; }
  if (!raw || raw.length < READ_SNAPSHOT_MIN_CHARS || typeof structuredClone !== 'function') return undefined;
  if (readSnapshot?.raw === raw) return readSnapshot.tables;
  try {
    const tables = JSON.parse(raw) as LocalTables;
    readSnapshot = { raw, tables };
    if (snapshotExpiry !== undefined) clearTimeout(snapshotExpiry);
    snapshotExpiry = setTimeout(() => {
      readSnapshot = undefined;
      snapshotExpiry = undefined;
    }, READ_SNAPSHOT_TTL_MS);
    return tables;
  } catch { return undefined; }
}

function saveDb(tables: Record<string, Row[]>) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(tables)); } catch { /* quota */ }
}

export function createLocalPayrollDraft(run: PayrollRow, items: PayrollRow[]) {
  checkPayrollRows(items);
  const tables = loadDb();
  const currentEmployees = payrollRosterIds(tables.workspace_members ?? [], run.workspace_id, true);
  if (items.some(item => item.workspace_id !== run.workspace_id || !currentEmployees.has(item.user_id))) {
    throw new Error("The payroll roster changed. Reopen the payroll draft to refresh eligible employees.");
  }
  const runs = (tables.payroll_runs ??= []);
  if (runs.some(r => r.workspace_id === run.workspace_id && r.period_start === run.period_start)) {
    throw new Error("A payroll run already exists for this period");
  }
  const created_at = new Date().toISOString();
  const saved = { ...run, id: genId(), created_at };
  runs.push(saved);
  (tables.payroll_items ??= []).push(...items.map(item => ({
    ...item, id: genId(), created_at, payroll_run_id: saved.id,
  })));
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  return saved;
}

export function finaliseLocalPayroll(runId: string, _itemIds: string[], result: FinalisePayroll) {
  const tables = loadDb();
  const run = (tables.payroll_runs ?? []).find(row => row.id === runId);
  if (!run || run.status !== "draft") throw new Error("Only draft runs can be finalised");
  const items = (tables.payroll_items ?? []).filter(row => row.payroll_run_id === runId && row.workspace_id === run.workspace_id);
  const { patch, slips } = result(run, items);
  const savedSlips = (tables.payslips ??= []);
  if (savedSlips.some(slip => slip.payroll_run_id === runId)) {
    throw new Error("This draft already has payslips. Review the run before finalising.");
  }
  const created_at = new Date().toISOString();
  savedSlips.push(...slips.map(slip => ({ ...slip, id: genId(), created_at })));
  Object.assign(run, patch);
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  return run;
}

/** Commit the demo subscription, invoice and matching audit together. */
export function saveLocalBillingPlanChange(
  current: Subscription, target: BillingPlan, cycle: BillingCycle, fromName: string,
): { subscription: Subscription; invoice: BillingInvoice } {
  const tables = loadDb();
  const subscriptions = tables.subscriptions ?? [];
  const index = subscriptions.findIndex(row => row.id === current.id && row.workspace_id === current.workspace_id);
  const previous = subscriptions[index] as Subscription | undefined;
  if (!previous || previous.plan_id !== current.plan_id || previous.billing_cycle !== current.billing_cycle ||
      previous.updated_at !== current.updated_at) {
    throw new Error("The subscription changed. Reload Billing before trying again.");
  }
  const workspaceId = current.workspace_id;
  const now = new Date().toISOString();
  const seats = Math.max(1, (tables.workspace_members ?? []).filter(row => row.workspace_id === workspaceId).length);
  const periodEnd = periodEndFor(now, cycle);
  const subscription: Subscription = {
    ...previous, plan_id: target.id, billing_cycle: cycle, seats, status: "active",
    current_period_start: now, current_period_end: periodEnd, updated_at: now,
  };
  const invoices = (tables.billing_invoices ??= []);
  const number = invoices.filter(row => row.workspace_id === workspaceId).length + 1;
  const amount = computeInvoiceAmount(target, cycle, seats);
  const invoice: BillingInvoice = {
    id: genId(), workspace_id: workspaceId, number: `INV-${String(number).padStart(4, "0")}`,
    subscription_id: subscription.id, plan_id: target.id, plan_name: target.name,
    description: `${fromName} → ${target.name} (${cycle})`,
    seats, billing_cycle: cycle, unit_price: planPriceForCycle(target, cycle), amount,
    currency: target.currency, status: "demo_not_charged", provider: "demo", issued_at: now,
    period_start: now, period_end: periodEnd, created_at: now,
  };
  const audit = {
    id: genId(), workspace_id: workspaceId, user_id: DEMO_USER.id, action: "billing.plan_changed",
    entity_type: "subscription", entity_id: subscription.id, created_at: now,
    details: { from_plan: current.plan_id, to_plan: target.id, cycle, amount },
  };
  subscriptions[index] = subscription;
  invoices.push(invoice);
  (tables.activity_logs ??= []).push(audit);
  // No swallowed quota failure, and nothing is emitted before persistence.
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  emitLocalEvent({ table: "subscriptions", eventType: "UPDATE", old: previous, new: subscription });
  emitLocalEvent({ table: "billing_invoices", eventType: "INSERT", old: null, new: invoice });
  emitLocalEvent({ table: "activity_logs", eventType: "INSERT", old: null, new: audit });
  return { subscription, invoice };
}

type ChildTaskTarget = { workspaceId: string; projectId: string; taskId: string };

function childTaskScope(tables: LocalTables, { workspaceId, projectId, taskId }: ChildTaskTarget) {
  const unavailable = () => new Error("Subtasks are not available for this task.");
  const actor = DEMO_USER.id;
  const memberships = tables.workspace_members ?? [];
  const membership = verifyWorkspaceRole(memberships, workspaceId, actor, true);
  const preview = sessionStorage.getItem(`flowsync.demo.role.${workspaceId}`);
  const projects = (tables.projects ?? []).filter(row => row.id === projectId);
  const tasks = tables.tasks ?? [];
  const roots = tasks.filter(row => row.id === taskId);
  const project = projects[0];
  const task = roots[0];
  const exact = (row: Row) => row.project_id === projectId && row.workspace_id === workspaceId;
  if (!membership || membership.role === "Client" || preview === "Client" ||
    projects.length !== 1 || project.workspace_id !== workspaceId || roots.length !== 1 || !exact(task)) throw unavailable();
  const projectMembers = (tables.project_members ?? []).filter(exact);
  const assigned = tasks.some(row => exact(row) && !row.is_archived && row.assignee_id === actor);
  if (!isProjectVisible({ ...project, project_members: projectMembers }, actor,
    projectAccess(membership.role).viewAll && preview !== "Member", assigned ? [projectId] : [])) throw unavailable();

  const ids = new Set(projectMembers.map(row => row.user_id));
  if (project.created_by) ids.add(project.created_by);
  const workspaceRows = new Map<string, Row[]>();
  for (const row of memberships) {
    if (row.workspace_id !== workspaceId || !ids.has(row.user_id)) continue;
    const bucket = workspaceRows.get(row.user_id);
    if (bucket) bucket.push(row); else workspaceRows.set(row.user_id, [row]);
  }
  const names = new Map((tables.profiles ?? []).map(row => [row.id, row.name]));
  const people = [...workspaceRows].flatMap(([id, rows]) => {
    const role = verifyWorkspaceRole(rows, workspaceId, id, true)?.role;
    return role && role !== "Client" ? [{ id, name: String(names.get(id) || "Team member") }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  const live = (row: Row) => !row.is_archived && String(row.status).trim().toLowerCase() !== "archived";
  return { exact, task, tasks, people, live, canAdd: live(project) && live(task) && !task.parent_task_id };
}

export const localChildTasks = {
  read(target: ChildTaskTarget) {
    const tables = reusableReadSnapshot() ?? loadDb();
    const { exact, task, tasks, people, live, canAdd } = childTaskScope(tables, target);
    const unique = new Map<string, number>();
    for (const row of tasks) unique.set(row.id, (unique.get(row.id) ?? 0) + 1);
    const summarize = (row: Row) => ({ id: String(row.id), title: String(row.title), status: String(row.status || "To Do"),
      assigneeId: typeof row.assignee_id === "string" ? row.assignee_id : null });
    const parent = task.parent_task_id && tasks.find(row => row.id === task.parent_task_id && !row.parent_task_id &&
      row.id !== task.id && exact(row) && live(row) && unique.get(row.id) === 1);
    return {
      parent: parent ? summarize(parent) : null,
      children: task.parent_task_id ? [] : tasks.filter(row => row.parent_task_id === task.id && exact(row) &&
        row.id !== task.id && live(row) && unique.get(row.id) === 1).map(summarize),
      people, canAdd,
    };
  },
  create(target: ChildTaskTarget, title: string, assigneeId: string | null) {
    const tables = loadDb();
    const { exact, canAdd, people, tasks } = childTaskScope(tables, target);
    if (!canAdd) throw new Error("Subtasks can only be added to an active top-level task.");
    const name = title.trim();
    if (!name || name.length > 160) throw new Error("Enter a subtask name of 160 characters or fewer.");
    if (assigneeId && !people.some(person => person.id === assigneeId)) throw new Error("Choose an active member of this project.");
    const position = tasks.reduce((max, row) => exact(row) && Number.isFinite(row.position) ? Math.max(max, row.position + 1) : max, 0);
    const child = {
      id: genId(), workspace_id: target.workspaceId, project_id: target.projectId, parent_task_id: target.taskId,
      title: name, assignee_id: assigneeId, status: "To Do", priority: "Medium", description: null,
      due_date: null, tags: [], position, created_at: new Date().toISOString(),
    };
    tasks.push(child);
    localStorage.setItem(DB_KEY, JSON.stringify(tables));
    emitLocalEvent({ table: "tasks", eventType: "INSERT", old: null, new: child });
    return child;
  },
};

/** Save a demo roster identity and its payroll-visible roster row together. */
export function createLocalDemoEmployee(workspaceId: string, actorId: string, value: string) {
  const previous = localStorage.getItem(DB_KEY);
  if (!previous || actorId !== DEMO_USER.id) throw new Error("Open the demo workspace again.");
  const tables = JSON.parse(previous) as LocalTables;
  const roster = tables.workspace_members ?? [];
  // The same canonical local resolver recognizes older presence-seeded member
  // rows. Preview roles can narrow access but never replace verified membership.
  const member = verifyWorkspaceRole(roster, workspaceId, actorId, true);
  const preview = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(`flowsync.demo.role.${workspaceId}`);
  if ((tables.workspaces ?? []).filter(row => row.id === workspaceId).length !== 1 ||
      !canAddDemoEmployee(member?.role, preview)) {
    throw new Error("You don’t have permission to add employees to this workspace.");
  }
  const name = normalizeDemoEmployeeName(value);
  const comparable = (actual: unknown) => typeof actual === "string"
    ? actual.trim().replace(/\s+/g, " ").normalize("NFKC").toLowerCase() : "";
  const profiles = tables.profiles ?? [];
  const people = new Map(profiles.map(row => [row.id, row]));
  if (roster.some(row => row.workspace_id === workspaceId &&
      comparable(people.get(row.user_id)?.name ?? row.profiles?.name) === comparable(name))) {
    throw new Error("A team entry already uses this name. Choose a different fictional name.");
  }

  // Not a sign-in identity: no email, credentials, org membership, permission
  // role, invitation, or pay profile is created. Employee is not a workspace role.
  const id = `employee_${genId()}`;
  if (people.has(id) || roster.some(row => row.user_id === id || row.id === id)) {
    throw new Error("Couldn’t create this employee. Try again.");
  }
  const profile = { id, name, employee_record: true };
  const entry = { id, user_id: id, workspace_id: workspaceId, role: demoEmployeeRole, status: "Active", profiles: profile };
  tables.profiles = [...profiles, profile];
  tables.workspace_members = [...roster, entry];
  // Do not silently swallow storage quota errors or partially write the pair.
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  emitLocalEvent({ table: "profiles", eventType: "INSERT", new: profile, old: null });
  emitLocalEvent({ table: "workspace_members", eventType: "INSERT", new: entry, old: null });
  return { id, name, role: demoEmployeeRole, status: "Active" };
}

/** Replace only the selected demo workspace's General fields in one strict write. */
export function saveLocalWorkspaceGeneral(workspaceId: string, actorId: string, values: WorkspaceGeneralValues) {
  const previous = localStorage.getItem(DB_KEY);
  if (!previous || actorId !== DEMO_USER.id) throw new Error("Open the workspace again before saving.");
  const tables = JSON.parse(previous) as Record<string, Row[]>;
  const match = tables.workspaces.filter(row => row.id === workspaceId);
  const role = verifyWorkspaceRole(tables.workspace_members, workspaceId, actorId, true);
  if (match.length !== 1 || !canSaveWorkspaceGeneral(role?.role)) {
    throw new Error("You no longer have permission to change this workspace.");
  }
  const { name, ...settings } = values;
  const oldRows = tables.workspace_settings.filter(row => row.workspace_id === workspaceId);
  const previousSettings = Object.assign({}, ...oldRows.map(row => workspaceSettingsRecord(row.settings)));
  const latestRow = oldRows.at(-1);
  if (name !== undefined) tables.workspaces = tables.workspaces.map(row => row.id === workspaceId ? { ...row, name } : row);
  tables.workspace_settings = tables.workspace_settings
    .filter(row => row.workspace_id !== workspaceId)
    .concat({ ...latestRow, id: latestRow?.id ?? workspaceId, workspace_id: workspaceId, settings: { ...previousSettings, ...settings } });
  // Do not use the generic adapter's best-effort save; quota failures must reject.
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
}

/** Browser-local only: writes the actual scoped task row, with no fake hosted fallback. */
export function saveLocalTaskPlanning(
  target: { workspaceId: string; projectId: string; taskId: string },
  start: string | null,
  estimateInput: string,
) {
  const { workspaceId, projectId, taskId } = target;
  const previous = localStorage.getItem(DB_KEY);
  if (!previous) throw new Error("Open this task again before saving.");
  const tables = JSON.parse(previous) as LocalTables;
  const tasks = (tables.tasks ?? []).filter(row => row.id === taskId);
  const projects = (tables.projects ?? []).filter(row => row.id === projectId);
  const project = projects[0];
  const task = tasks[0];
  const actor = DEMO_USER.id;
  const member = verifyWorkspaceRole(tables.workspace_members ?? [], workspaceId, actor, true);
  const preview = sessionStorage.getItem(`flowsync.demo.role.${workspaceId}`);
  if (!member || projects.length !== 1 || tasks.length !== 1 || project.workspace_id !== workspaceId
    || task.project_id !== projectId || project.is_archived || task.is_archived || (task.workspace_id != null && task.workspace_id !== workspaceId)) {
    throw new Error("Planning is not available for this task.");
  }
  const permissions = localStorage.getItem("oneflow_rolePermissions");
  const matrix = permissions == null ? null : JSON.parse(permissions);
  const canEdit = (role: string) => taskAccess(role, {
    "Edit Tasks": matrix == null ? ["Admin", "Manager", "Team Lead", "Member"].includes(role)
      : matrix?.[role]?.["Edit Tasks"] === true,
  }).edit;
  const scoped = (row: Row) => row.project_id === projectId && (row.workspace_id == null || row.workspace_id === workspaceId);
  const inline = (Array.isArray(project.project_members) ? project.project_members : []).filter((row: Row) =>
    (row.project_id == null || row.project_id === projectId) && (row.workspace_id == null || row.workspace_id === workspaceId));
  const members = [...inline, ...(tables.project_members ?? []).filter(scoped)];
  const hasAssignment = (tables.tasks ?? []).some(row => scoped(row) && !row.is_archived && row.assignee_id === actor);
  if (!canEdit(member.role) || (preview && !canEdit(preview))
    || !isProjectVisible({ ...project, project_members: members }, actor,
      projectAccess(member.role).viewAll && preview !== "Member", hasAssignment ? [projectId] : [])) {
    throw new Error("You do not have permission to edit planning for this task.");
  }
  validateTaskDates(start, task.due_date);
  const estimate = parseTaskEstimate(estimateInput);
  const old = { ...task };
  task.planned_start_date = start;
  task.estimate_minutes = estimate;
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  emitLocalEvent({ table: "tasks", eventType: "UPDATE", new: { ...task }, old });
  return { planned_start_date: start, estimate_minutes: estimate };
}

export type LocalProjectComment = {
  id: string;
  workspace_id: string;
  project_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
};
export type LocalProjectDiscussionTarget = { workspaceId: string; projectId: string };
export const localProjectCommentLength = 2000;
const localProjectCommentLimit = 300;

function localDiscussionScope(tables: Record<string, Row[]>, { workspaceId, projectId }: LocalProjectDiscussionTarget) {
  const actor = DEMO_USER.id;
  const unavailable = () => new Error("Discussion is not available for this project.");
  const matches = (tables.projects ?? []).filter(row => row.id === projectId);
  const project = matches[0];
  const memberships = tables.workspace_members ?? [];
  const membership = verifyWorkspaceRole(memberships, workspaceId, actor, true);
  const preview = sessionStorage.getItem(`flowsync.demo.role.${workspaceId}`);
  if (!membership || matches.length !== 1 || project.workspace_id !== workspaceId || membership.role === "Client" || preview === "Client") throw unavailable();

  const scoped = (row: Row) => row.project_id === projectId && (row.workspace_id == null || row.workspace_id === workspaceId);
  const projectMembers = (tables.project_members ?? []).filter(scoped);
  const assignments = (tables.tasks ?? []).filter(row => scoped(row) && !row.is_archived && row.assignee_id === actor);
  if (!isProjectVisible({ ...project, project_members: projectMembers }, actor,
    projectAccess(membership.role).viewAll && preview !== "Member", assignments.map(() => projectId))) throw unavailable();
  const comments = (tables.project_comments ?? []) as LocalProjectComment[];
  const exact = comments.filter(row => row.workspace_id === workspaceId && row.project_id === projectId);
  const activeInternal = new Set<string>();
  // Group once so the query stays cheap for large fictional workspaces.
  const byUser = new Map<string, Row[]>();
  for (const row of memberships) {
    if (row.workspace_id !== workspaceId || typeof row.user_id !== "string") continue;
    const existing = byUser.get(row.user_id) ?? [];
    existing.push(row);
    byUser.set(row.user_id, existing);
  }
  for (const [id, rows] of byUser) {
    const person = verifyWorkspaceRole(rows, workspaceId, id, true);
    if (person && person.role !== "Client") activeInternal.add(id);
  }
  const eligible = new Set(projectMembers.map(row => row.user_id).filter(id => id !== actor && activeInternal.has(id)));
  if (project.created_by !== actor && activeInternal.has(project.created_by)) eligible.add(project.created_by);
  const names = new Map<string, string>();
  let authorName = "Team member";
  for (const row of tables.profiles ?? []) {
    const name = typeof row.name === "string" ? row.name.trim().replace(/\s+/gu, " ") : "";
    if (!name) continue;
    if (row.id === actor) authorName = name;
    else if (eligible.has(row.id)) names.set(row.id, name);
  }
  return { comments, exact, names, authorName, canPost: !project.is_archived && project.status?.toLowerCase() !== "archived" };
}

export const localProjectDiscussion = {
  read(target: LocalProjectDiscussionTarget) {
    const { exact, names, canPost } = localDiscussionScope(loadDb(), target);
    return { comments: [...exact].reverse(), members: [...names].map(([id, name]) => ({ id, name })), canPost };
  },
  post(target: LocalProjectDiscussionTarget, value: string) {
    const previous = localStorage.getItem(DB_KEY);
    if (!previous) throw new Error("Open the project again before posting.");
    const tables = JSON.parse(previous) as Record<string, Row[]>;
    const { comments, exact, names, authorName, canPost } = localDiscussionScope(tables, target);
    const body = value.trim();
    if (!canPost) throw new Error("Archived projects are read-only.");
    if (!body || body.length > localProjectCommentLength) throw new Error(`Write a comment of up to ${localProjectCommentLength} characters.`);
    if (exact.length >= localProjectCommentLimit) throw new Error("This demo project has reached its comment limit.");
    const { workspaceId, projectId } = target;
    const comment: LocalProjectComment = {
      id: crypto.randomUUID(), workspace_id: workspaceId, project_id: projectId, author_id: DEMO_USER.id,
      author_name: authorName, body, created_at: new Date().toISOString(),
    };
    const notifications = [...resolveMentionedMembers(body, names)].map(userId => ({
      id: crypto.randomUUID(), workspace_id: workspaceId, user_id: userId, type: "mention", title: "You were mentioned in a project",
      content: "Open the project discussion to view this comment.",
      link: `/projects/${encodeURIComponent(projectId)}?tab=discussion&comment=${encodeURIComponent(comment.id)}`,
      is_read: false, created_at: comment.created_at,
    }));
    tables.project_comments = [...comments, comment];
    tables.notifications = [...(tables.notifications ?? []), ...notifications];
    // One strict commit: no false success or duplicate alert after a quota failure.
    localStorage.setItem(DB_KEY, JSON.stringify(tables));
    for (const newRow of notifications) emitLocalEvent({ table: "notifications", eventType: "INSERT", old: null, new: newRow });
    return comment;
  },
};

/** Demo-only, single-level replies. Refresh scope before every operation. */
export const localTaskCommentReplies = {
  read(target: ReplyTarget) {
    const { replies, names, canPost } = scopeTaskCommentReplies(loadDb(), target, DEMO_SESSION.user.id,
      sessionStorage.getItem(`flowsync.demo.role.${target.workspaceId}`));
    return { replies, members: [...names].map(([id, name]) => ({ id, name })), canPost };
  },
  post(target: ReplyTarget, value: string) {
    const previous = localStorage.getItem(DB_KEY);
    if (!previous) throw new Error("Open the task again before replying.");
    const tables = JSON.parse(previous) as Record<string, Row[]>;
    const { row, notifications } = stageTaskCommentReply(tables, target, DEMO_SESSION.user.id,
      sessionStorage.getItem(`flowsync.demo.role.${target.workspaceId}`), value);
    localStorage.setItem(DB_KEY, JSON.stringify(tables));
    for (const newRow of notifications) emitLocalEvent({ table: "notifications", eventType: "INSERT", old: null, new: newRow });
    return row;
  },
};

/** Create a demo project, optional members and starter tasks in one durable write. */
export function createLocalProjectWithPlan(input: {
  workspaceId: string;
  actorId: string;
  project: {
    name: string; description: string | null; status: string; priority: string;
    start_date: string | null; due_date: string | null; client_id?: string | null;
  };
  memberIds: readonly string[];
  starterTaskText: string;
}) {
  const previous = localStorage.getItem(DB_KEY);
  if (!previous || input.actorId !== DEMO_USER.id) throw new Error("Open the workspace again before saving.");
  const tables = JSON.parse(previous) as Record<string, Row[]>;
  const { workspaceId, actorId, memberIds, project } = input;
  const verified = verifyWorkspaceRole(tables.workspace_members, workspaceId, actorId, true);
  if (!verified || !allowsDefaultProjectCreation(verified.role) || !tables.workspaces.some(row => row.id === workspaceId)) {
    throw new Error("You no longer have permission to create a project here.");
  }
  if (!project.name.trim()) throw new Error("Project name is required.");
  if (project.start_date && project.due_date && project.due_date < project.start_date) {
    throw new Error("The due date cannot be before the start date.");
  }
  if (project.client_id && !tables.clients.some(row => row.id === project.client_id && row.workspace_id === workspaceId)) {
    throw new Error("This client is no longer available in the workspace.");
  }
  const uniqueMembers = [...new Set(memberIds)];
  if (uniqueMembers.some(id => !verifyWorkspaceRole(tables.workspace_members, workspaceId, id, true))) {
    throw new Error("A selected team member is no longer available. Update the selection and retry.");
  }
  const plan = parseProjectStarterTasks(input.starterTaskText);
  if (plan.error) throw new Error(plan.error);

  const createdAt = new Date().toISOString();
  const entry = { ...project, name: project.name.trim(), id: genId(), workspace_id: workspaceId, created_by: actorId, created_at: createdAt };
  const members = uniqueMembers.map(userId => ({
    id: genId(), project_id: entry.id, user_id: userId, workspace_id: workspaceId, created_at: createdAt,
  }));
  const tasks = plan.titles.map((title, position) => ({
    id: genId(), title, workspace_id: workspaceId, project_id: entry.id, created_at: createdAt,
    status: "To Do", priority: "Normal", position, description: null, assignee_id: null, due_date: null, tags: [],
  }));
  tables.projects.push(entry);
  tables.project_members.push(...members);
  tables.tasks.push(...tasks);
  localStorage.setItem(DB_KEY, JSON.stringify(tables));
  emitLocalEvent({ table: "projects", eventType: "INSERT", new: entry, old: null });
  for (const member of members) emitLocalEvent({ table: "project_members", eventType: "INSERT", new: member, old: null });
  for (const task of tasks) emitLocalEvent({ table: "tasks", eventType: "INSERT", new: task, old: null });
  return entry;
}

export function readLocalWorkspaceSettings(workspaceIds: readonly string[], actorId: string) {
  if (actorId !== DEMO_USER.id) return new Map<string, Record<string, unknown>>();
  const tables = loadDb();
  const all = new Map<string, Record<string, unknown>>();
  const allowed = new Set(workspaceIds.filter(id => verifyWorkspaceRole(tables.workspace_members, id, actorId, true)));
  for (const row of tables.workspace_settings) {
    if (allowed.has(row.workspace_id)) {
      const previous = all.get(row.workspace_id);
      all.set(row.workspace_id, { ...previous, ...workspaceSettingsRecord(row.settings) });
    }
  }
  return all;
}

/**
 * Bulk opt-in fixture installation. Unlike normal demo saves, a rejected
 * write must be observable. Don't initialise/reseed storage before the
 * single commit, so a quota failure leaves the previous bytes intact.
 */
export function installLocalSampleWorkspace(workspaceId: string, build: () => Record<string, Row[]>) {
  const previous = localStorage.getItem(DB_KEY);
  if (!previous) throw new Error('The local workspace has not loaded yet.');
  const tables: Record<string, Row[]> = JSON.parse(previous);
  if (tables.workspaces?.some((row) => row.id === workspaceId)) {
    return { created: false, addedCharacters: 0 };
  }

  for (const [name, rows] of Object.entries(build())) {
    const existing = tables[name] ?? [];
    const ids = new Set(existing.map((row) => row.id));
    tables[name] = [...existing, ...rows.filter((row) => !ids.has(row.id))];
  }
  const next = JSON.stringify(tables);
  const addedCharacters = next.length - previous.length;
  let originCharacters = 0;
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key != null) originCharacters += key.length + (localStorage.getItem(key)?.length ?? 0);
  }
  // Reserve room for normal app preferences and the context's team snapshot.
  // Actual browser quotas vary; setItem remains the definitive check.
  if (originCharacters + addedCharacters > 4_250_000) {
    throw new DOMException('Not enough reserved browser storage.', 'QuotaExceededError');
  }
  localStorage.setItem(DB_KEY, next);
  return { created: true, addedCharacters };
}

function genId(): string {
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

interface Filter { col: string; val: any; op: string }

export class LocalQueryBuilder {
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any = null;
  private filters: Filter[] = [];
  private orderBy?: { col: string; ascending: boolean };
  private limitCount?: number;
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(table: string) { this.table = table; }

  select(_cols?: string) { if (this.action !== 'select') return this; return this; }
  insert(rows: any) { this.action = 'insert'; this.payload = rows; return this; }
  update(values: any) { this.action = 'update'; this.payload = values; return this; }
  delete() { this.action = 'delete'; return this; }
  upsert(row: any) { this.action = 'upsert'; this.payload = row; return this; }
  eq(col: string, val: any) { this.filters.push({ col, val, op: 'eq' }); return this; }
  neq(col: string, val: any) { this.filters.push({ col, val, op: 'neq' }); return this; }
  in(col: string, val: any[]) { this.filters.push({ col, val, op: 'in' }); return this; }
  is(col: string, val: any) { this.filters.push({ col, val, op: 'is' }); return this; }
  filter(col: string, op: string, val: any) { this.filters.push({ col, val, op }); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orderBy = { col, ascending: opts?.ascending !== false }; return this; }
  limit(n: number) { this.limitCount = n; return this; }
  range(from: number, to: number) { this.limitCount = to - from + 1; return this; }
  single() { this.isSingle = true; return this; }
  maybeSingle() { this.isMaybeSingle = true; return this; }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const v = row[f.col];
      switch (f.op) {
        case 'eq': return v === f.val;
        case 'neq': return v !== f.val;
        case 'in': return Array.isArray(f.val) && f.val.includes(v);
        case 'is': return v === f.val;
        case 'gt': return v > f.val;
        case 'gte': return v >= f.val;
        case 'lt': return v < f.val;
        case 'lte': return v <= f.val;
        default: return true;
      }
    });
  }

  private execute() {
    const snapshot = this.action === 'select' ? reusableReadSnapshot() : undefined;
    const tables = snapshot ?? loadDb();
    const rows = tables[this.table] ?? (snapshot ? [] : (tables[this.table] = []));

    if (this.action === 'insert' || this.action === 'upsert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({
        id: r.id ?? genId(),
        created_at: r.created_at ?? new Date().toISOString(),
        ...r,
      }));
      const events: LocalBusEvent[] = [];
      for (const row of incoming) {
        if (this.action === 'upsert') {
          const idx = rows.findIndex((r) => r.id === row.id);
          if (idx >= 0) {
            const old = { ...rows[idx] };
            rows[idx] = { ...rows[idx], ...row };
            events.push({ table: this.table, eventType: 'UPDATE', new: { ...rows[idx] }, old });
            continue;
          }
        }
        rows.push(row);
        events.push({ table: this.table, eventType: 'INSERT', new: { ...row }, old: null });
      }
      saveDb(tables);
      for (const e of events) emitLocalEvent(e);
      const data = this.isSingle || this.isMaybeSingle ? incoming[0] ?? null : incoming;
      return { data, error: null, count: incoming.length };
    }

    if (this.action === 'update') {
      const planningDueChange = this.table === 'tasks' && Object.prototype.hasOwnProperty.call(this.payload, 'due_date')
        && rows.some(row => this.matches(row) && Boolean(row.planned_start_date));
      if (planningDueChange) {
        try {
          for (const row of rows) if (this.matches(row) && row.planned_start_date) {
            validateTaskDates(row.planned_start_date, this.payload.due_date);
          }
        } catch (error) { return { data: null, error, count: 0 }; }
      }
      const updated: Row[] = [];
      const events: LocalBusEvent[] = [];
      if (this.table === "tasks") {
        const has = (key: string) => Object.prototype.hasOwnProperty.call(this.payload, key);
        for (const row of rows) {
          if (!this.matches(row)) continue;
          if ((has("parent_task_id") && this.payload.parent_task_id !== row.parent_task_id) ||
            (["workspace_id", "project_id"].some(key => has(key) && this.payload[key] !== row[key]) &&
              (row.parent_task_id || rows.some(other => other.parent_task_id === row.id &&
                other.project_id === row.project_id && other.workspace_id === row.workspace_id)))) {
            return { data: null, error: { message: "Subtasks must stay with their parent project." }, count: 0 };
          }
          if (row.parent_task_id && this.payload.assignee_id && this.payload.assignee_id !== row.assignee_id) {
            try {
              const { people } = childTaskScope(tables, { workspaceId: row.workspace_id, projectId: row.project_id, taskId: row.id });
              if (!people.some(person => person.id === this.payload.assignee_id)) throw new Error();
            } catch {
              return { data: null, error: { message: "Choose an active member of this project." }, count: 0 };
            }
          }
        }
      }
      for (const row of rows) {
        if (this.matches(row)) {
          const old = { ...row };
          Object.assign(row, this.payload);
          updated.push(row);
          events.push({ table: this.table, eventType: 'UPDATE', new: { ...row }, old });
        }
      }
      if (planningDueChange) {
        try { localStorage.setItem(DB_KEY, JSON.stringify(tables)); }
        catch (error) { return { data: null, error, count: 0 }; }
      } else saveDb(tables);
      for (const e of events) emitLocalEvent(e);
      const data = this.isSingle || this.isMaybeSingle ? updated[0] ?? null : updated;
      return { data, error: null, count: updated.length };
    }

    if (this.action === 'delete') {
      const removed = rows.filter((r) => this.matches(r));
      tables[this.table] = rows.filter((r) => !this.matches(r));
      saveDb(tables);
      for (const row of removed) {
        emitLocalEvent({ table: this.table, eventType: 'DELETE', new: null, old: { ...row } });
      }
      return { data: null, error: null, count: rows.length - tables[this.table].length };
    }

    let result = rows.filter((r) => this.matches(r));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      result = [...result].sort((a, b) => {
        const av = a[col]; const bv = b[col];
        if (av === bv) return 0;
        const cmp = av < bv ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitCount) result = result.slice(0, this.limitCount);
    const data = this.isSingle || this.isMaybeSingle ? result[0] ?? null : result;
    // Callers own their results as before; don't share mutable nested rows
    // with other queries or with writes.
    return { data: snapshot ? structuredClone(data) : data, error: null, count: result.length };
  }

  then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
  catch(onrejected?: (reason: any) => any) {
    return Promise.resolve(this.execute()).catch(onrejected);
  }
}

/**
 * Demo auth — the user has explicitly kept the demo user for this phase.
 * Every method resolves with the demo identity; real Firebase Auth wiring
 * replaces this object in a later phase without changing call sites.
 */
export const localAuth = {
  async getUser() { return { data: { user: DEMO_USER }, error: null }; },
  async getSession() { return { data: { session: DEMO_SESSION }, error: null }; },
  onAuthStateChange(callback: (event: string, session: any) => void) {
    setTimeout(() => { try { callback('SIGNED_IN', DEMO_SESSION); } catch { /* noop */ } }, 10);
    return { data: { subscription: { unsubscribe: () => undefined } } };
  },
  async signInWithPassword(_credentials: any) {
    return { data: { user: DEMO_USER, session: DEMO_SESSION }, error: null };
  },
  async signUp(_credentials: any) {
    return { data: { user: DEMO_USER, session: DEMO_SESSION }, error: null };
  },
  async signInWithOAuth(opts: any) {
    if (opts?.options?.redirectTo) window.location.href = opts.options.redirectTo;
    return { data: { provider: opts?.provider || 'google', url: opts?.options?.redirectTo || '/dashboard' }, error: null };
  },
  async signOut() { return { error: null }; },
  async resetPasswordForEmail(_email: string) { return { data: {}, error: null }; },
  async updateUser(_attrs: any) { return { data: { user: DEMO_USER }, error: null }; },
  mfa: {
    async listFactors() { return { data: { all: [], totp: [], phone: [] }, error: null }; },
    async enroll(_params: any) {
      return { data: null, error: new Error('MFA enrolment is not available in demo mode — it arrives with real Firebase Auth.') };
    },
    async challenge(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async verify(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async unenroll(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async getAuthenticatorAssuranceLevel() { return { data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }; },
  },
};

/**
 * Realtime channels over the local event bus.
 *
 * Mirrors the query-builder surface pages already use:
 *   client.channel(name)
 *     .on('postgres_changes', { event, schema, table, filter }, cb)
 *     .subscribe()
 *   client.removeChannel(channel)
 * `filter` is a single PostgREST eq filter, e.g. "channel_id=eq.<id>".
 * Callbacks receive { eventType, new, old, table, schema }.
 */
interface ChannelHandler {
  type: string;
  config: { event?: string; schema?: string; table?: string; filter?: string };
  cb: (payload: any) => void;
}

export function parseEqFilter(filter?: string): { col: string; val: string } | null {
  if (!filter) return null;
  const m = /^([^=]+)=eq\.(.*)$/.exec(filter.trim());
  return m ? { col: m[1], val: m[2] } : null;
}

export function localChannel(_name: string) {
  const handlers: ChannelHandler[] = [];
  let busUnsubscribe: (() => void) | null = null;

  const dispatch = (event: LocalBusEvent) => {
    for (const h of handlers) {
      if (h.type !== 'postgres_changes') continue;
      if (h.config.table && h.config.table !== event.table) continue;
      if (h.config.event && h.config.event !== '*' && h.config.event !== event.eventType) continue;
      const parsed = parseEqFilter(h.config.filter);
      if (parsed) {
        const row = event.new ?? event.old;
        if (!row || String(row[parsed.col]) !== parsed.val) continue;
      }
      try {
        h.cb({
          eventType: event.eventType,
          new: event.new,
          old: event.old,
          table: event.table,
          schema: h.config.schema ?? 'public',
        });
      } catch { /* listener errors must not break the bus */ }
    }
  };

  const channel: any = {
    on(type: string, config: ChannelHandler['config'], cb: ChannelHandler['cb']) {
      handlers.push({ type, config: config ?? {}, cb });
      return channel;
    },
    subscribe(cb?: (status: string) => void) {
      if (!busUnsubscribe) busUnsubscribe = subscribeLocalBus(dispatch);
      if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
      return channel;
    },
    unsubscribe() {
      if (busUnsubscribe) { busUnsubscribe(); busUnsubscribe = null; }
      return Promise.resolve('ok');
    },
  };
  return channel;
}

/** Deregisters a local channel's bus listener (used by backend removeChannel). */
export async function localRemoveChannel(channel: any): Promise<void> {
  if (channel && typeof channel.unsubscribe === 'function') {
    await channel.unsubscribe();
  }
}

/**
 * Local storage surface — REAL blob storage for demo mode (Phase 4d).
 *
 * Bytes are kept in an IndexedDB database (`flowsync-local-storage`,
 * store `blobs`) keyed by `{bucket}/{path}`, so uploads survive reloads
 * just like the Firestore surface's objects survive in Firebase Storage.
 * When IndexedDB is unavailable (jsdom tests, privacy mode, …) it falls
 * back to an in-memory Map with identical behaviour, scoped to the
 * session — uploads then last only until the tab closes.
 *
 * getPublicUrl returns the durable pseudo-URL
 * `flowsync-local://{bucket}/{path}` — that is what rows store in local
 * mode; storage.ts resolveDisplayUrl() turns it back into a live object
 * URL (via createSignedUrl) on read. See src/lib/storagePaths.ts.
 */
const STORAGE_DB_NAME = 'flowsync-local-storage';
const STORAGE_STORE_NAME = 'blobs';

const memoryBlobs = new Map<string, Blob>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(STORAGE_DB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORAGE_STORE_NAME)) {
            req.result.createObjectStore(STORAGE_STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

function idbRequest<T>(run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return openBlobDb().then((dbHandle) => {
    if (!dbHandle) return undefined;
    return new Promise<T | undefined>((resolve) => {
      try {
        const tx = dbHandle.transaction(STORAGE_STORE_NAME, 'readwrite');
        const req = run(tx.objectStore(STORAGE_STORE_NAME));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  });
}

async function blobPut(key: string, blob: Blob): Promise<void> {
  memoryBlobs.set(key, blob);
  await idbRequest((store) => store.put(blob, key));
}

async function blobGet(key: string): Promise<Blob | undefined> {
  const cached = memoryBlobs.get(key);
  if (cached) return cached;
  const fromIdb = await idbRequest<Blob>((store) => store.get(key) as IDBRequest<Blob>);
  if (fromIdb) memoryBlobs.set(key, fromIdb);
  return fromIdb;
}

async function blobDelete(key: string): Promise<void> {
  memoryBlobs.delete(key);
  await idbRequest((store) => store.delete(key));
}

async function blobKeys(): Promise<string[]> {
  const keys = new Set<string>(memoryBlobs.keys());
  const idbKeys = await idbRequest<IDBValidKey[]>((store) => store.getAllKeys() as IDBRequest<IDBValidKey[]>);
  for (const k of idbKeys ?? []) keys.add(String(k));
  return [...keys];
}

export const localStorageSurface = {
  async listBuckets() { return { data: [{ id: 'files', name: 'files', public: false }], error: null }; },
  async createBucket(name: string) { return { data: { name }, error: null }; },
  from(bucket: string) {
    const keyFor = (path: string) => `${bucket}/${path}`;
    return {
      upload: async (path: string, file: any) => {
        try {
          const blob: Blob = file instanceof Blob ? file : new Blob([file]);
          await blobPut(keyFor(path), blob);
          return { data: { path, fullPath: path, id: path }, error: null };
        } catch (err: any) {
          return { data: null, error: { message: err?.message ?? String(err) } };
        }
      },
      getPublicUrl: (path: string) => ({ data: { publicUrl: `flowsync-local://${bucket}/${path}` } }),
      createSignedUrl: async (path: string) => {
        const blob = await blobGet(keyFor(path));
        if (!blob) {
          return { data: null, error: { message: `Object not found in local storage: ${path}` } };
        }
        let signedUrl: string;
        try {
          signedUrl = URL.createObjectURL(blob);
        } catch {
          // jsdom and some embeds lack URL.createObjectURL — fall back to
          // the durable pseudo-URL, which resolveDisplayUrl understands.
          signedUrl = `flowsync-local://${bucket}/${path}`;
        }
        return { data: { signedUrl, signedURL: signedUrl }, error: null };
      },
      list: async (prefix?: string) => {
        const fullPrefix = prefix ? keyFor(prefix) : `${bucket}/`;
        const keys = (await blobKeys()).filter((k) => k.startsWith(fullPrefix));
        return {
          data: keys.map((k) => {
            const path = k.slice(bucket.length + 1);
            return { name: path.split('/').pop() ?? path, id: k };
          }),
          error: null,
        };
      },
      remove: async (paths: string[]) => {
        for (const p of paths) await blobDelete(keyFor(p));
        return { data: paths.map((name) => ({ name })), error: null };
      },
      download: async (path: string) => {
        const blob = await blobGet(keyFor(path));
        if (!blob) {
          return { data: null, error: new Error(`Object not found in local storage: ${path}`) };
        }
        return { data: blob, error: null };
      },
    };
  },
};

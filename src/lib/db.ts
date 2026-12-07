import { checkPayrollRows } from "./backend/payrollWrites";
import { sortTaskSteps } from "./taskSteps";
import { leaveRequestHandoffPath } from "./leaveRequestHandoff";
import { backendMode, db as client, createPayrollDraft, finalisePayroll } from './backend';
import { listLocalProjectsWithMembers } from "./backend/localProjectMembers";
import { isPagesDemo } from './appRouting';
import { canPlanSopReview, isSopReviewDate, type SopReviewInput } from './sopReview';
import { verifyWorkspaceRole } from './backend/workspaceMembership';
import { resolveMentionedMembers } from './messageMentions';
import { nextDueDate } from './recurrence';
import { deleteFile as deleteStorageObject } from './storage';
import { extractStoragePath } from './storagePaths';
import type { Reminder, ReminderSchedule, Subtask, TimeEntry, DailyLog, LeaveType, LeaveRequest, LeaveBalance, LeaveBalanceSummary, PayProfile, SalaryComponent, PayrollRun, PayrollItem, PayrollItemLine, Payslip, Advance, SopDocument, Profile, AIConversation, AIMessage, IntegrationRecord, ApiKeyRecord } from './database.types';
import { catalogueById, effectiveStatus, generateSecret, hashSecret, runVerification, type IntegrationDef, type IntegrationStatus, type VerificationOutcome } from './integrations';
import { entryElapsedSeconds, localDateKey } from './time';
import { DEFAULT_LEAVE_TYPES, computeBalances, computeLeaveDays, findBlockingOverlap, validateLeaveDates } from './leave';
import { buildRunCsv, componentValue, computePayrollItem, monthPeriod, overtimeHoursForPeriod, summariseItems, trackedHoursInPeriod, unpaidLeaveDaysInPeriod, workingDaysInPeriod } from './payroll';
import { buildDefaultPlans, computeInvoiceAmount, periodEndFor, planPriceForCycle, type BillingCycle, type BillingInvoice, type BillingPlan, type Subscription } from './billing';

// ── Shared helpers (Phase 4a) ───────────────────────────────────────────────

async function getCurrentUser(): Promise<any> {
  const { data: { user } } = await client.auth.getUser();
  return user ?? null;
}

/**
 * Upserts a field patch onto the current user's channel_members row for a
 * channel, inserting the row (with workspace_id looked up from the channel,
 * so Firestore rules' scope checks pass) when it does not exist yet.
 */
async function patchMyChannelMember(channelId: string, userId: string, patch: Record<string, any>) {
  const { data: existing, error: findError } = await client.from('channel_members')
    .select('id').eq('channel_id', channelId).eq('user_id', userId).maybeSingle();
  if (findError) throw findError;
  if (existing) {
    const { error } = await client.from('channel_members').update(patch).eq('id', existing.id);
    if (error) throw error;
    return;
  }
  const { data: channel, error: channelError } = await client.from('channels')
    .select('workspace_id').eq('id', channelId).maybeSingle();
  if (channelError) throw channelError;
  const { error } = await client.from('channel_members').insert([{
    channel_id: channelId,
    user_id: userId,
    workspace_id: channel?.workspace_id ?? null,
    ...patch,
  }]);
  if (error) throw error;
}

/**
 * Phase 4d: the storage path for a files / screen_recordings row —
 * the canonical storage_path when present, otherwise recovered from the
 * stored display value (file_url / url) so legacy rows still clean up.
 */
function storagePathForRow(row: any): string | null {
  if (!row) return null;
  if (row.storage_path) return row.storage_path as string;
  return extractStoragePath(row.file_url ?? row.url ?? null);
}

/** Deletes a row's storage object (if it has one). Throws on failure. */
async function deleteRowStorageObject(row: any): Promise<void> {
  const path = storagePathForRow(row);
  if (path) await deleteStorageObject(path);
}

function generateInviteToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Invite email delivery. The real sending happens server-side (the
 * onInviteCreated Firestore trigger in functions/src/email.ts emails the
 * invitee when a workspace_invites doc is created in Firebase mode). This
 * client helper additionally POSTs to a configured functions endpoint when
 * VITE_FUNCTIONS_BASE_URL is set on a non-demo backend. Local and
 * GitHub Pages demo invitations remain link-only regardless of configuration.
 */
async function requestInviteEmail(invite: Record<string, any>): Promise<{ sent: boolean }> {
  if (isPagesDemo || backendMode === 'local') return { sent: false };
  const base = import.meta.env.VITE_FUNCTIONS_BASE_URL as string | undefined;
  if (!base) {
    console.log('[invites] email sending not configured — invite link only');
    return { sent: false };
  }
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/sendInviteEmail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: invite.email,
        name: invite.name,
        workspace_id: invite.workspace_id,
        token: invite.token,
        link: `/invite/${invite.token}`,
      }),
    });
    return { sent: res.ok };
  } catch (err) {
    console.warn('[invites] invite email request failed:', err);
    return { sent: false };
  }
}

/**
 * Notification generation for a newly created channel message (Phase 4a):
 * @mentions (respecting 'mute') and 'all'-preference members. Default pref
 * (no value) is 'mentions' in channels and 'all' for explicit DM members.
 * Callers isolate failure so it never breaks sending the message itself.
 */
async function generateMessageNotifications(message: any) {
  const channelId = message?.channel_id;
  const authorId = message?.user_id;
  if (typeof channelId !== 'string' || !channelId || typeof authorId !== 'string' ||
      (await getCurrentUser())?.id !== authorId) return;
  const content: string = typeof message.content === 'string' ? message.content : '';

  const { data: channel, error: channelError } = await client.from('channels')
    .select('workspace_id, is_private, is_direct, is_archived').eq('id', channelId).maybeSingle();
  const workspaceId = channel?.workspace_id;
  if (channelError || typeof workspaceId !== 'string' || !workspaceId || channel.is_archived ||
      (message.workspace_id != null && message.workspace_id !== workspaceId)) return;

  const isDirect = channel.is_direct === true;
  const isPublic = channel.is_private === false && (channel.is_direct === false || channel.is_direct == null);
  const { data: wsMembers, error: workspaceError } = await client.from('workspace_members')
    .select('user_id, status').eq('workspace_id', workspaceId);
  if (workspaceError || !Array.isArray(wsMembers)) return;
  const roster = new Set<string>(
    wsMembers.filter((member) => typeof member.user_id === 'string' && member.user_id &&
      !['pending', 'invited', 'inactive', 'suspended', 'removed', 'revoked'].includes(String(member.status ?? '').toLowerCase()))
      .map((member) => member.user_id),
  );
  if (!roster.has(authorId)) return;

  const { data: chanMembers, error: membershipError } = await client.from('channel_members')
    .select('user_id, workspace_id, notification_pref').eq('channel_id', channelId);
  if (membershipError || !Array.isArray(chanMembers)) return;
  const explicitMembers = new Set<string>();
  const prefs = new Map<string, string>();
  for (const member of chanMembers) {
    // Some legacy DM membership rows omit workspace_id. An exact channel row
    // plus an exact active workspace roster entry still establishes scope.
    if (!roster.has(member.user_id) || (member.workspace_id != null && member.workspace_id !== workspaceId)) continue;
    explicitMembers.add(member.user_id);
    if (member.notification_pref) prefs.set(member.user_id, member.notification_pref);
  }
  if (!isPublic && !explicitMembers.has(authorId)) return;
  const memberIds = new Set(isPublic ? roster : explicitMembers);
  memberIds.delete(authorId);
  if (!memberIds.size) return;

  const nameById = new Map<string, string>();
  const profileIds = [authorId, ...memberIds];
  for (let offset = 0; offset < profileIds.length; offset += 25) {
    const { data: profiles } = await client.from('profiles').select('id, name').in('id', profileIds.slice(offset, offset + 25));
    for (const p of profiles ?? []) if (typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim()) nameById.set(p.id, p.name.trim());
  }
  const authorName = nameById.get(authorId) ?? 'A teammate';

  const mentioned = resolveMentionedMembers(content, nameById);
  mentioned.delete(authorId);

  const preview = isPublic ? (content.length > 80 ? `${content.slice(0, 80)}…` : content)
    : isDirect ? 'Open Messages to view this update.' : 'Open Channels to view this update.';
  const destination = isDirect ? '/messages' : '/channels';
  const rows: any[] = [];
  const notified = new Set<string>();
  for (const userId of mentioned) {
    if (prefs.get(userId) === 'mute') continue;
    rows.push({
      workspace_id: workspaceId, user_id: userId, type: 'mention',
      title: isPublic ? `${authorName} mentioned you` : 'You were mentioned', content: preview, link: destination, is_read: false,
    });
    notified.add(userId);
  }
  for (const userId of memberIds) {
    if (notified.has(userId)) continue;
    if ((prefs.get(userId) ?? (isDirect ? 'all' : 'mentions')) === 'all') {
      rows.push({
        workspace_id: workspaceId, user_id: userId, type: 'message',
        title: isPublic ? `New message from ${authorName}` : 'New message', content: preview, link: destination, is_read: false,
      });
      notified.add(userId);
    }
  }
  if (rows.length > 0) {
    const { error } = await client.from('notifications').insert(rows);
    if (error) throw error;
  }
}

/**
 * Pure progress math for one project's task list (Phase 4b): a task counts
 * as done when its status is 'Done' (case-insensitive); percent is rounded
 * and 0 for an empty list.
 */
/**
 * Normalise a reminders row (Phase 4c): legacy/local-seed rows store the full
 * ISO timestamp in due_date. Split it into due_date (YYYY-MM-DD) + due_time
 * (HH:MM:SS) when due_time is missing, so consumers always see the split
 * shape declared in database.types.ts.
 */
function normaliseReminderRow(row: any): any {
  if (!row) return row;
  const out = { ...row };
  if (typeof out.due_date === 'string' && out.due_date.includes('T')) {
    const [datePart, timePart] = out.due_date.split('T');
    out.due_date = datePart;
    if (!out.due_time && timePart) {
      const m = /^(\d{2}:\d{2}(?::\d{2})?)/.exec(timePart);
      if (m) out.due_time = m[1].length === 5 ? `${m[1]}:00` : m[1];
    }
  }
  return out;
}

/** Insert reminder_schedules rows for a reminder, copying its scope fields. */
async function insertReminderSchedules(reminder: any, schedules: any[]): Promise<any[]> {
  const rows = schedules.map((s: any) => ({
    ...(s.id ? { id: s.id } : {}),
    reminder_id: reminder.id,
    workspace_id: reminder.workspace_id,
    user_id: reminder.user_id,
    schedule_type: s.schedule_type,
    notify_at: s.notify_at,
    is_notified: s.is_notified ?? false,
  }));
  const { data, error } = await client.from('reminder_schedules').insert(rows).select();
  if (error) throw error;
  return data ?? rows;
}

async function listReminderSchedules(reminderId: string): Promise<any[]> {
  const { data, error } = await client.from('reminder_schedules').select('*').eq('reminder_id', reminderId);
  if (error) throw error;
  return data ?? [];
}

/** Phase 4f: profile id → display name, for client-side enrichment. */
async function profileNameMap(): Promise<Map<string, string>> {
  const { data, error } = await client.from('profiles').select('id, name, full_name');
  if (error) throw error;
  const map = new Map<string, string>();
  for (const p of data ?? []) if (p.id) map.set(p.id, p.name ?? p.full_name ?? '');
  return map;
}

// Firestore-generated identifiers live in the document path, not an id field.
function payrollDoc(table: string, id: string) {
  const q = client.from(table);
  return backendMode === "firebase" ? q.eqDocumentId(id) : q.eq("id", id);
}
async function payrollPeople(ids: string[]): Promise<Map<string, any>> {
  if (!ids.length) return new Map();
  if (backendMode === "local") {
    const { data, error } = await client.from("profiles").select("id, name, full_name, email");
    if (error) throw error;
    return new Map((data ?? []).map((row: any) => [row.id, row]));
  }
  const rows = await Promise.all([...new Set(ids)].map(async id => {
    const { data } = await payrollDoc("profiles", id).select().maybeSingle();
    return [id, data] as const;
  }));
  return new Map(rows);
}
async function payrollNames(ids: string[]) {
  return new Map([...await payrollPeople(ids)].map(([id, row]) => [id, row?.name ?? row?.full_name ?? null]));
}
function byPayrollCreated(rows: any[], descending = false) {
  return [...rows].sort((a, b) => (descending ? -1 : 1) * String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

/** Phase 4f: attach type_name / user_name / approver_name to leave requests. */
async function enrichLeaveRequests(rows: any[], workspaceId: string): Promise<LeaveRequest[]> {
  if (!rows || rows.length === 0) return [];
  const { data: types, error } = await client.from('leave_types').select('*').eq('workspace_id', workspaceId);
  if (error) throw error;
  const typeName = new Map<string, string>((types ?? []).map((t: any) => [t.id, t.name]));
  const names = await profileNameMap();
  return rows.map((r) => ({
    ...r,
    type_name: typeName.get(r.leave_type_id) ?? null,
    user_name: names.get(r.user_id) ?? null,
    approver_name: r.approver_id ? names.get(r.approver_id) ?? null : null,
  })) as LeaveRequest[];
}

/** Phase 4h: attach the author's profile as `profiles` to SOP docs (client-side — no join selects). */
async function enrichSopAuthors(rows: any[]): Promise<SopDocument[]> {
  const docs = (rows ?? []) as SopDocument[];
  if (docs.length === 0) return docs;
  const ids = [...new Set(docs.map((d) => d.created_by).filter((id): id is string => !!id))];
  if (ids.length === 0) return docs;
  const { data, error } = await client.from('profiles').select('*').in('id', ids);
  if (error) throw error;
  const byId = new Map<string, Profile>((data ?? []).map((p: any) => [p.id, p as Profile]));
  return docs.map((d) => (d.created_by && byId.has(d.created_by) ? { ...d, profiles: byId.get(d.created_by) } : d));
}

export function computeProjectProgress(tasks: Array<{ status?: string | null }>) {
  const total = tasks.length;
  const done = tasks.filter((t) => (t.status ?? '').toLowerCase() === 'done').length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  return { total, done, percent };
}

/** Phase 4j: first integration row for (workspace, provider), or null. */
async function findIntegrationRow(workspaceId: string, provider: string): Promise<IntegrationRecord | null> {
  const { data, error } = await client.from('integrations')
    .select('*').eq('workspace_id', workspaceId).eq('provider', provider);
  if (error) throw error;
  const rows = (data ?? []) as IntegrationRecord[];
  return rows[0] ?? null;
}

/**
 * Phase 4j: persists a verification outcome onto an integration row.
 * 'verified' → status 'verified'; 'failed' → status 'error'; 'inconclusive'
 * → status 'configured', except that an inconclusive re-check must not
 * downgrade a row that was previously verified.
 */
async function applyVerificationResult(
  row: IntegrationRecord,
  result: { outcome: VerificationOutcome; detail: string },
): Promise<IntegrationRecord> {
  const now = new Date().toISOString();
  const status = result.outcome === 'verified'
    ? 'verified'
    : result.outcome === 'failed'
      ? 'error'
      : row.status === 'verified' ? 'verified' : 'configured';
  const patch: Record<string, any> = {
    status,
    config: {
      ...(row.config ?? {}),
      verification: { status: result.outcome, checked_at: now, detail: result.detail },
    },
    updated_at: now,
  };
  const { data: resultRows, error } = await client.from('integrations').update(patch).eq('id', row.id).select();
  if (error) throw error;
  return (resultRows?.[0] ?? { ...row, ...patch }) as IntegrationRecord;
}

/** Phase 4k: current member count for a workspace (0 when none). */
async function billingMemberCount(workspaceId: string): Promise<number> {
  const { data, error } = await client.from('workspace_members').select('id').eq('workspace_id', workspaceId);
  if (error) throw error;
  return (data ?? []).length;
}

/** Phase 4k: the workspace's organization_id when its row carries one, else null. */
async function billingOrganizationId(workspaceId: string): Promise<string | null> {
  try {
    const { data } = await client.from('workspaces').select('organization_id').eq('id', workspaceId).maybeSingle();
    return (data as any)?.organization_id ?? null;
  } catch {
    return null;
  }
}

async function setNotificationRead(id: string, workspaceId: string, userId: string, isRead: boolean) {
  if (!workspaceId || !userId || (await getCurrentUser())?.id !== userId) throw new Error('Sign in to access your notifications');
  const { data: result, error } = await client.from('notifications').update({ is_read: isRead }).eq('id', id).eq('workspace_id', workspaceId).eq('user_id', userId).select();
  if (error) throw error;
  return result?.[0];
}

export const db = {
  client,

  // ── Projects ──────────────────────────────────────────────────────────────
  projects: {
    list: async (workspaceId: string) => {
      if (backendMode === "local") return listLocalProjectsWithMembers(workspaceId);
      const { data, error } = await client.from('projects').select('*, project_members(user_id, profiles(name, avatar_url))').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('projects').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('projects').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('projects').delete().eq('id', id);
      if (error) throw error;
    },
    progress: async (workspaceId: string) => {
      const { data: projects, error: projectError } = await client.from('projects').select('id').eq('workspace_id', workspaceId);
      if (projectError) throw projectError;
      const result: Record<string, { total: number; done: number; percent: number }> = {};
      if (!projects || projects.length === 0) return result;
      const projectIds = projects.map((p: any) => p.id);
      const { data: tasks, error } = await client.from('tasks').select('project_id, status').in('project_id', projectIds);
      if (error) throw error;
      for (const project of projects) {
        result[project.id] = computeProjectProgress((tasks ?? []).filter((t: any) => t.project_id === project.id));
      }
      return result;
    },
    members: {
      list: async (projectId: string) => {
        const { data, error } = await client.from('project_members').select('*, profiles:user_id(name, avatar_url)').eq('project_id', projectId);
        if (error) throw error;
        return data;
      },
      add: async (projectId: string, userId: string, workspaceId?: string) => {
        const { error } = await client.from('project_members').insert([{ project_id: projectId, user_id: userId, ...(workspaceId ? { workspace_id: workspaceId } : {}) }]);
        if (error && error.code !== '23505') throw error; // ignore duplicate
      },
      remove: async (id: string) => {
        const { error } = await client.from('project_members').delete().eq('id', id);
        if (error) throw error;
      }
    }
  },

  // ── Tasks ─────────────────────────────────────────────────────────────────
  tasks: {
    list: async (projectId: string) => {
      const { data, error } = await client.from('tasks').select('*, profiles:assignee_id(name, avatar_url)').eq('project_id', projectId).order('position', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('tasks').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      let patch = data;
      // A status or project edited outside the board must not leave behind
      // a column belonging to a different stage/project. A caller supplying
      // column_id explicitly owns the full placement (e.g. board drag).
      const explicitColumn = Object.prototype.hasOwnProperty.call(data, 'column_id');
      const changesProject = Object.prototype.hasOwnProperty.call(data, 'project_id');
      if (!explicitColumn && (typeof data.status === 'string' || changesProject)) {
        const { data: task, error: taskError } = await client.from('tasks')
          .select('project_id, status, column_id').eq('id', id).maybeSingle();
        if (taskError) throw taskError;
        if (!task) throw new Error("Update failed or unauthorized");
        const projectId = changesProject ? data.project_id : task.project_id;
        const status = String(typeof data.status === 'string' ? data.status : task.status || '').trim().toLowerCase();
        // Prefer the current column if it still represents this stage. That
        // keeps repeated updates stable even if legacy columns share a label.
        const columns = projectId ? (await db.kanbanColumns.list(projectId)) ?? [] : [];
        const matching = columns.filter((column: any) =>
          status && String(column.status_key || column.name || '').trim().toLowerCase() === status);
        const target = matching.find((column: any) => column.id === task.column_id) ?? matching[0];
        patch = { ...data, column_id: target?.id ?? null };
      }
      const { data: result, error } = await client.from('tasks').update(patch).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('tasks').delete().eq('id', id);
      if (error) throw error;
    },
    listWorkspaceTasks: async (workspaceId: string) => {
      const { data: projects, error: projectError } = await client.from('projects').select('id').eq('workspace_id', workspaceId);
      if (projectError) throw projectError;
      if (!projects || projects.length === 0) return [];
      const projectIds = projects.map((p: any) => p.id);
      const { data, error } = await client.from('tasks').select('*, projects(name), profiles:assignee_id(name, avatar_url)').in('project_id', projectIds).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    // Kanban drag-and-drop: a move is just a task update of the placement
    // fields (same semantics and failure mode as tasks.update).
    move: async (id: string, data: { column_id?: string | null; status?: string; position?: number }) => {
      const { data: result, error } = await client.from('tasks').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    }
  },

  // ── Kanban Columns ────────────────────────────────────────────────────────
  kanbanColumns: {
    list: async (projectId: string) => {
      const { data, error } = await client.from('kanban_columns').select('*').eq('project_id', projectId).order('position', { ascending: true });
      if (error) throw error;
      return data;
    },
    ensureDefaults: async (projectId: string, workspaceId: string) => {
      const { data: existing, error } = await client.from('kanban_columns').select('*').eq('project_id', projectId).order('position', { ascending: true });
      if (error) throw error;
      if (existing && existing.length > 0) return existing;
      const defaults = ['To Do', 'In Progress', 'In Review', 'Done'].map((name, i) => ({
        project_id: projectId,
        workspace_id: workspaceId,
        name,
        status_key: name,
        position: i,
      }));
      const { data: created, error: insertError } = await client.from('kanban_columns').insert(defaults).select();
      if (insertError) throw insertError;
      return created;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('kanban_columns').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('kanban_columns').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('kanban_columns').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Subtasks ─────────────────────────────────────────────────────────
  subtasks: {
    list: async (taskId: string, workspaceId?: string) => {
      // Firestore orderBy drops rows without the ordered field. Read all steps
      // for this task in scope, then sort both newer and historical rows.
      let query = client.from('subtasks').select('*').eq('task_id', taskId);
      if (backendMode === 'firebase') {
        if (!workspaceId) throw new Error("A workspace is required to load steps.");
        query = query.eq('workspace_id', workspaceId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return sortTaskSteps((data ?? []).filter((row: Subtask) => !workspaceId || !row.workspace_id || row.workspace_id === workspaceId));
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('subtasks').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, taskId: string, data: any, workspaceId?: string) => {
      let query = client.from('subtasks').update(data).eq('task_id', taskId);
      if (backendMode === 'firebase') {
        if (!workspaceId) throw new Error("A workspace is required to update steps.");
        query = query.eqDocumentId(id).eq('workspace_id', workspaceId);
      } else {
        query = query.eq('id', id);
      }
      const { data: result, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (!result) throw new Error("This step is no longer available.");
      return result;
    },
    delete: async (id: string, taskId: string, workspaceId?: string) => {
      let query = client.from('subtasks').delete().eq('task_id', taskId);
      if (backendMode === 'firebase') {
        if (!workspaceId) throw new Error("A workspace is required to delete steps.");
        query = query.eqDocumentId(id).eq('workspace_id', workspaceId);
      } else {
        query = query.eq('id', id);
      }
      const { error, count } = await query;
      if (error) throw error;
      if (count === 0) throw new Error("This step is no longer available.");
    }
  },

  // ── Task Comments ─────────────────────────────────────────────────────────
  taskComments: {
    list: async (taskId: string) => {
      const { data, error } = await client.from('task_comments').select('*, profiles:user_id(name, avatar_url)').eq('task_id', taskId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('task_comments').insert([data]).select();
      if (error) throw error;
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('task_comments').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Task Attachments ──────────────────────────────────────────────────────
  taskAttachments: {
    list: async (taskId: string) => {
      const { data, error } = await client.from('task_attachments').select('*').eq('task_id', taskId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('task_attachments').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    delete: async (id: string) => {
      const { error } = await client.from('task_attachments').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Channels ──────────────────────────────────────────────────────────────
  channels: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('channels')
        .select('*, channel_members(user_id), messages(created_at)')
        .eq('workspace_id', workspaceId)
        .eq('is_direct', false)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    listDirect: async (workspaceId: string) => {
      const { data: { user } } = await client.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const { data: memberChannels, error: memberError } = await client.from('channel_members').select('channel_id').eq('user_id', user.id);
      if (memberError) throw memberError;
      if (!memberChannels || memberChannels.length === 0) return [];
      const channelIds = memberChannels.map((mc: any) => mc.channel_id);
      const { data, error } = await client.from('channels')
        .select('*, channel_members(user_id, profiles(name, avatar_url)), messages(created_at)')
        .eq('workspace_id', workspaceId)
        .eq('is_direct', true)
        .in('id', channelIds);
      if (error) throw error;
      if (backendMode !== 'local' || !Array.isArray(data) || !data.length) return data;
      // Demo rows do not hydrate the member and profile embeds used by the DM list.
      const { data: members, error: membersError } = await client.from('channel_members')
        .select('channel_id, user_id, workspace_id').in('channel_id', data.map((channel) => channel.id));
      if (membersError) throw membersError;
      const scopedMembers = (members ?? []).filter((member) => member.workspace_id == null || member.workspace_id === workspaceId);
      const { data: profiles, error: profilesError } = await client.from('profiles')
        .select('id, name, avatar_url').in('id', [...new Set(scopedMembers.map((member) => member.user_id))]);
      if (profilesError) throw profilesError;
      const profileById = new Map<string, { name?: string; avatar_url?: string }>((profiles ?? []).map((profile) => [
        profile.id, { name: profile.name, avatar_url: profile.avatar_url },
      ]));
      const membersByChannel = new Map<string, { user_id: string; profiles?: { name?: string; avatar_url?: string } }[]>();
      for (const member of scopedMembers) {
        const current = membersByChannel.get(member.channel_id) ?? [];
        current.push({ user_id: member.user_id, profiles: profileById.get(member.user_id) });
        membersByChannel.set(member.channel_id, current);
      }
      return data.map((channel) => ({ ...channel, channel_members: membersByChannel.get(channel.id) ?? [] }));
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('channels').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('channels').update(data).eq('id', id).select();
      if (error) throw error;
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('channels').delete().eq('id', id);
      if (error) throw error;
    },
    addMember: async (channelId: string, userId: string, workspaceId?: string) => {
      const { error } = await client.from('channel_members').insert([{ channel_id: channelId, user_id: userId, ...(workspaceId ? { workspace_id: workspaceId } : {}) }]);
      if (error && error.code !== '23505') throw error; // ignore duplicate
      if (workspaceId) {
        try {
          await client.from('notifications').insert([{
            workspace_id: workspaceId, user_id: userId, type: 'channel_invite',
            title: 'Added to a channel', content: 'You were added to a channel.',
            link: '/channels', is_read: false,
          }]);
        } catch (e) { console.error('Failed to notify channel invite:', e); }
      }
    },
    updateLastRead: async (channelId: string) => {
      const user = await getCurrentUser();
      if (!user) throw new Error("Not authenticated");
      await patchMyChannelMember(channelId, user.id, { last_read_at: new Date().toISOString() });
    },
    unreadCounts: async (workspaceId: string): Promise<Record<string, number>> => {
      const user = await getCurrentUser();
      if (!user) throw new Error("Not authenticated");
      const { data: channels, error } = await client.from('channels').select('id').eq('workspace_id', workspaceId);
      if (error) throw error;
      const { data: myMemberships, error: memberError } = await client.from('channel_members')
        .select('channel_id, last_read_at').eq('user_id', user.id);
      if (memberError) throw memberError;
      const lastReadByChannel = new Map<string, string>();
      for (const m of myMemberships ?? []) {
        if (m.channel_id) lastReadByChannel.set(m.channel_id, m.last_read_at ?? '1970-01-01T00:00:00.000Z');
      }
      const counts: Record<string, number> = {};
      for (const channel of channels ?? []) {
        const since = lastReadByChannel.get(channel.id) ?? '1970-01-01T00:00:00.000Z';
        const { data: msgs, error: msgError } = await client.from('messages')
          .select('user_id, created_at').eq('channel_id', channel.id);
        if (msgError) throw msgError;
        counts[channel.id] = (msgs ?? []).filter((m: any) => m.user_id !== user.id && (m.created_at ?? '') > since).length;
      }
      return counts;
    },
    setNotificationPref: async (channelId: string, pref: 'all' | 'mentions' | 'mute') => {
      const user = await getCurrentUser();
      if (!user) throw new Error("Not authenticated");
      await patchMyChannelMember(channelId, user.id, { notification_pref: pref });
    }
  },

  // ── Messages ──────────────────────────────────────────────────────────────
  messages: {
    list: async (channelId: string) => {
      const { data, error } = await client.from('messages')
        .select(`*, profiles:user_id(name, avatar_url), message_reactions(id, emoji, user_id, profiles(name)), parent:parent_id(id, content, profiles(name))`)
        .eq('channel_id', channelId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      if (backendMode !== 'local' || !Array.isArray(data) || !data.length) return data;
      // LocalQueryBuilder returns raw rows, not PostgREST-style relations.
      const { data: reactions, error: reactionError } = await client.from('message_reactions')
        .select('id, message_id, emoji, user_id').in('message_id', data.map((message) => message.id));
      if (reactionError) throw reactionError;
      const byMessage = new Map<string, typeof reactions>();
      for (const reaction of reactions ?? []) {
        const rows = byMessage.get(reaction.message_id) ?? [];
        rows.push(reaction);
        byMessage.set(reaction.message_id, rows);
      }
      return data.map((message) => ({ ...message, message_reactions: byMessage.get(message.id) ?? [] }));
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('messages').insert([data]).select().single();
      if (error) throw error;
      // Notification generation (mentions / 'all' prefs) — a failure here
      // must never fail the message send itself.
      try {
        await generateMessageNotifications({ ...data, ...(result ?? {}) });
      } catch (e) { console.error('Failed to generate message notifications:', e); }
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('messages').update(data).eq('id', id).select().single();
      if (error) throw error;
      return result;
    },
    delete: async (id: string) => {
      const { error } = await client.from('messages').delete().eq('id', id);
      if (error) throw error;
    },
    setReaction: async ({ workspaceId, channelId, userId, messageId, emoji, enabled }: {
      workspaceId: string; channelId: string; userId: string; messageId: string; emoji: string; enabled: boolean;
    }) => {
      if ((await getCurrentUser())?.id !== userId || !workspaceId || !channelId || !messageId) throw new Error('Sign in to react');
      if (!emoji || [...emoji].length > 16) throw new Error('Invalid emoji');
      const [{ data: channel, error: channelError }, { data: message, error: messageError }, { data: membership, error: membershipError }] = await Promise.all([
        client.from('channels').select('id, workspace_id, is_direct, is_private, is_archived').eq('id', channelId).eq('workspace_id', workspaceId).maybeSingle(),
        client.from('messages').select('id').eq('id', messageId).eq('channel_id', channelId).maybeSingle(),
        client.from('workspace_members').select('status').eq('workspace_id', workspaceId).eq('user_id', userId).limit(1).maybeSingle(),
      ]);
      if (channelError || messageError || membershipError || !channel || channel.is_archived || !message || !membership ||
        ['pending', 'invited', 'inactive', 'suspended', 'removed', 'revoked'].includes(String(membership.status ?? '').toLowerCase())) {
        throw new Error('This message is unavailable');
      }
      if (channel.is_direct === true || channel.is_private !== false) {
        const { data: member, error } = await client.from('channel_members').select('id, workspace_id')
          .eq('channel_id', channelId).eq('user_id', userId).limit(1).maybeSingle();
        if (error || !member || (member.workspace_id != null && member.workspace_id !== workspaceId)) throw new Error('This message is unavailable');
      }
      const scoped = () => client.from('message_reactions').eq('message_id', messageId).eq('user_id', userId).eq('emoji', emoji);
      if (!enabled) {
        const { error } = await scoped().delete();
        if (error) throw error;
        return null;
      }
      const { data: previous, error: readError } = await scoped().select('id, emoji, user_id').limit(1).maybeSingle();
      if (readError) throw readError;
      if (previous) return previous;
      const row = { id: [messageId, userId, emoji].map((part) => encodeURIComponent(part)).join('|'), workspace_id: workspaceId,
        channel_id: channelId, message_id: messageId, user_id: userId, emoji };
      const { error } = await client.from('message_reactions').upsert(row);
      if (error) throw error;
      return row;
    }
  },

  // ── Notifications ─────────────────────────────────────────────────────────
  notifications: {
    list: async (workspaceId: string, userId: string) => {
      if (!workspaceId || !userId || (await getCurrentUser())?.id !== userId) throw new Error('Sign in to access your notifications');
      const { data, error } = await client.from('notifications').select('*').eq('workspace_id', workspaceId).eq('user_id', userId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('notifications').insert([data]).select();
      if (error) throw error;
      return result[0];
    },
    setRead: setNotificationRead,
    markRead: (id: string, workspaceId: string, userId: string) =>
      setNotificationRead(id, workspaceId, userId, true),
    markAllRead: async (workspaceId: string, userId: string) => {
      if (!workspaceId || !userId || (await getCurrentUser())?.id !== userId) throw new Error('Sign in to access your notifications');
      const { error } = await client.from('notifications').update({ is_read: true }).eq('workspace_id', workspaceId).eq('user_id', userId);
      if (error) throw error;
    },
    delete: async (id: string, workspaceId: string, userId: string) => {
      if (!workspaceId || !userId || (await getCurrentUser())?.id !== userId) throw new Error('Sign in to access your notifications');
      const { error } = await client.from('notifications').delete().eq('id', id).eq('workspace_id', workspaceId).eq('user_id', userId);
      if (error) throw error;
    }
  },

  // ── Folders ───────────────────────────────────────────────────────────────
  folders: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('folders').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('folders').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('folders').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('folders').delete().eq('id', id);
      if (error) throw error;
    },
    /**
     * Phase 4d: deletes a folder, ALL descendant folders, and every file
     * in them — each file's storage object first, then the file rows,
     * then the folder rows (children before parents).
     * Returns { files, folders } counts of what was removed.
     */
    deleteCascade: async (id: string): Promise<{ files: number; folders: number }> => {
      const { data: root, error: rootError } = await client.from('folders').select('*').eq('id', id).maybeSingle();
      if (rootError) throw rootError;
      if (!root) throw new Error('Folder not found');

      const { data: allFolders, error: foldersError } = await client.from('folders')
        .select('*').eq('workspace_id', root.workspace_id);
      if (foldersError) throw foldersError;

      // Breadth-first collection of the folder + all descendants, with depth.
      const childrenByParent = new Map<string, any[]>();
      for (const f of allFolders ?? []) {
        if (f.parent_id) {
          const arr = childrenByParent.get(f.parent_id) ?? [];
          arr.push(f);
          childrenByParent.set(f.parent_id, arr);
        }
      }
      const collected: Array<{ id: string; depth: number }> = [{ id, depth: 0 }];
      const seen = new Set<string>([id]);
      for (let i = 0; i < collected.length; i++) {
        const current = collected[i];
        for (const child of childrenByParent.get(current.id) ?? []) {
          if (seen.has(child.id)) continue;
          seen.add(child.id);
          collected.push({ id: child.id, depth: current.depth + 1 });
        }
      }
      const folderIds = collected.map((c) => c.id);

      const { data: files, error: filesError } = await client.from('files')
        .select('*').in('folder_id', folderIds);
      if (filesError) throw filesError;
      const fileRows = files ?? [];

      // Storage objects first, then rows.
      for (const file of fileRows) await deleteRowStorageObject(file);
      if (fileRows.length > 0) {
        const { error } = await client.from('files').delete().in('id', fileRows.map((f: any) => f.id));
        if (error) throw error;
      }
      // Children before parents.
      for (const entry of [...collected].sort((a, b) => b.depth - a.depth)) {
        const { error } = await client.from('folders').delete().eq('id', entry.id);
        if (error) throw error;
      }
      return { files: fileRows.length, folders: folderIds.length };
    }
  },

  // ── Files ─────────────────────────────────────────────────────────────────
  files: {
    list: async (workspaceId: string, folderId?: string | null) => {
      let query = client.from('files').select('*').eq('workspace_id', workspaceId);
      if (folderId !== undefined) {
        if (folderId === null) query = query.is('folder_id', null);
        else query = query.eq('folder_id', folderId);
      }
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('files').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('files').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('files').delete().eq('id', id);
      if (error) throw error;
    },
    /**
     * Phase 4d: deletes a file row AND its storage object — storage
     * first (storage_path, or the path recovered from a legacy file_url),
     * then the row. Note: files.list(workspaceId) with folderId omitted
     * already returns every file in the workspace.
     */
    deleteWithStorage: async (id: string) => {
      const { data: row, error: findError } = await client.from('files').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!row) throw new Error('File not found');
      await deleteRowStorageObject(row);
      const { error } = await client.from('files').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Activity Logs ─────────────────────────────────────────────────────────
  activity: {
    log: async (workspaceId: string, action: string, entityType: string, entityId: string, details: any = {}) => {
      try {
        const { data: { user } } = await client.auth.getUser();
        if (!user) return;
        await client.from('activity_logs').insert({ workspace_id: workspaceId, user_id: user.id, action, entity_type: entityType, entity_id: entityId, details });
      } catch (e) { console.error("Failed to log activity:", e); }
    },
    listForEntity: async (entityId: string) => {
      const { data, error } = await client.from('activity_logs').select('*, profiles(name, avatar_url)').eq('entity_id', entityId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    }
  },

  // ── Calendar ──────────────────────────────────────────────────────────────
  calendar: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('calendar_events')
        .select('*, calendar_event_participants(user_id, status, profiles(name, avatar_url, email))')
        .eq('workspace_id', workspaceId)
        .order('start_time', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any, participants?: string[]) => {
      const { data: result, error } = await client.from('calendar_events').insert([data]).select().single();
      if (error) throw error;
      const newEvent = result;
      if (participants && participants.length > 0) {
        await client.from('calendar_event_participants').insert(participants.map(userId => ({ event_id: newEvent.id, user_id: userId, status: 'Pending' })));
        await client.from('notifications').insert(participants.map(userId => ({ workspace_id: data.workspace_id, user_id: userId, title: 'New Meeting Invitation', content: `You have been invited to ${newEvent.title}`, type: 'meeting', link: '/calendar' })));
      }
      return newEvent;
    },
    update: async (id: string, data: any, participants?: string[]) => {
      const { data: result, error } = await client.from('calendar_events').update(data).eq('id', id).select();
      if (error) throw error;
      const updatedEvent = result[0];
      if (participants !== undefined) {
        await client.from('calendar_event_participants').delete().eq('event_id', id);
        if (participants.length > 0) {
          await client.from('calendar_event_participants').insert(participants.map(userId => ({ event_id: id, user_id: userId, status: 'Pending' })));
        }
      }
      return updatedEvent;
    },
    delete: async (id: string) => {
      const { error } = await client.from('calendar_events').delete().eq('id', id);
      if (error) throw error;
    },
    updateParticipantStatus: async (eventId: string, status: string) => {
      const { data: { user } } = await client.auth.getUser();
      if (!user) return;
      await client.from('calendar_event_participants').update({ status }).eq('event_id', eventId).eq('user_id', user.id);
    }
  },

  // ── Reminders ─────────────────────────────────────────────────────────────
  reminders: {
    list: async (workspaceId: string, userId: string): Promise<Reminder[]> => {
      const { data, error } = await client.from('reminders').select('*')
        .eq('workspace_id', workspaceId).eq('user_id', userId)
        .order('due_date', { ascending: true });
      if (error) throw error;
      const reminders = (data ?? []).map(normaliseReminderRow);
      if (reminders.length === 0) return reminders;
      // Second query for schedules — no embedded/join selects (the local
      // backend does not support them).
      const ids = reminders.map((r: any) => r.id);
      const { data: schedules, error: scheduleError } = await client.from('reminder_schedules')
        .select('*').in('reminder_id', ids);
      if (scheduleError) throw scheduleError;
      const byReminder = new Map<string, any[]>();
      for (const s of schedules ?? []) {
        const arr = byReminder.get(s.reminder_id) ?? [];
        arr.push(s);
        byReminder.set(s.reminder_id, arr);
      }
      return reminders.map((r: any) => ({ ...r, schedules: byReminder.get(r.id) ?? [] }));
    },
    create: async (data: Partial<Reminder> & Record<string, any>, schedules?: Array<Partial<ReminderSchedule> & Record<string, any>>): Promise<Reminder> => {
      const { data: result, error } = await client.from('reminders').insert([data]).select().single();
      if (error) throw error;
      const reminder = normaliseReminderRow(result);
      let attached: any[] = [];
      if (schedules && schedules.length > 0) {
        attached = await insertReminderSchedules(reminder, schedules);
      }
      // Notification linkage: a reminder created for someone else notifies
      // them. Failure-isolated — it must never fail the create.
      try {
        const me = await getCurrentUser();
        if (data.user_id && me && data.user_id !== me.id) {
          const { error: notifyError } = await client.from('notifications').insert([{
            workspace_id: data.workspace_id, user_id: data.user_id, type: 'reminder',
            title: 'New reminder', content: `You have a new reminder: ${data.title ?? 'Reminder'}`,
            link: '/reminders', is_read: false,
          }]);
          if (notifyError) throw notifyError;
        }
      } catch (e) { console.error('Failed to notify reminder assignee:', e); }
      return { ...reminder, schedules: attached };
    },
    update: async (id: string, data: Partial<Reminder> & Record<string, any>, schedules?: Array<Partial<ReminderSchedule> & Record<string, any>>): Promise<Reminder> => {
      const { data: result, error } = await client.from('reminders').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      const reminder = normaliseReminderRow(result[0]);
      let attached: any[];
      if (schedules !== undefined) {
        const { error: deleteError } = await client.from('reminder_schedules').delete().eq('reminder_id', id);
        if (deleteError) throw deleteError;
        attached = schedules.length > 0 ? await insertReminderSchedules(reminder, schedules) : [];
      } else {
        attached = await listReminderSchedules(id);
      }
      return { ...reminder, schedules: attached };
    },
    delete: async (id: string) => {
      const { error: scheduleError } = await client.from('reminder_schedules').delete().eq('reminder_id', id);
      if (scheduleError) throw scheduleError;
      const { error } = await client.from('reminders').delete().eq('id', id);
      if (error) throw error;
    },
    complete: async (id: string): Promise<{ completed: Reminder; next?: Reminder }> => {
      const { data: existing, error: findError } = await client.from('reminders').select('*').eq('id', id).single();
      if (findError) throw findError;
      if (!existing) throw new Error('Reminder not found');
      const current = normaliseReminderRow(existing);

      const { data: result, error } = await client.from('reminders').update({ status: 'Completed' }).eq('id', id).select();
      if (error) throw error;
      const completed = normaliseReminderRow(result?.[0] ?? { ...current, status: 'Completed' });

      const repeatType: string = current.repeat_type ?? 'None';
      if (!repeatType || repeatType === 'None') return { completed };

      const newDueDate = nextDueDate(current.due_date, repeatType);
      const oldSchedules = await listReminderSchedules(id);
      const deltaMs = Date.parse(`${newDueDate}T00:00:00Z`) - Date.parse(`${current.due_date}T00:00:00Z`);

      const { id: _dropId, created_at: _dropCreated, updated_at: _dropUpdated, schedules: _dropSchedules, ...rest } = current;
      const { data: created, error: createError } = await client.from('reminders')
        .insert([{ ...rest, due_date: newDueDate, status: 'Upcoming', snoozed_until: null }])
        .select().single();
      if (createError) throw createError;
      const next = normaliseReminderRow(created);

      let nextSchedules: any[] = [];
      if (oldSchedules.length > 0) {
        nextSchedules = await insertReminderSchedules(next, oldSchedules.map((s: any) => {
          const notifyMs = Date.parse(s.notify_at);
          return {
            schedule_type: s.schedule_type,
            notify_at: Number.isNaN(notifyMs) || Number.isNaN(deltaMs) ? s.notify_at : new Date(notifyMs + deltaMs).toISOString(),
            is_notified: false,
          };
        }));
      }
      return { completed, next: { ...next, schedules: nextSchedules } };
    },
    snooze: async (id: string, untilISO: string): Promise<Reminder> => {
      const { data: result, error } = await client.from('reminders')
        .update({ status: 'Snoozed', snoozed_until: untilISO }).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return normaliseReminderRow(result[0]);
    },
    markScheduleNotified: async (scheduleId: string) => {
      const { data: result, error } = await client.from('reminder_schedules')
        .update({ is_notified: true }).eq('id', scheduleId).select();
      if (error) throw error;
      return result?.[0];
    }
  },

  // ── AI (Phase 4i) ─────────────────────────────────────────────────────────
  // Conversations and messages are real rows (ai_conversations / ai_messages),
  // owned by one user and scoped to a workspace. Messages carry a denormalized
  // user_id because firestore.rules scopes ai_messages by it. The local
  // backend does not stamp updated_at, so the repo maintains it explicitly.
  ai: {
    listConversations: async (userId: string, workspaceId?: string): Promise<AIConversation[]> => {
      let q = client.from('ai_conversations').select('*').eq('user_id', userId);
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      const { data, error } = await q.order('updated_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as AIConversation[];
    },
    createConversation: async (data: { workspace_id: string; user_id: string; title?: string; model?: string }): Promise<AIConversation> => {
      const now = new Date().toISOString();
      const { data: result, error } = await client.from('ai_conversations')
        .insert([{ title: 'New Chat', ...data, updated_at: now }]).select().single();
      if (error) throw error;
      return result as AIConversation;
    },
    updateConversation: async (id: string, data: Partial<AIConversation>): Promise<AIConversation> => {
      const { data: result, error } = await client.from('ai_conversations')
        .update({ ...data, updated_at: new Date().toISOString() }).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error('Update failed or unauthorized');
      return result[0] as AIConversation;
    },
    deleteConversation: async (id: string) => {
      const { error: msgError } = await client.from('ai_messages').delete().eq('conversation_id', id);
      if (msgError) throw msgError;
      const { error } = await client.from('ai_conversations').delete().eq('id', id);
      if (error) throw error;
    },
    listMessages: async (conversationId: string): Promise<AIMessage[]> => {
      const { data, error } = await client.from('ai_messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as AIMessage[];
    },
    addMessage: async (data: { conversation_id: string; user_id: string; role: string; content: string }): Promise<AIMessage> => {
      const { data: result, error } = await client.from('ai_messages').insert([data]).select().single();
      if (error) throw error;
      // Keep the parent conversation's updated_at fresh so the list ordering
      // reflects the latest activity (failure here must not fail the send).
      try {
        await client.from('ai_conversations')
          .update({ updated_at: new Date().toISOString() }).eq('id', data.conversation_id);
      } catch { /* ordering nicety only */ }
      return result as AIMessage;
    }
  },

  // ── Screen Recordings ─────────────────────────────────────────────────────
  recordings: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('screen_recordings').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('screen_recordings').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await client.from('screen_recordings').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await client.from('screen_recordings').delete().eq('id', id);
      if (error) throw error;
    },
    /** Phase 4d: storage-first delete, same semantics as files.deleteWithStorage. */
    deleteWithStorage: async (id: string) => {
      const { data: row, error: findError } = await client.from('screen_recordings').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!row) throw new Error('Recording not found');
      await deleteRowStorageObject(row);
      const { error } = await client.from('screen_recordings').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── SOPs ──────────────────────────────────────────────────────────────────
  sops: {
    list: async (workspaceId: string): Promise<SopDocument[]> => {
      const { data, error } = await client.from('sop_documents').select('*').eq('workspace_id', workspaceId);
      if (error) throw error;
      const docs = await enrichSopAuthors(data ?? []);
      // Newest activity first — client-side sort (no embedded/join selects).
      return docs.sort((a, b) =>
        String(b.updated_at ?? b.created_at ?? '').localeCompare(String(a.updated_at ?? a.created_at ?? '')));
    },
    getById: async (id: string, workspaceId?: string): Promise<SopDocument | null> => {
      const query = client.from('sop_documents').select('*').eq('id', id);
      if (workspaceId !== undefined) {
        if (!workspaceId) return null;
        query.eq('workspace_id', workspaceId);
      }
      const { data, error } = await query.maybeSingle();

      if (error) throw error;
      if (!data) return null;
      const [doc] = await enrichSopAuthors([data]);
      return doc ?? null;
    },
    create: async (data: {
      workspace_id: string; title: string;
      category?: string | null; content?: string | null;
      created_by?: string | null; version_note?: string | null;
    }): Promise<SopDocument> => {
      if (!data.title?.trim()) throw new Error('Title is required');
      // id / created_at are generated by the backend (leaveRequests convention).
      const row = {
        workspace_id: data.workspace_id,
        title: data.title.trim(),
        category: data.category ?? null,
        content: data.content ?? null,
        created_by: data.created_by ?? null,
        version: 1,
        version_note: data.version_note?.trim() || 'Initial version',
      };
      const { data: result, error } = await client.from('sop_documents').insert([row]).select().single();
      if (error) throw error;
      const [doc] = await enrichSopAuthors([result]);
      return doc ?? (result as SopDocument);
    },
    update: async (id: string, data: {
      title?: string; category?: string | null; content?: string | null; version_note?: string | null;
    }, expected?: { workspaceId: string; version: number }): Promise<SopDocument> => {
      const query = client.from('sop_documents').select('*').eq('id', id);
      if (expected) query.eq('workspace_id', expected.workspaceId);
      const { data: current, error: findError } = await query.maybeSingle();
      if (findError) throw findError;
      if (!current) throw new Error('SOP not found');
      const version = current.version ?? 1;
      const changed = 'This SOP changed while you were editing. Copy your edits, then refresh and reopen the SOP.';
      if (expected && version !== expected.version) throw new Error(changed);
      const patch: Record<string, any> = {
        version: version + 1,
        updated_at: new Date().toISOString(),
      };
      if (data.title !== undefined) patch.title = data.title;
      if (data.category !== undefined) patch.category = data.category;
      if (data.content !== undefined) patch.content = data.content;
      if (data.version_note !== undefined) patch.version_note = data.version_note?.trim() || null;
      const write = client.from('sop_documents').update(patch)
        .eq('id', id).eq('workspace_id', current.workspace_id);
      // Legacy records may not yet have a persisted version. Created SOPs always do.
      if (current.version != null) write.eq('version', current.version);
      const { data: result, error } = await write.select();
      if (error) throw error;
      const updated = result?.[0];
      if (!updated) throw new Error(changed);
      const [doc] = await enrichSopAuthors([updated]);
      return doc ?? (updated as SopDocument);
    },
    saveReview: async (id: string, workspaceId: string, expectedVersion: number, input: SopReviewInput): Promise<SopDocument> => {
      if (backendMode !== 'local') throw new Error('SOP review is available in the local demo only');
      if (!isSopReviewDate(input.dueOn) || input.dueOn < localDateKey(new Date())) {
        throw new Error('Choose a valid review date from today onward');
      }
      if (input.intent === 'review' && input.dueOn === localDateKey(new Date())) {
        throw new Error('Choose the next review date after today');
      }
      const user = await getCurrentUser();
      if (!user?.id) throw new Error('An active workspace membership is required');
      const { data: members, error: memberError } = await client.from('workspace_members')
        .select('*').eq('workspace_id', workspaceId);
      if (memberError) throw memberError;
      const membership = verifyWorkspaceRole(members ?? [], workspaceId, user.id, true);
      if (!membership) throw new Error('An active workspace membership is required');
      const { data: current, error: findError } = await client.from('sop_documents')
        .select('*').eq('id', id).eq('workspace_id', workspaceId).maybeSingle();
      if (findError) throw findError;
      if (!current) throw new Error('SOP not found');
      if ((current.version ?? 1) !== expectedVersion) throw new Error('This SOP changed. Refresh before reviewing it.');

      let patch: Record<string, unknown>;
      if (input.intent === 'plan') {
        if (!canPlanSopReview(membership.role)) throw new Error('This role cannot set a review plan');
        if (!verifyWorkspaceRole(members ?? [], workspaceId, input.ownerId, true)) {
          throw new Error('Choose an active workspace member');
        }
        patch = { review_owner_id: input.ownerId, review_due_on: input.dueOn };
      } else {
        if (current.review_owner_id !== user.id) throw new Error('Only the assigned owner can record this review');
        patch = { reviewed_version: expectedVersion, reviewed_at: new Date().toISOString(), review_due_on: input.dueOn };
      }
      const write = client.from('sop_documents').update(patch)
        .eq('id', id).eq('workspace_id', workspaceId);
      if (current.version != null) write.eq('version', current.version);
      if (input.intent === 'review') write.eq('review_owner_id', user.id);
      const { data: result, error } = await write.select();
      if (error) throw error;
      if (!result?.[0]) throw new Error('This SOP changed. Refresh before reviewing it.');
      const [doc] = await enrichSopAuthors([result[0]]);
      return doc ?? result[0] as SopDocument;
    },
    delete: async (id: string) => {
      const { error } = await client.from('sop_documents').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Time Entries ──────────────────────────────────────────────────────────
  timeEntries: {
    list: async (workspaceId: string, userId?: string): Promise<TimeEntry[]> => {
      let q = client.from('time_entries').select('*').eq('workspace_id', workspaceId);
      if (userId) q = q.eq('user_id', userId);
      const { data, error } = await q.order('start_time', { ascending: false });
      if (error) throw error;
      const rows = ((data ?? []) as any[]).filter((r) => r.type !== 'sod' && r.type !== 'eod') as TimeEntry[];
      if (rows.length === 0) return rows;
      // Enrich client-side — no embedded/join selects (backends don't support them).
      const { data: tasks, error: taskError } = await client.from('tasks').select('*').eq('workspace_id', workspaceId);
      if (taskError) throw taskError;
      const { data: projects, error: projectError } = await client.from('projects').select('*').eq('workspace_id', workspaceId);
      if (projectError) throw projectError;
      const taskTitle = new Map<string, string>((tasks ?? []).map((t: any) => [t.id, t.title]));
      const projectName = new Map<string, string>((projects ?? []).map((p: any) => [p.id, p.name]));
      return rows.map((r) => ({
        ...r,
        task_title: r.task_id ? taskTitle.get(r.task_id) ?? null : null,
        project_name: r.project_id ? projectName.get(r.project_id) ?? null : null,
      })).sort((a, b) => String(b.start_time).localeCompare(String(a.start_time)));
    },
    create: async (data: Partial<TimeEntry> & Record<string, any>): Promise<TimeEntry> => {
      const row: any = { ...data };
      if (row.start_time && row.end_time && row.duration_seconds == null) {
        row.duration_seconds = entryElapsedSeconds(row as TimeEntry);
      }
      const { data: result, error } = await client.from('time_entries').insert([row]).select().single();
      if (error) throw error;
      return result as TimeEntry;
    },
    update: async (id: string, data: Partial<TimeEntry> & Record<string, any>): Promise<TimeEntry> => {
      const { data: result, error } = await client.from('time_entries').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0] as TimeEntry;
    },
    delete: async (id: string) => {
      const { error } = await client.from('time_entries').delete().eq('id', id);
      if (error) throw error;
    },
    getRunning: async (workspaceId: string, userId: string): Promise<TimeEntry | null> => {
      const all = await db.timeEntries.list(workspaceId, userId);
      const open = all.filter((e) => !e.end_time);
      if (open.length === 0) return null;
      open.sort((a, b) => String(b.start_time).localeCompare(String(a.start_time)));
      return open[0];
    },
    start: async (workspaceId: string, userId: string, opts?: { task_id?: string | null; project_id?: string | null; description?: string | null }, nowIso: string = new Date().toISOString()): Promise<TimeEntry> => {
      const existing = await db.timeEntries.getRunning(workspaceId, userId);
      if (existing) await db.timeEntries.stop(existing.id, nowIso);
      const { data: result, error } = await client.from('time_entries').insert([{
        workspace_id: workspaceId, user_id: userId,
        task_id: opts?.task_id ?? null, project_id: opts?.project_id ?? null, description: opts?.description ?? null,
        start_time: nowIso, end_time: null, paused_at: null, paused_seconds: 0, duration_seconds: null, entry_type: 'timer',
      }]).select().single();
      if (error) throw error;
      return result as TimeEntry;
    },
    pause: async (id: string, nowIso: string = new Date().toISOString()): Promise<TimeEntry> => {
      const { data: entry, error: findError } = await client.from('time_entries').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!entry) throw new Error('Time entry not found');
      if (entry.end_time || entry.paused_at) return entry as TimeEntry;
      const { data: result, error } = await client.from('time_entries').update({ paused_at: nowIso }).eq('id', id).select();
      if (error) throw error;
      return (result?.[0] ?? { ...entry, paused_at: nowIso }) as TimeEntry;
    },
    resume: async (id: string, nowIso: string = new Date().toISOString()): Promise<TimeEntry> => {
      const { data: entry, error: findError } = await client.from('time_entries').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!entry) throw new Error('Time entry not found');
      if (entry.end_time || !entry.paused_at) return entry as TimeEntry;
      const extra = Math.max(0, Math.floor((new Date(nowIso).getTime() - new Date(entry.paused_at).getTime()) / 1000));
      const patch = { paused_seconds: (entry.paused_seconds ?? 0) + extra, paused_at: null };
      const { data: result, error } = await client.from('time_entries').update(patch).eq('id', id).select();
      if (error) throw error;
      return (result?.[0] ?? { ...entry, ...patch }) as TimeEntry;
    },
    stop: async (id: string, nowIso: string = new Date().toISOString()): Promise<TimeEntry> => {
      const { data: entry, error: findError } = await client.from('time_entries').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!entry) throw new Error('Time entry not found');
      if (entry.end_time) return entry as TimeEntry;
      const seconds = entryElapsedSeconds(entry as TimeEntry, new Date(nowIso));
      const patch = { end_time: nowIso, paused_at: null, duration_seconds: seconds };
      const { data: result, error } = await client.from('time_entries').update(patch).eq('id', id).select();
      if (error) throw error;
      return (result?.[0] ?? { ...entry, ...patch }) as TimeEntry;
    },
  },

  // ── Daily Logs (SOD/EOD) ──────────────────────────────────────────────────
  dailyLogs: {
    get: async (workspaceId: string, userId: string, date: string): Promise<DailyLog | null> => {
      const { data, error } = await client.from('daily_logs').select('*')
        .eq('workspace_id', workspaceId).eq('user_id', userId).eq('date', date).maybeSingle();
      if (error) throw error;
      return (data ?? null) as DailyLog | null;
    },
    list: async (workspaceId: string, userId?: string): Promise<DailyLog[]> => {
      let q = client.from('daily_logs').select('*').eq('workspace_id', workspaceId);
      if (userId) q = q.eq('user_id', userId);
      const { data, error } = await q.order('date', { ascending: true });
      if (error) throw error;
      return (data ?? []) as DailyLog[];
    },
    submitSod: async (workspaceId: string, userId: string, date: string, fields: { goals?: string | null; priorities?: string | null; blockers?: string | null }): Promise<DailyLog> => {
      const existing = await db.dailyLogs.get(workspaceId, userId, date);
      const patch = {
        sod_goals: fields.goals ?? null, sod_priorities: fields.priorities ?? null,
        sod_blockers: fields.blockers ?? null, sod_submitted_at: new Date().toISOString(),
      };
      if (existing) {
        const { data: result, error } = await client.from('daily_logs').update(patch).eq('id', existing.id).select();
        if (error) throw error;
        return (result?.[0] ?? { ...existing, ...patch }) as DailyLog;
      }
      const { data: result, error } = await client.from('daily_logs').insert([{ workspace_id: workspaceId, user_id: userId, date, ...patch }]).select().single();
      if (error) throw error;
      return result as DailyLog;
    },
    submitEod: async (workspaceId: string, userId: string, date: string, fields: { completed?: string | null; pending?: string | null; challenges?: string | null }): Promise<DailyLog> => {
      const existing = await db.dailyLogs.get(workspaceId, userId, date);
      const patch = {
        eod_completed: fields.completed ?? null, eod_pending: fields.pending ?? null,
        eod_challenges: fields.challenges ?? null, eod_submitted_at: new Date().toISOString(),
      };
      if (existing) {
        const { data: result, error } = await client.from('daily_logs').update(patch).eq('id', existing.id).select();
        if (error) throw error;
        return (result?.[0] ?? { ...existing, ...patch }) as DailyLog;
      }
      const { data: result, error } = await client.from('daily_logs').insert([{ workspace_id: workspaceId, user_id: userId, date, ...patch }]).select().single();
      if (error) throw error;
      return result as DailyLog;
    },
  },

  // ── Workspace Invites ─────────────────────────────────────────────────────
  invites: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('workspace_invites').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: { workspace_id: string; email: string; name?: string; role: string; invited_by: string }) => {
      const row = {
        ...data,
        token: generateInviteToken(),
        status: 'Pending',
        resend_count: 0,
      };
      const { data: result, error } = await client.from('workspace_invites').insert([row]).select().single();
      if (error) throw error;
      await requestInviteEmail(result ?? row);
      return result;
    },
    resend: async (id: string) => {
      const { data: existing, error: findError } = await client.from('workspace_invites').select('*').eq('id', id).single();
      if (findError) throw findError;
      if (!existing) throw new Error('Invite not found');
      const patch = { resend_count: (existing.resend_count ?? 0) + 1, updated_at: new Date().toISOString() };
      const { data: result, error } = await client.from('workspace_invites').update(patch).eq('id', id).select();
      if (error) throw error;
      const updated = result?.[0] ?? { ...existing, ...patch };
      await requestInviteEmail(updated);
      return updated;
    },
    remove: async (id: string) => {
      const { error } = await client.from('workspace_invites').delete().eq('id', id);
      if (error) throw error;
    },
    getByToken: async (token: string) => {
      const { data, error } = await client.from('workspace_invites').select('*').eq('token', token).maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
    accept: async (token: string) => {
      const user = await getCurrentUser();
      if (!user) throw new Error("Not authenticated");
      const { data: invite, error: findError } = await client.from('workspace_invites').select('*').eq('token', token).maybeSingle();
      if (findError) throw findError;
      if (!invite) throw new Error('Invite not found');
      const now = new Date().toISOString();
      const { data: updatedRows, error: updateError } = await client.from('workspace_invites')
        .update({ status: 'Accepted', accepted_by: user.id, accepted_at: now, updated_at: now })
        .eq('id', invite.id).select();
      if (updateError) throw updateError;

      const { data: existingMember } = await client.from('workspace_members')
        .select('id').eq('workspace_id', invite.workspace_id).eq('user_id', user.id).maybeSingle();
      if (!existingMember) {
        const { error } = await client.from('workspace_members').insert([{
          workspace_id: invite.workspace_id, user_id: user.id, role: invite.role, status: 'Active',
        }]);
        if (error) throw error;
      }

      const { data: workspace } = await client.from('workspaces').select('organization_id').eq('id', invite.workspace_id).maybeSingle();
      const organizationId = workspace?.organization_id;
      if (organizationId) {
        const { data: existingOrgMember } = await client.from('organization_members')
          .select('id').eq('organization_id', organizationId).eq('user_id', user.id).maybeSingle();
        if (!existingOrgMember) {
          const { error } = await client.from('organization_members').insert([{
            organization_id: organizationId, user_id: user.id, profile_id: user.id, role: invite.role,
          }]);
          if (error) throw error;
        }
      }

      if (invite.invited_by) {
        await client.from('notifications').insert([{
          workspace_id: invite.workspace_id, user_id: invite.invited_by, type: 'invite_accepted',
          title: 'Invite accepted',
          content: `${invite.name || invite.email} accepted the invitation to join the workspace.`,
          link: '/settings', is_read: false,
        }]);
      }
      return updatedRows?.[0] ?? { ...invite, status: 'Accepted', accepted_by: user.id, accepted_at: now };
    },
    decline: async (token: string) => {
      const { data: invite, error: findError } = await client.from('workspace_invites').select('*').eq('token', token).maybeSingle();
      if (findError) throw findError;
      if (!invite) throw new Error('Invite not found');
      const { data: result, error } = await client.from('workspace_invites')
        .update({ status: 'Declined', updated_at: new Date().toISOString() })
        .eq('id', invite.id).select();
      if (error) throw error;
      return result?.[0];
    }
  },

  // ── Clients ───────────────────────────────────────────────────────────────
  clients: {
    list: async (workspaceId: string) => {
      const { data, error } = await client.from('clients').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await client.from('clients').insert([data]).select().single();
      if (error) throw error;
      return result;
    }
  },

  // ── Profiles ──────────────────────────────────────────────────────────────
  profiles: {
    get: async (userId: string) => {
      const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
    updateStatus: async (userId: string, status: 'Online' | 'Working' | 'In Meeting' | 'Away' | 'Offline' | string) => {
      const { data: result, error } = await client.from('profiles').update({ status }).eq('id', userId).select();
      if (error) throw error;
      return result?.[0];
    }
  },

  // ── Leave Types (Phase 4f) ────────────────────────────────────────────────
  leaveTypes: {
    list: async (workspaceId: string): Promise<LeaveType[]> => {
      const { data, error } = await client.from('leave_types').select('*').eq('workspace_id', workspaceId);
      if (error) throw error;
      const rows = (data ?? []) as LeaveType[];
      // Active first, then by name.
      return rows.sort((a, b) => {
        const aActive = a.is_active === false ? 1 : 0;
        const bActive = b.is_active === false ? 1 : 0;
        if (aActive !== bActive) return aActive - bActive;
        return String(a.name).localeCompare(String(b.name));
      });
    },
    create: async (data: Partial<LeaveType> & Record<string, any>): Promise<LeaveType> => {
      const { data: result, error } = await client.from('leave_types').insert([data]).select().single();
      if (error) throw error;
      return result as LeaveType;
    },
    update: async (id: string, data: Partial<LeaveType> & Record<string, any>): Promise<LeaveType> => {
      const { data: result, error } = await client.from('leave_types').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0] as LeaveType;
    },
    delete: async (id: string) => {
      const { error } = await client.from('leave_types').delete().eq('id', id);
      if (error) throw error;
    },
    /** Seeds the DEFAULT_LEAVE_TYPES when the workspace has none. Idempotent. */
    ensureDefaults: async (workspaceId: string, actorId?: string): Promise<LeaveType[]> => {
      void actorId; // reserved for audit attribution; types carry no actor field
      const existing = await db.leaveTypes.list(workspaceId);
      if (existing.length > 0) return existing;
      const rows = DEFAULT_LEAVE_TYPES.map((t) => ({ ...t, workspace_id: workspaceId }));
      const { error } = await client.from('leave_types').insert(rows).select();
      if (error) throw error;
      return db.leaveTypes.list(workspaceId);
    }
  },

  // ── Leave Requests (Phase 4f) ─────────────────────────────────────────────
  leaveRequests: {
    list: async (workspaceId: string, filters?: { userId?: string; status?: string; approverId?: string }): Promise<LeaveRequest[]> => {
      let q = client.from('leave_requests').select('*').eq('workspace_id', workspaceId);
      if (filters?.userId) q = q.eq('user_id', filters.userId);
      if (filters?.status) q = q.eq('status', filters.status);
      if (filters?.approverId) q = q.eq('approver_id', filters.approverId);
      const { data, error } = await q.order('start_date', { ascending: false });
      if (error) throw error;
      return enrichLeaveRequests(data ?? [], workspaceId);
    },
    create: async (
      data: {
        workspace_id: string; user_id: string; leave_type_id: string;
        start_date: string; end_date: string;
        half_day_start?: boolean; half_day_end?: boolean;
        reason?: string | null; attachment_name?: string | null; attachment_path?: string | null;
        approver_id?: string | null;
      },
      opts?: { allowInsufficient?: boolean },
    ): Promise<LeaveRequest> => {
      const dateError = validateLeaveDates(data.start_date, data.end_date);
      if (dateError) throw new Error(dateError);
      const daysCount = computeLeaveDays(data.start_date, data.end_date, {
        halfDayStart: data.half_day_start, halfDayEnd: data.half_day_end,
      });
      if (daysCount === 0) throw new Error('Leave range contains no working days');

      const { data: mine, error: mineError } = await client.from('leave_requests')
        .select('*').eq('workspace_id', data.workspace_id).eq('user_id', data.user_id);
      if (mineError) throw mineError;
      if (findBlockingOverlap(mine ?? [], data.start_date, data.end_date)) {
        throw new Error('Overlaps an existing pending/approved request');
      }

      const { data: type, error: typeError } = await client.from('leave_types')
        .select('*').eq('id', data.leave_type_id).maybeSingle();
      if (typeError) throw typeError;
      if (!type) throw new Error('Leave type not found');

      if (type.paid && type.entitlement_days != null && !opts?.allowInsufficient) {
        const year = Number(data.start_date.slice(0, 4));
        const summaries = await db.leaveBalances.forUser(data.workspace_id, data.user_id, year);
        const summary = summaries.find((s) => s.leave_type_id === type.id);
        if (summary && summary.remaining != null && summary.remaining - summary.pending < daysCount) {
          throw new Error('Insufficient leave balance');
        }
      }

      // Approver resolution: explicit → requester's manager → Owner → Admin → self.
      let approverId: string | null = data.approver_id ?? null;
      if (!approverId) {
        const { data: members, error: memberError } = await client.from('workspace_members')
          .select('*').eq('workspace_id', data.workspace_id);
        if (memberError) throw memberError;
        const memberRows = (members ?? []) as any[];
        const myRow = memberRows.find((m) => m.user_id === data.user_id);
        if (myRow?.manager_id) {
          approverId = myRow.manager_id;
        } else {
          const others = memberRows.filter((m) => m.user_id !== data.user_id);
          const owner = others.find((m) => m.role === 'Owner' || m.role === 'Super Admin');
          const admin = others.find((m) => m.role === 'Admin');
          approverId = owner?.user_id ?? admin?.user_id ?? data.user_id;
        }
      }

      const row = {
        workspace_id: data.workspace_id,
        user_id: data.user_id,
        leave_type_id: data.leave_type_id,
        start_date: data.start_date,
        end_date: data.end_date,
        half_day_start: data.half_day_start ?? false,
        half_day_end: data.half_day_end ?? false,
        days_count: daysCount,
        reason: data.reason ?? null,
        attachment_name: data.attachment_name ?? null,
        attachment_path: data.attachment_path ?? null,
        status: 'pending',
        approver_id: approverId,
      };
      const { data: result, error } = await client.from('leave_requests').insert([row]).select().single();
      if (error) throw error;

      // Notify the approver — failure-isolated, like the reminders pattern.
      try {
        if (approverId && approverId !== data.user_id) {
          const names = await profileNameMap();
          const requesterName = names.get(data.user_id) ?? 'A teammate';
          const { error: notifyError } = await client.from('notifications').insert([{
            workspace_id: data.workspace_id, user_id: approverId, type: 'leave',
            title: 'Leave request awaiting approval',
            content: `${requesterName} requested ${daysCount} day(s) of ${type.name} (${data.start_date} → ${data.end_date})`,
            link: leaveRequestHandoffPath({ tab: 'approvals', requestId: result.id, workspaceId: data.workspace_id }), is_read: false,
          }]);
          if (notifyError) throw notifyError;
        }
      } catch (e) { console.error('Failed to notify leave approver:', e); }

      const [enriched] = await enrichLeaveRequests([result], data.workspace_id);
      return enriched ?? (result as LeaveRequest);
    },
    decide: async (id: string, decision: 'approved' | 'rejected', opts: { note?: string; decidedBy: string }): Promise<LeaveRequest> => {
      const { data: existing, error: findError } = await client.from('leave_requests').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!existing) throw new Error('Leave request not found');
      if (existing.status !== 'pending') throw new Error('Only pending leave requests can be decided');
      const patch = {
        status: decision,
        decision_note: opts.note ?? null,
        decided_by: opts.decidedBy,
        decided_at: new Date().toISOString(),
      };
      const { data: result, error } = await client.from('leave_requests').update(patch).eq('id', id).select();
      if (error) throw error;
      const updated = result?.[0] ?? { ...existing, ...patch };

      // Notify the requester — failure-isolated.
      try {
        const { data: type } = await client.from('leave_types').select('name').eq('id', existing.leave_type_id).maybeSingle();
        const typeName = type?.name ?? 'leave';
        const noteSuffix = opts.note ? ` Note: ${opts.note}` : '';
        const { error: notifyError } = await client.from('notifications').insert([{
          workspace_id: existing.workspace_id, user_id: existing.user_id, type: 'leave',
          title: decision === 'approved' ? 'Leave request approved' : 'Leave request rejected',
          content: `Your ${typeName} leave (${existing.start_date} → ${existing.end_date}) was ${decision}.${noteSuffix}`,
          link: leaveRequestHandoffPath({ tab: 'my', requestId: existing.id, workspaceId: existing.workspace_id }), is_read: false,
        }]);
        if (notifyError) throw notifyError;
      } catch (e) { console.error('Failed to notify leave requester:', e); }

      const [enriched] = await enrichLeaveRequests([updated], existing.workspace_id);
      return enriched ?? (updated as LeaveRequest);
    },
    cancel: async (id: string, actorId: string): Promise<LeaveRequest> => {
      const { data: existing, error: findError } = await client.from('leave_requests').select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!existing) throw new Error('Leave request not found');
      if (existing.user_id !== actorId) throw new Error('Only the requester can cancel this leave request');
      const today = localDateKey(new Date());
      const cancellable = existing.status === 'pending'
        || (existing.status === 'approved' && existing.start_date >= today);
      if (!cancellable) throw new Error('This leave request can no longer be cancelled');
      const wasApproved = existing.status === 'approved';
      const { data: result, error } = await client.from('leave_requests').update({ status: 'cancelled' }).eq('id', id).select();
      if (error) throw error;
      const updated = result?.[0] ?? { ...existing, status: 'cancelled' };

      // A cancelled approved request notifies its approver — failure-isolated.
      try {
        if (wasApproved && existing.approver_id && existing.approver_id !== actorId) {
          const names = await profileNameMap();
          const requesterName = names.get(existing.user_id) ?? 'A teammate';
          const { data: type } = await client.from('leave_types').select('name').eq('id', existing.leave_type_id).maybeSingle();
          const { error: notifyError } = await client.from('notifications').insert([{
            workspace_id: existing.workspace_id, user_id: existing.approver_id, type: 'leave',
            title: 'Leave request cancelled',
            content: `${requesterName} cancelled their approved ${type?.name ?? 'leave'} (${existing.start_date} → ${existing.end_date}).`,
            link: leaveRequestHandoffPath({ tab: 'approvals', requestId: existing.id, workspaceId: existing.workspace_id }), is_read: false,
          }]);
          if (notifyError) throw notifyError;
        }
      } catch (e) { console.error('Failed to notify leave approver of cancellation:', e); }

      const [enriched] = await enrichLeaveRequests([updated], existing.workspace_id);
      return enriched ?? (updated as LeaveRequest);
    }
  },

  // ── Leave Balances (Phase 4f) ─────────────────────────────────────────────
  // Balances are computed, never stored: leave_balances rows are admin
  // adjustment records only (see LeaveBalance in database.types.ts).
  leaveBalances: {
    forUser: async (workspaceId: string, userId: string, year: number): Promise<LeaveBalanceSummary[]> => {
      const types = await db.leaveTypes.list(workspaceId);
      if (types.length === 0) return [];
      const { data: requests, error: requestError } = await client.from('leave_requests')
        .select('*').eq('workspace_id', workspaceId).eq('user_id', userId);
      if (requestError) throw requestError;
      const adjustments = await db.leaveBalances.adjustments(workspaceId, userId, year);
      // computeBalances also needs the PREVIOUS year's adjustments (carry-over).
      const prevAdjustments = year > 0 ? await db.leaveBalances.adjustments(workspaceId, userId, year - 1) : [];
      return computeBalances(types, (requests ?? []) as LeaveRequest[], [...adjustments, ...prevAdjustments], userId, year);
    },
    adjustments: async (workspaceId: string, userId: string, year: number): Promise<LeaveBalance[]> => {
      const { data, error } = await client.from('leave_balances').select('*')
        .eq('workspace_id', workspaceId).eq('user_id', userId).eq('year', year);
      if (error) throw error;
      return (data ?? []) as LeaveBalance[];
    },
    adjust: async (workspaceId: string, userId: string, leaveTypeId: string, year: number, adjustmentDays: number, note: string | null, updatedBy: string): Promise<LeaveBalance> => {
      const { data: existing, error: findError } = await client.from('leave_balances').select('*')
        .eq('workspace_id', workspaceId).eq('user_id', userId).eq('leave_type_id', leaveTypeId).eq('year', year)
        .maybeSingle();
      if (findError) throw findError;
      if (existing) {
        const patch = { adjustment_days: adjustmentDays, note: note ?? null, updated_by: updatedBy };
        const { data: result, error } = await client.from('leave_balances').update(patch).eq('id', existing.id).select();
        if (error) throw error;
        return (result?.[0] ?? { ...existing, ...patch }) as LeaveBalance;
      }
      const { data: result, error } = await client.from('leave_balances').insert([{
        workspace_id: workspaceId, user_id: userId, leave_type_id: leaveTypeId,
        year, adjustment_days: adjustmentDays, note: note ?? null, updated_by: updatedBy,
      }]).select().single();
      if (error) throw error;
      return result as LeaveBalance;
    }
  },

  // ── Payroll (Phase 4g) ────────────────────────────────────────────────────
  // Money math is the pure module in src/lib/payroll.ts (mirrors
  // functions/src/payroll.ts). Pay profiles / runs / items are Owner/Admin
  // scoped by RLS; employees only ever read their own payslips.
  payroll: {
    profiles: {
      list: async (workspaceId: string): Promise<PayProfile[]> => {
        const { data, error } = await client.from('pay_profiles').select('*').eq('workspace_id', workspaceId);
        if (error) throw error;
        const byId = await payrollPeople((data ?? []).map((row: any) => row.user_id));
        return byPayrollCreated(data ?? []).map((r: any) => ({
          ...r,
          user_name: byId.get(r.user_id)?.name ?? byId.get(r.user_id)?.full_name ?? null,
          user_email: byId.get(r.user_id)?.email ?? null,
        })) as PayProfile[];
      },
      getByUser: async (workspaceId: string, userId: string): Promise<PayProfile | null> => {
        const all = await db.payroll.profiles.list(workspaceId);
        return all.find((p) => p.user_id === userId) ?? null;
      },
      create: async (data: any): Promise<PayProfile> => {
        const row = { currency: 'PKR', pay_schedule: 'monthly', status: 'active', ...data };
        const { data: result, error } = await client.from('pay_profiles').insert([row]).select().single();
        if (error) throw error;
        await db.activity.log(result.workspace_id, 'payroll.profile_created', 'pay_profile', result.id, { user_id: result.user_id });
        const enriched = await db.payroll.profiles.getByUser(result.workspace_id, result.user_id);
        return enriched ?? (result as PayProfile);
      },
      update: async (id: string, data: any): Promise<PayProfile> => {
        const { data: result, error } = await payrollDoc('pay_profiles', id).update(data).select();
        if (error) throw error;
        if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
        const updated = result[0];
        await db.activity.log(updated.workspace_id, 'payroll.profile_updated', 'pay_profile', updated.id, { user_id: updated.user_id });
        const enriched = await db.payroll.profiles.getByUser(updated.workspace_id, updated.user_id);
        return enriched ?? (updated as PayProfile);
      }
    },

    components: {
      listForProfile: async (payProfileId: string): Promise<SalaryComponent[]> => {
        const profile = backendMode === 'firebase' ? await payrollDoc('pay_profiles', payProfileId).select().maybeSingle() : null;
        if (profile?.error) throw profile.error;
        if (profile && !profile.data) throw new Error('Pay profile is not available.');
        let q = client.from('salary_components').select('*').eq('pay_profile_id', payProfileId);
        if (profile) q = q.eq('workspace_id', profile.data.workspace_id);
        const { data, error } = await q;
        if (error) throw error;
        return byPayrollCreated(data ?? []) as SalaryComponent[];
      },
      create: async (data: Partial<SalaryComponent> & Record<string, any>): Promise<SalaryComponent> => {
        const row: Record<string, any> = { ...data };
        // Callers may omit the scope fields — backfill them from the parent
        // pay profile so rules-scoped queries always see a complete row.
        if ((!row.workspace_id || !row.user_id) && row.pay_profile_id) {
          const { data: profile } = await payrollDoc('pay_profiles', row.pay_profile_id).select('workspace_id, organization_id, user_id').maybeSingle();
          if (profile) {
            row.workspace_id = row.workspace_id ?? profile.workspace_id;
            row.organization_id = row.organization_id ?? profile.organization_id ?? null;
            row.user_id = row.user_id ?? profile.user_id;
          }
        }
        const { data: result, error } = await client.from('salary_components').insert([row]).select().single();
        if (error) throw error;
        return result as SalaryComponent;
      },
      update: async (id: string, data: Partial<SalaryComponent> & Record<string, any>): Promise<SalaryComponent> => {
        const { data: result, error } = await payrollDoc('salary_components', id).update(data).select();
        if (error) throw error;
        if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
        return result[0] as SalaryComponent;
      },
      remove: async (id: string) => {
        const { error } = await payrollDoc('salary_components', id).delete();
        if (error) throw error;
      }
    },

    runs: {
      list: async (workspaceId: string): Promise<PayrollRun[]> => {
        const { data, error } = await client.from('payroll_runs').select('*').eq('workspace_id', workspaceId);
        if (error) throw error;
        return byPayrollCreated(data ?? [], true) as PayrollRun[];
      },
      get: async (id: string): Promise<PayrollRun | null> => {
        const { data, error } = await payrollDoc('payroll_runs', id).select('*').maybeSingle();
        if (error) throw error;
        return (data ?? null) as PayrollRun | null;
      },
      items: async (runId: string): Promise<PayrollItem[]> => {
        let q = client.from('payroll_items').select('*').eq('payroll_run_id', runId);
        if (backendMode === 'firebase') {
          const run = await db.payroll.runs.get(runId);
          if (!run) throw new Error('Payroll run not found');
          q = q.eq('workspace_id', run.workspace_id);
        }
        const { data, error } = await q;
        if (error) throw error;
        const names = await payrollNames((data ?? []).map((row: any) => row.user_id));
        return byPayrollCreated(data ?? []).map((r: any) => ({ ...r, user_name: names.get(r.user_id) ?? null })) as PayrollItem[];
      },
      createDraft: async (args: {
        workspaceId: string; organizationId?: string | null;
        periodStart: string; periodEnd: string;
        overtimeEnabled: boolean; overtimeMultiplier: number;
        createdBy: string; createdByName?: string;
      }): Promise<PayrollRun> => {
        const { workspaceId, periodStart, periodEnd } = args;
        const overtimeEnabled = !!args.overtimeEnabled;
        const overtimeMultiplier = args.overtimeMultiplier ?? 1.5;
        const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

        const { data: existing, error: existingError } = await client.from('payroll_runs')
          .select('id').eq('workspace_id', workspaceId).eq('period_start', periodStart);
        if (existingError) throw existingError;
        if (existing && existing.length > 0) throw new Error('A payroll run already exists for this period');

        const period = monthPeriod(Number(periodStart.slice(0, 4)), Number(periodStart.slice(5, 7)));
        if (period.start !== periodStart || period.end !== periodEnd) throw new Error('Choose a full calendar month for payroll.');
        if (overtimeEnabled && (!Number.isFinite(overtimeMultiplier) || overtimeMultiplier <= 0)) throw new Error('Enter a positive overtime multiplier.');
        const workingDays = workingDaysInPeriod(periodStart, periodEnd);
        const periodLabel = period.label;

        const profiles = (await db.payroll.profiles.list(workspaceId)).filter(p =>
          p.status === 'active' && (!p.joining_date || p.joining_date <= periodEnd)
            && (!p.effective_from || p.effective_from <= periodEnd)
        );
        checkPayrollRows(profiles);

        // Leave types for the workspace (paid flags), fetched once.
        const { data: typeRows, error: typeError } = await client.from('leave_types').select('*').eq('workspace_id', workspaceId);
        if (typeError) throw typeError;
        const paidByType = new Map<string, boolean>((typeRows ?? []).map((t: any) => [t.id, !!t.paid]));

        const itemPayloads: Record<string, any>[] = [];
        for (const profile of profiles) {
          const basic = Number(profile.basic_salary) || 0;
          const components = await db.payroll.components.listForProfile(profile.id);
          const earningComps = components.filter((c) => c.kind === 'earning');
          const deductionComps = components.filter((c) => c.kind === 'deduction');
          const toLine = (c: SalaryComponent): PayrollItemLine => ({
            name: c.name, kind: c.kind, type: c.type, amount: Number(c.amount) || 0,
            computed_amount: round2(componentValue(c, basic)), source: 'structure',
          });

          const { data: leaveRows, error: leaveError } = await client.from('leave_requests')
            .select('*').eq('workspace_id', workspaceId).eq('user_id', profile.user_id).eq('status', 'approved');
          if (leaveError) throw leaveError;
          const unpaidDays = unpaidLeaveDaysInPeriod(
            (leaveRows ?? []).map((r: any) => ({ ...r, paid: paidByType.get(r.leave_type_id) })),
            periodStart, periodEnd,
          );

          let overtimeHours = 0;
          if (overtimeEnabled) {
            const { data: entries, error: entriesError } = await client.from('time_entries')
              .select('*').eq('workspace_id', workspaceId).eq('user_id', profile.user_id);
            if (entriesError) throw entriesError;
            const perEntry = (entries ?? []).map((e: any) => ({
              dateKey: localDateKey(new Date(e.start_time)),
              hours: entryElapsedSeconds(e) / 3600,
            }));
            overtimeHours = round2(overtimeHoursForPeriod(trackedHoursInPeriod(perEntry, periodStart, periodEnd), workingDays));
          }

          const result = computePayrollItem({
            basicSalary: basic, earnings: earningComps, deductions: deductionComps,
            workingDays, unpaidLeaveDays: unpaidDays, overtimeHours, overtimeMultiplier,
          });
          itemPayloads.push({
            workspace_id: workspaceId,
            organization_id: args.organizationId ?? profile.organization_id ?? null,
            pay_profile_id: profile.id,
            user_id: profile.user_id,
            basic_salary: result.basicSalary,
            earnings: earningComps.map(toLine),
            deductions: deductionComps.map(toLine),
            earnings_total: result.earningsTotal,
            deductions_total: result.deductionsTotal,
            unpaid_leave_days: unpaidDays,
            unpaid_leave_deduction: result.unpaidLeaveDeduction,
            overtime_hours: overtimeHours,
            overtime_pay: result.overtimePay,
            gross: result.gross,
            total_deductions: result.totalDeductions,
            net: result.net,
            currency: profile.currency ?? 'PKR',
            status: 'pending',
          });
        }

        const totals = summariseItems(itemPayloads as any);
        const now = new Date().toISOString();
        const runRow = {
          workspace_id: workspaceId,
          organization_id: args.organizationId ?? null,
          period_start: periodStart,
          period_end: periodEnd,
          period_label: periodLabel,
          status: 'draft',
          currency: profiles[0]?.currency ?? 'PKR',
          working_days: workingDays,
          overtime_enabled: overtimeEnabled,
          overtime_multiplier: overtimeMultiplier,
          total_gross: totals.total_gross,
          total_deductions: totals.total_deductions,
          total_net: totals.total_net,
          headcount: totals.headcount,
          status_history: [{ status: 'draft', by: args.createdBy, by_name: args.createdByName ?? null, at: now }],
          created_by: args.createdBy,
        };
        const run = await createPayrollDraft(runRow, itemPayloads);

        await db.activity.log(workspaceId, 'payroll.run_created', 'payroll_run', run.id, {
          period_label: periodLabel, headcount: totals.headcount,
        });
        return run as PayrollRun;
      },
      updateItemLines: async (itemId: string, lines: { earnings: PayrollItemLine[]; deductions: PayrollItemLine[] }): Promise<PayrollItem> => {
        const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
        const { data: item, error: findError } = await payrollDoc('payroll_items', itemId).select('*').maybeSingle();
        if (findError) throw findError;
        if (!item) throw new Error('Payroll item not found');
        const run = await db.payroll.runs.get(item.payroll_run_id);
        if (!run) throw new Error('Payroll run not found');
        if (run.status !== 'draft') throw new Error('Only draft runs can be edited');

        const refresh = (input: PayrollItemLine[], kind: 'earning' | 'deduction'): PayrollItemLine[] =>
          (input ?? []).map((l) => ({
            ...l, kind: l.kind ?? kind,
            computed_amount: round2(componentValue({ type: l.type as 'fixed' | 'percent_of_basic', amount: l.amount }, Number(item.basic_salary) || 0)),
          }));
        const earnings = refresh(lines.earnings, 'earning');
        const deductions = refresh(lines.deductions, 'deduction');
        const result = computePayrollItem({
          basicSalary: item.basic_salary,
          earnings: earnings.map((l) => ({ name: l.name, type: l.type as 'fixed' | 'percent_of_basic', amount: l.amount })),
          deductions: deductions.map((l) => ({ name: l.name, type: l.type as 'fixed' | 'percent_of_basic', amount: l.amount })),
          workingDays: run.working_days,
          unpaidLeaveDays: item.unpaid_leave_days,
          overtimeHours: item.overtime_hours,
          overtimeMultiplier: run.overtime_multiplier,
        });
        const patch = {
          earnings, deductions,
          earnings_total: result.earningsTotal,
          deductions_total: result.deductionsTotal,
          unpaid_leave_deduction: result.unpaidLeaveDeduction,
          overtime_pay: result.overtimePay,
          gross: result.gross,
          total_deductions: result.totalDeductions,
          net: result.net,
        };
        const { data: updatedRows, error } = await payrollDoc('payroll_items', itemId).update(patch).select();
        if (error) throw error;
        const updated = updatedRows?.[0] ?? { ...item, ...patch };

        const items = await db.payroll.runs.items(run.id);
        const totals = summariseItems(items);
        const { error: totalsError } = await payrollDoc('payroll_runs', run.id).update({
          total_gross: totals.total_gross, total_deductions: totals.total_deductions,
          total_net: totals.total_net, headcount: totals.headcount,
        }).eq('status', 'draft');
        if (totalsError) throw totalsError;

        const names = await payrollNames([updated.user_id]);
        return { ...updated, user_name: names.get(updated.user_id) ?? null } as PayrollItem;
      },
      finalise: async (runId: string, opts: { by: string; byName?: string }): Promise<PayrollRun> => {
        const run = await db.payroll.runs.get(runId);
        if (!run) throw new Error('Payroll run not found');
        if (run.status !== 'draft') throw new Error('Only draft runs can be finalised');
        const items = await db.payroll.runs.items(runId);
        const updated = await finalisePayroll(runId, items.map(item => item.id), (current, currentItems) => {
          checkPayrollRows(currentItems);
          if (currentItems.length !== current.headcount) throw new Error("The draft is missing employee records. Review it before finalising.");
          if (currentItems.some(item => !Number.isFinite(item.net) || item.net < 0)) {
            throw new Error("Review employees with a negative or invalid net salary before finalising.");
          }
          const now = new Date().toISOString();
          const patch = {
            ...summariseItems(currentItems as PayrollItem[]),
            status: 'finalised',
            finalised_by: opts.by,
            finalised_at: now,
            status_history: [...(current.status_history ?? []), { status: 'finalised', by: opts.by, by_name: opts.byName ?? null, at: now }],
          };
          const slips = currentItems.map((item) => ({
            workspace_id: current.workspace_id,
            organization_id: current.organization_id ?? null,
            payroll_run_id: current.id,
            payroll_item_id: item.id,
            user_id: item.user_id,
            period_start: current.period_start,
            period_end: current.period_end,
            period_label: current.period_label,
            currency: item.currency,
            basic_salary: item.basic_salary,
            earnings: item.earnings,
            deductions: item.deductions,
            earnings_total: item.earnings_total,
            deductions_total: item.deductions_total,
            unpaid_leave_days: item.unpaid_leave_days,
            unpaid_leave_deduction: item.unpaid_leave_deduction,
            overtime_hours: item.overtime_hours,
            overtime_pay: item.overtime_pay,
            gross: item.gross,
            total_deductions: item.total_deductions,
            net: item.net,
            status: 'issued',
            issued_at: now,
          }));
          return { patch, slips };
        });

        await db.activity.log(run.workspace_id, 'payroll.run_finalised', 'payroll_run', run.id, { period_label: run.period_label });
        return updated as PayrollRun;
      },
      markItemPaid: async (itemId: string, opts: { method?: string; reference?: string; by: string; byName?: string }): Promise<PayrollItem> => {
        const { data: item, error: findError } = await payrollDoc('payroll_items', itemId).select('*').maybeSingle();
        if (findError) throw findError;
        if (!item) throw new Error('Payroll item not found');
        const run = await db.payroll.runs.get(item.payroll_run_id);
        if (!run) throw new Error('Payroll run not found');
        if (run.status !== 'finalised' && run.status !== 'paid') {
          throw new Error('Payroll run must be finalised before items can be marked paid');
        }
        // Recording a payment requires one matching payslip. If a previous
        // attempt saved the item but not the slip, retry using the original
        // payment evidence instead of recording a second payment.
        const { data: slips, error: slipFindError } = await client.from('payslips').select('*')
          .eq('workspace_id', run.workspace_id).eq('payroll_run_id', run.id)
          .eq('payroll_item_id', itemId).eq('user_id', item.user_id);
        if (slipFindError) throw slipFindError;
        if (slips?.length !== 1) throw new Error('Payment cannot be recorded: expected one issued payslip for this item.');
        const slip = slips[0];
        const now = new Date().toISOString();
        let updated = item;
        if (item.status !== 'paid') {
          const patch = {
            status: 'paid', paid_at: now,
            payment_method: opts.method ?? null,
            payment_reference: opts.reference ?? null,
          };
          const { data: result, error } = await payrollDoc('payroll_items', itemId).update(patch).eq('status', 'pending').select();
          if (error) throw error;
          if (result?.[0]) {
            updated = result[0];
          } else {
            const { data: saved, error: reloadError } = await payrollDoc('payroll_items', itemId).select('*').maybeSingle();
            if (reloadError) throw reloadError;
            if (saved?.status !== 'paid') throw new Error('The payment record changed. Refresh this run before trying again.');
            updated = saved;
          }
        }
        if (slip.status !== 'paid') {
          const { data: saved, error: slipError } = await payrollDoc('payslips', slip.id)
            .update({ status: 'paid', paid_at: updated.paid_at ?? now,
              ...(backendMode === 'local' ? { payslip_email_delivery: { status: 'demo_preview', checked_at: now } } : {}),
            }).eq('status', 'issued').select();
          if (slipError) throw slipError;
          if (!saved?.length) {
            const { data: currentSlip, error: currentSlipError } = await payrollDoc('payslips', slip.id).select('status').maybeSingle();
            if (currentSlipError || currentSlip?.status !== 'paid') {
              throw new Error('The payment was recorded but the payslip did not update. Retry to sync the payslip.');
            }
          }
        }

        // Complete only once and only when every item has a paid payslip.
        // A partial write is recoverable on retry; this is not a provider payout.
        const allItems = await db.payroll.runs.items(run.id);
        if (run.status !== 'paid' && allItems.length > 0 && allItems.every((i) => i.status === 'paid')) {
          const { data: paidSlips, error: paidSlipsError } = await client.from('payslips').select('payroll_item_id')
            .eq('workspace_id', run.workspace_id).eq('payroll_run_id', run.id).eq('status', 'paid');
          if (paidSlipsError) throw paidSlipsError;
          const paidItemIds = new Set((paidSlips ?? []).map((p: any) => p.payroll_item_id));
          if (!allItems.every((i) => paidItemIds.has(i.id))) {
            const names = await payrollNames([updated.user_id]);
            return { ...updated, user_name: names.get(updated.user_id) ?? null } as PayrollItem;
          }
          const patch = {
            status: 'paid', paid_by: opts.by, paid_at: now,
            status_history: [...(run.status_history ?? []), { status: 'paid', by: opts.by, by_name: opts.byName ?? null, at: now }],
          };
          const { data: changedRuns, error: runError } = await payrollDoc('payroll_runs', run.id).update(patch).eq('status', 'finalised').select();
          if (runError) throw runError;
          if (!changedRuns?.length) {
            const settled = await db.payroll.runs.get(run.id);
            if (settled?.status !== 'paid') throw new Error('Payments are recorded but the run did not close. Refresh and retry.');
            const names = await payrollNames([updated.user_id]);
            return { ...updated, user_name: names.get(updated.user_id) ?? null } as PayrollItem;
          }
          await db.activity.log(run.workspace_id, 'payroll.run_paid', 'payroll_run', run.id, { period_label: run.period_label });

          // Notify every employee — failure-isolated, like the leave pattern.
          try {
            const text = `Your payslip for ${run.period_label} has been paid.`;
            const { error: notifyError } = await client.from('notifications').insert(allItems.map((i) => ({
              workspace_id: run.workspace_id, user_id: i.user_id, type: 'payroll',
              title: 'Payslip ready', body: text, content: text, link: '/payroll', is_read: false,
            })));
            if (notifyError) throw notifyError;
          } catch (e) { console.error('Failed to notify employees of payroll payment:', e); }
        }

        const names = await payrollNames([updated.user_id]);
        return { ...updated, user_name: names.get(updated.user_id) ?? null } as PayrollItem;
      },
      markAllPaid: async (runId: string, opts: { method?: string; reference?: string; by: string; byName?: string }): Promise<PayrollRun> => {
        const run = await db.payroll.runs.get(runId);
        if (!run) throw new Error('Payroll run not found');
        if (run.status !== 'finalised' && run.status !== 'paid') {
          throw new Error('Payroll run must be finalised before items can be marked paid');
        }
        const items = await db.payroll.runs.items(runId);
        const { data: slips, error } = await client.from('payslips').select('payroll_item_id, status')
          .eq('workspace_id', run.workspace_id).eq('payroll_run_id', run.id);
        if (error) throw error;
        const paidSlipIds = new Set((slips ?? []).filter((p: any) => p.status === 'paid').map((p: any) => p.payroll_item_id));
        const outstanding = items.filter((i) => i.status !== 'paid' || !paidSlipIds.has(i.id));
        // Also retry a final transition interrupted after all items and slips
        // were synced. Skip already-complete items in a normal bulk record.
        const review = outstanding.length === 0 && run.status === 'finalised' ? items.slice(-1) : outstanding;
        for (const item of review) await db.payroll.runs.markItemPaid(item.id, opts);
        const settled = await db.payroll.runs.get(runId);
        if (!settled) throw new Error('Payroll run not found');
        if (settled.status !== 'paid') throw new Error('The run is not fully reconciled. Review employee records and payslips before retrying.');
        return settled;
      },
      removeDraft: async (runId: string) => {
        const run = await db.payroll.runs.get(runId);
        if (!run) throw new Error('Payroll run not found');
        if (run.status !== 'draft') throw new Error('Only draft runs can be deleted');
        const { error: itemsError } = await client.from('payroll_items').delete().eq('payroll_run_id', runId).eq('workspace_id', run.workspace_id);
        if (itemsError) throw itemsError;
        const { error } = await payrollDoc('payroll_runs', runId).delete();
        if (error) throw error;
      },
      exportCsv: async (runId: string): Promise<string> => {
        const run = await db.payroll.runs.get(runId);
        if (!run) throw new Error('Payroll run not found');
        const items = await db.payroll.runs.items(runId);
        return buildRunCsv(run, items);
      }
    },

    payslips: {
      listMine: async (workspaceId: string, userId: string): Promise<Payslip[]> => {
        const { data, error } = await client.from('payslips').select('*')
          .eq('workspace_id', workspaceId).eq('user_id', userId)
          ;
        if (error) throw error;
        const { data: ws } = await payrollDoc('workspaces', workspaceId).select('id, name').maybeSingle();
        const names = await payrollNames((data ?? []).map((row: any) => row.user_id));
        return byPayrollCreated(data ?? [], true).map((r: any) => ({
          ...r, user_name: names.get(r.user_id) ?? null, workspace_name: ws?.name ?? null,
        })) as Payslip[];
      },
      listForRun: async (runId: string): Promise<Payslip[]> => {
        let q = client.from('payslips').select('*').eq('payroll_run_id', runId);
        if (backendMode === 'firebase') {
          const run = await db.payroll.runs.get(runId);
          if (!run) throw new Error('Payroll run not found');
          q = q.eq('workspace_id', run.workspace_id);
        }
        const { data, error } = await q;
        if (error) throw error;
        const names = await payrollNames((data ?? []).map((row: any) => row.user_id));
        return byPayrollCreated(data ?? []).map((r: any) => ({ ...r, user_name: names.get(r.user_id) ?? null })) as Payslip[];
      },
      get: async (id: string): Promise<Payslip | null> => {
        const { data, error } = await payrollDoc('payslips', id).select('*').maybeSingle();
        if (error) throw error;
        if (!data) return null;
        const names = await payrollNames([data.user_id]);
        const { data: ws } = await payrollDoc('workspaces', data.workspace_id).select('id, name').maybeSingle();
        return { ...data, user_name: names.get(data.user_id) ?? null, workspace_name: ws?.name ?? null } as Payslip;
      }
    },

    advances: {
      list: async (workspaceId: string): Promise<Advance[]> => {
        const { data, error } = await client.from('advances').select('*').eq('workspace_id', workspaceId);
        if (error) throw error;
        const names = await payrollNames((data ?? []).map((row: any) => row.user_id));
        return byPayrollCreated(data ?? []).map((r: any) => ({
          ...r,
          user_name: names.get(r.user_id) ?? null,
          outstanding: Math.round(((Number(r.amount) || 0) - (Number(r.recovered_amount) || 0) + Number.EPSILON) * 100) / 100,
        })) as Advance[];
      },
      create: async (data: Partial<Advance> & Record<string, any>): Promise<Advance> => {
        const row = { currency: 'PKR', status: 'recorded', recovered_amount: 0, ...data };
        const { data: result, error } = await client.from('advances').insert([row]).select().single();
        if (error) throw error;
        const names = await payrollNames([result.user_id]);
        return {
          ...result, user_name: names.get(result.user_id) ?? null,
          outstanding: (Number(result.amount) || 0) - (Number(result.recovered_amount) || 0),
        } as Advance;
      },
      recordRecovery: async (id: string, amount: number): Promise<Advance> => {
        const { data: existing, error: findError } = await payrollDoc('advances', id).select('*').maybeSingle();
        if (findError) throw findError;
        if (!existing) throw new Error('Advance not found');
        const recovered = Math.min(Number(existing.amount) || 0, (Number(existing.recovered_amount) || 0) + (Number(amount) || 0));
        const patch = {
          recovered_amount: Math.round((recovered + Number.EPSILON) * 100) / 100,
          status: recovered >= (Number(existing.amount) || 0) ? 'recovered' : existing.status,
        };
        const { data: result, error } = await payrollDoc('advances', id).update(patch).select();
        if (error) throw error;
        const updated = result?.[0] ?? { ...existing, ...patch };
        const names = await payrollNames([updated.user_id]);
        return {
          ...updated, user_name: names.get(updated.user_id) ?? null,
          outstanding: Math.round(((Number(updated.amount) || 0) - (Number(updated.recovered_amount) || 0) + Number.EPSILON) * 100) / 100,
        } as Advance;
      },
      cancel: async (id: string): Promise<Advance> => {
        const { data: existing, error: findError } = await payrollDoc('advances', id).select('*').maybeSingle();
        if (findError) throw findError;
        if (!existing) throw new Error('Advance not found');
        if (existing.status !== 'recorded') throw new Error('Only recorded advances can be cancelled');
        const { data: result, error } = await payrollDoc('advances', id).update({ status: 'cancelled' }).select();
        if (error) throw error;
        const updated = result?.[0] ?? { ...existing, status: 'cancelled' };
        const names = await payrollNames([updated.user_id]);
        return {
          ...updated, user_name: names.get(updated.user_id) ?? null,
          outstanding: (Number(updated.amount) || 0) - (Number(updated.recovered_amount) || 0),
        } as Advance;
      }
    }
  },

  // ── Billing (Phase 4k) ────────────────────────────────────────────────────
  // The canonical plan catalogue + pricing math live in src/lib/billing.ts.
  // Plans are product-global (no workspace field); subscriptions and
  // invoices are per-workspace and Owner/Admin-scoped in firestore.rules.
  // Everything runs in demo mode until the live Stripe backend exists:
  // plan changes are recorded and invoiced as 'demo_not_charged' — no
  // payment is ever taken here.
  billing: {
    plans: {
      /**
       * Active plans sorted by sort_order. Seeds the canonical catalogue
       * (DEFAULT_PLANS via buildDefaultPlans) when billing_plans is empty —
       * idempotent; hosted read-only views opt out of seeding.
       */
      list: async ({ seedIfEmpty = true }: { seedIfEmpty?: boolean } = {}): Promise<BillingPlan[]> => {
        const { data, error } = await client.from('billing_plans').select('*').order('sort_order', { ascending: true });
        if (error) throw error;
        let plans = (data ?? []) as BillingPlan[];
        if (plans.length === 0 && seedIfEmpty) {
          const seeded = buildDefaultPlans(new Date().toISOString());
          const { error: seedError } = await client.from('billing_plans').insert(seeded).select();
          if (seedError) throw seedError;
          const { data: after, error: afterError } = await client.from('billing_plans').select('*').order('sort_order', { ascending: true });
          if (afterError) throw afterError;
          plans = (after ?? []) as BillingPlan[];
        }
        return plans
          .filter((p) => p.active)
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      },

      update: async (id: string, patch: Partial<BillingPlan>): Promise<BillingPlan> => {
        const allowed: Array<keyof BillingPlan> = [
          'name', 'description', 'price_monthly', 'price_annual', 'currency',
          'limits', 'features', 'highlighted', 'sort_order', 'active',
        ];
        const clean: Record<string, any> = { updated_at: new Date().toISOString() };
        for (const key of allowed) {
          if (patch[key] !== undefined) clean[key] = patch[key];
        }
        const { data: result, error } = await client.from('billing_plans').update(clean).eq('id', id).select();
        if (error) throw error;
        if (!result || result.length === 0) throw new Error('Billing plan not found');
        return result[0] as BillingPlan;
      }
    },

    subscription: {
      /** Latest subscription row for the workspace, or null. */
      get: async (workspaceId: string): Promise<Subscription | null> => {
        const { data, error } = await client.from('subscriptions')
          .select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
        if (error) throw error;
        const rows = (data ?? []) as Subscription[];
        return rows[0] ?? null;
      },

      /**
       * Returns the workspace's subscription, creating the default when none
       * exists: Growth plan, monthly cycle, demo provider, active, seats =
       * current member count (min 1). NO invoice is generated here — nothing
       * was ever charged; invoices come only from explicit plan changes.
       */
      ensure: async (workspaceId: string): Promise<Subscription> => {
        const existing = await db.billing.subscription.get(workspaceId);
        if (existing) return existing;
        await db.billing.plans.list(); // catalogue must exist for plan ids to resolve
        const now = new Date().toISOString();
        const seats = Math.max(1, await billingMemberCount(workspaceId));
        const row: Record<string, any> = {
          workspace_id: workspaceId,
          organization_id: await billingOrganizationId(workspaceId),
          plan_id: 'plan_growth',
          status: 'active',
          billing_cycle: 'monthly',
          seats,
          provider: 'demo',
          current_period_start: now,
          current_period_end: periodEndFor(now, 'monthly'),
          updated_at: now,
        };
        const { data: result, error } = await client.from('subscriptions').insert([row]).select().single();
        if (error) throw error;
        return (result ?? row) as Subscription;
      }
    },

    /**
     * Switches the workspace to a plan + cycle: updates the subscription
     * (fresh period, seats = current member count) and records a demo
     * invoice for the new period. Throws when the target plan does not
     * exist / is inactive, or when the workspace is already on that exact
     * plan and cycle.
     */
    changePlan: async (
      workspaceId: string,
      planId: string,
      cycle: BillingCycle,
    ): Promise<{ subscription: Subscription; invoice: BillingInvoice }> => {
      const plans = await db.billing.plans.list();
      const target = plans.find((p) => p.id === planId);
      if (!target) throw new Error(`Billing plan not found or inactive: ${planId}`);
      const current = await db.billing.subscription.ensure(workspaceId);
      if (current.plan_id === planId && current.billing_cycle === cycle) {
        throw new Error('Workspace is already on this plan and cycle');
      }
      const fromPlan = plans.find((p) => p.id === current.plan_id) ?? null;

      const now = new Date().toISOString();
      const seats = Math.max(1, await billingMemberCount(workspaceId));
      const periodStart = now;
      const periodEnd = periodEndFor(now, cycle);
      const patch: Record<string, any> = {
        plan_id: planId,
        billing_cycle: cycle,
        seats,
        status: 'active',
        current_period_start: periodStart,
        current_period_end: periodEnd,
        updated_at: now,
      };
      const { data: updatedRows, error: updateError } = await client.from('subscriptions')
        .update(patch).eq('id', current.id).select();
      if (updateError) throw updateError;
      const subscription = (updatedRows?.[0] ?? { ...current, ...patch }) as Subscription;

      const existingInvoices = await db.billing.invoices.list(workspaceId);
      const number = `INV-${String(existingInvoices.length + 1).padStart(4, '0')}`;
      const unitPrice = planPriceForCycle(target, cycle);
      const amount = computeInvoiceAmount(target, cycle, seats);
      const invoiceRow: Record<string, any> = {
        workspace_id: workspaceId,
        number,
        subscription_id: subscription.id,
        plan_id: target.id,
        plan_name: target.name,
        description: `${fromPlan?.name ?? current.plan_id} → ${target.name} (${cycle})`,
        seats,
        billing_cycle: cycle,
        unit_price: unitPrice,
        amount,
        currency: 'USD',
        status: 'demo_not_charged',
        provider: 'demo',
        issued_at: now,
        period_start: periodStart,
        period_end: periodEnd,
      };
      const { data: invoiceResult, error: invoiceError } = await client.from('billing_invoices')
        .insert([invoiceRow]).select().single();
      if (invoiceError) throw invoiceError;
      const invoice = (invoiceResult ?? invoiceRow) as BillingInvoice;

      await db.activity.log(workspaceId, 'billing.plan_changed', 'subscription', subscription.id, {
        from_plan: current.plan_id, to_plan: planId, cycle, amount,
      });
      return { subscription, invoice };
    },

    invoices: {
      /** The workspace's invoices, newest first. */
      list: async (workspaceId: string): Promise<BillingInvoice[]> => {
        const { data, error } = await client.from('billing_invoices')
          .select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
        if (error) throw error;
        return (data ?? []) as BillingInvoice[];
      }
    },

    /**
     * Current usage for limit checks: member count, project count, and
     * total stored bytes — the sum of `size_bytes` over the workspace's
     * files rows (the field the Phase 4d files repo writes; missing or
     * non-numeric values count as 0).
     */
    usage: async (workspaceId: string): Promise<{ members: number; projects: number; storage_bytes: number }> => {
      const members = await billingMemberCount(workspaceId);
      const { data: projectRows, error: projectError } = await client.from('projects')
        .select('id').eq('workspace_id', workspaceId);
      if (projectError) throw projectError;
      const { data: fileRows, error: fileError } = await client.from('files')
        .select('size_bytes').eq('workspace_id', workspaceId);
      if (fileError) throw fileError;
      const storageBytes = (fileRows ?? []).reduce(
        (sum: number, f: any) => sum + (typeof f?.size_bytes === 'number' && Number.isFinite(f.size_bytes) ? f.size_bytes : 0),
        0,
      );
      return { members, projects: (projectRows ?? []).length, storage_bytes: storageBytes };
    }
  },

  // ── Integrations (Phase 4j) ───────────────────────────────────────────────
  // Catalogue + verification helpers live in ./integrations. Non-webhook
  // providers are singletons per workspace; webhooks are many rows with
  // provider 'webhook'. Plaintext secrets are never stored for webhooks or
  // API keys — only SHA-256 hashes plus a display prefix.
  integrations: {
    list: async (workspaceId: string): Promise<IntegrationRecord[]> => {
      const { data, error } = await client.from('integrations')
        .select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as IntegrationRecord[];
    },

    get: async (workspaceId: string, provider: string): Promise<IntegrationRecord | null> => {
      return findIntegrationRow(workspaceId, provider);
    },

    connect: async (workspaceId: string, provider: string, config: Record<string, any>): Promise<IntegrationRecord> => {
      const def = catalogueById(provider);
      if (!def) throw new Error(`Unknown integration provider: ${provider}`);
      if (def.availability !== 'connectable') {
        throw new Error(def.availability === 'coming_soon'
          ? (def.unavailableNote ?? `${def.name} is not available yet.`)
          : `This integration cannot be connected in demo mode. ${def.unavailableNote ?? ''}`.trim());
      }
      for (const field of def.fields) {
        if (!field.required) continue;
        const value = config?.[field.key];
        if (value === undefined || value === null || String(value).trim() === '') {
          throw new Error(`Missing required field: ${field.label} (${field.key})`);
        }
      }
      const user = await getCurrentUser();
      const now = new Date().toISOString();
      const storedConfig = { ...(config ?? {}), verification: { status: 'not_run' } };
      const existing = await findIntegrationRow(workspaceId, provider);
      if (existing) {
        const patch: Record<string, any> = {
          name: def.name, status: 'configured', config: storedConfig, updated_at: now,
        };
        const { data: result, error } = await client.from('integrations').update(patch).eq('id', existing.id).select();
        if (error) throw error;
        return (result?.[0] ?? { ...existing, ...patch }) as IntegrationRecord;
      }
      const row: Record<string, any> = {
        workspace_id: workspaceId,
        provider,
        name: def.name,
        status: 'configured',
        config: storedConfig,
        created_by: user?.id ?? null,
        updated_at: now,
      };
      const { data: result, error } = await client.from('integrations').insert([row]).select().single();
      if (error) throw error;
      return (result ?? row) as IntegrationRecord;
    },

    updateConfig: async (workspaceId: string, provider: string, config: Record<string, any>): Promise<IntegrationRecord> => {
      const existing = await findIntegrationRow(workspaceId, provider);
      if (!existing) throw new Error(`Integration not connected: ${provider}`);
      const now = new Date().toISOString();
      const patch: Record<string, any> = {
        status: 'configured',
        config: {
          ...(existing.config ?? {}),
          ...(config ?? {}),
          verification: { status: 'not_run' },
        },
        updated_at: now,
      };
      const { data: result, error } = await client.from('integrations').update(patch).eq('id', existing.id).select();
      if (error) throw error;
      return (result?.[0] ?? { ...existing, ...patch }) as IntegrationRecord;
    },

    verify: async (workspaceId: string, provider: string): Promise<IntegrationRecord> => {
      const row = await findIntegrationRow(workspaceId, provider);
      if (!row) throw new Error(`Integration not connected: ${provider}`);
      const def = catalogueById(provider);
      if (!def) throw new Error(`Unknown integration provider: ${provider}`);
      const result = await runVerification(def, row.config ?? {});
      return applyVerificationResult(row, result);
    },

    disconnect: async (workspaceId: string, provider: string): Promise<void> => {
      const row = await findIntegrationRow(workspaceId, provider);
      if (!row) return;
      const { error } = await client.from('integrations').delete().eq('id', row.id);
      if (error) throw error;
    },

    listWebhooks: async (workspaceId: string): Promise<IntegrationRecord[]> => {
      const { data, error } = await client.from('integrations')
        .select('*').eq('workspace_id', workspaceId).eq('provider', 'webhook')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as IntegrationRecord[];
    },

    createWebhook: async (
      workspaceId: string,
      input: { name: string; url: string; events: string[] },
    ): Promise<{ record: IntegrationRecord; signingSecret: string }> => {
      if (!input?.url?.trim()) throw new Error('Webhook URL is required');
      const user = await getCurrentUser();
      const signingSecret = generateSecret('whsec_', 32);
      const row: Record<string, any> = {
        workspace_id: workspaceId,
        provider: 'webhook',
        name: input.name?.trim() || 'Webhook',
        status: 'configured',
        config: {
          url: input.url.trim(),
          events: input.events ?? [],
          // Only the hash + prefix are stored; the plaintext secret is
          // returned once from this call and never persisted.
          signing_secret_hash: await hashSecret(signingSecret),
          signing_secret_prefix: signingSecret.slice(0, 12),
          verification: { status: 'not_run' },
        },
        created_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };
      const { data: result, error } = await client.from('integrations').insert([row]).select().single();
      if (error) throw error;
      return { record: (result ?? row) as IntegrationRecord, signingSecret };
    },

    deleteWebhook: async (workspaceId: string, id: string): Promise<void> => {
      const { data: row, error: findError } = await client.from('integrations')
        .select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!row || row.workspace_id !== workspaceId || row.provider !== 'webhook') {
        throw new Error('Webhook not found');
      }
      const { error } = await client.from('integrations').delete().eq('id', id);
      if (error) throw error;
    },

    testWebhook: async (workspaceId: string, id: string): Promise<IntegrationRecord> => {
      const { data: row, error: findError } = await client.from('integrations')
        .select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!row || row.workspace_id !== workspaceId || row.provider !== 'webhook') {
        throw new Error('Webhook not found');
      }
      const syntheticDef: IntegrationDef = {
        id: 'webhook', name: row.name, description: '', category: 'Webhook',
        authType: 'webhook', availability: 'connectable', verifyKind: 'webhook_post', fields: [],
      };
      const result = await runVerification(syntheticDef, row.config ?? {});
      return applyVerificationResult(row as IntegrationRecord, result);
    },

    emailStatus: async (workspaceId: string): Promise<{ state: IntegrationStatus; record: IntegrationRecord | null }> => {
      const record = await findIntegrationRow(workspaceId, 'resend');
      return { state: effectiveStatus(record), record };
    }
  },

  // ── API Keys (Phase 4j) ───────────────────────────────────────────────────
  // Secrets are generated here, returned ONCE, and only their SHA-256 hash
  // plus a display prefix are stored.
  apiKeys: {
    list: async (workspaceId: string): Promise<ApiKeyRecord[]> => {
      const { data, error } = await client.from('api_keys')
        .select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ApiKeyRecord[];
    },

    create: async (workspaceId: string, name: string): Promise<{ record: ApiKeyRecord; secret: string }> => {
      if (!name?.trim()) throw new Error('API key name is required');
      const user = await getCurrentUser();
      const secret = generateSecret('fsk_live_', 40);
      const row: Record<string, any> = {
        workspace_id: workspaceId,
        name: name.trim(),
        key_prefix: secret.slice(0, 13),
        key_hash: await hashSecret(secret),
        status: 'active',
        created_by: user?.id ?? null,
        last_used_at: null,
        revoked_at: null,
      };
      const { data: result, error } = await client.from('api_keys').insert([row]).select().single();
      if (error) throw error;
      return { record: (result ?? row) as ApiKeyRecord, secret };
    },

    revoke: async (workspaceId: string, id: string): Promise<ApiKeyRecord> => {
      const { data: existing, error: findError } = await client.from('api_keys')
        .select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!existing || existing.workspace_id !== workspaceId) throw new Error('API key not found');
      if (existing.status === 'revoked') throw new Error('API key is already revoked');
      const patch: Record<string, any> = { status: 'revoked', revoked_at: new Date().toISOString() };
      const { data: result, error } = await client.from('api_keys').update(patch).eq('id', id).select();
      if (error) throw error;
      return (result?.[0] ?? { ...existing, ...patch }) as ApiKeyRecord;
    },

    regenerate: async (workspaceId: string, id: string): Promise<{ record: ApiKeyRecord; secret: string }> => {
      const { data: existing, error: findError } = await client.from('api_keys')
        .select('*').eq('id', id).maybeSingle();
      if (findError) throw findError;
      if (!existing || existing.workspace_id !== workspaceId) throw new Error('API key not found');
      if (existing.status !== 'revoked') {
        const { error } = await client.from('api_keys')
          .update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
      }
      // Fresh key under the same name; the new secret is returned once.
      const created = await (async () => {
        const user = await getCurrentUser();
        const secret = generateSecret('fsk_live_', 40);
        const row: Record<string, any> = {
          workspace_id: workspaceId,
          name: existing.name,
          key_prefix: secret.slice(0, 13),
          key_hash: await hashSecret(secret),
          status: 'active',
          created_by: user?.id ?? null,
          last_used_at: null,
          revoked_at: null,
        };
        const { data: result, error } = await client.from('api_keys').insert([row]).select().single();
        if (error) throw error;
        return { record: (result ?? row) as ApiKeyRecord, secret };
      })();
      return created;
    }
  }
};

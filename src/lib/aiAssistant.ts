import { db } from './db';
import { backendMode } from './backend';
import { generateAIResponse, type AiChatMessage } from './ai';
import { dayRange, weekRange, filterEntriesByRange, sumEntriesSeconds, formatHM, localDateKey, monthRange } from './time';
import type {
  Task, Project, LeaveRequest, LeaveBalanceSummary, TimeEntry, CalendarEvent, Reminder,
} from './database.types';

/**
 * The assistant engine (Phase 4i) — ONE engine behind both surfaces (the
 * /ai page and the global ⌘K overlay), per REQUIREMENTS §13.
 *
 * Two modes, chosen by the backend mode, never by a settings toggle:
 *
 * - Firebase mode: questions go to the aiChat Cloud Function (server-side
 *   OpenAI key) grounded in workspace context — see src/lib/ai.ts.
 * - Local/demo mode: there is NO model and this module never pretends
 *   otherwise. `answerQuestion` answers from a snapshot of the workspace's
 *   own real data (tasks, projects, leave, time, meetings, reminders —
 *   computed through the same repositories the UI uses). Questions it
 *   cannot answer from data get an honest explanation, not invented prose.
 *
 * Payroll data is NEVER read here: salary data is Owner/Admin-only and
 * must not leak into assistant answers for anyone (see docs/ai-assistant.md).
 */

export interface AssistantAction {
  action: 'create_task' | 'create_reminder' | 'schedule_meeting';
  payload: Record<string, any>;
}

export interface AssistantReply {
  text: string;
  action?: AssistantAction;
  source: 'local-data' | 'model';
}

export type AssistantMode = 'local-demo' | 'model';

export function assistantMode(): AssistantMode {
  return backendMode === 'firebase' ? 'model' : 'local-demo';
}

export const LOCAL_MODE_NOTICE =
  'Demo assistant — no AI model is connected yet. Answers below are computed live from this workspace\'s data (tasks, leave, time, meetings). Free-form writing and summarising arrive when Flow-sync is connected to Firebase with a server-side OpenAI key.';

export interface WorkspaceSnapshot {
  tasks: Task[];
  projects: Project[];
  approvedLeave: LeaveRequest[];
  myLeave: LeaveRequest[];
  myBalances: LeaveBalanceSummary[];
  pendingApprovalsForMe: LeaveRequest[];
  myEntries: TimeEntry[];
  meetings: CalendarEvent[];
  myReminders: Reminder[];
  unavailable: readonly SnapshotSource[];
}

type SnapshotData = Omit<WorkspaceSnapshot, 'unavailable'>;
type SnapshotSource = keyof SnapshotData;
const sourceLabels: Record<SnapshotSource, string> = {
  tasks: 'Tasks',
  projects: 'Projects',
  approvedLeave: 'Approved leave',
  myLeave: 'Your leave requests',
  myBalances: 'Your leave balances',
  pendingApprovalsForMe: 'Leave approvals',
  myEntries: 'Your time entries',
  meetings: 'Calendar',
  myReminders: 'Your reminders',
};

function unavailableMessage(source: SnapshotSource): string {
  return `Couldn’t load ${sourceLabels[source]} right now. Try again to check this source.`;
}

/** Keep a failed source distinct from a successfully loaded, empty list. */
export async function buildWorkspaceSnapshot(workspaceId: string, userId: string): Promise<WorkspaceSnapshot> {
  const unavailable = new Set<SnapshotSource>();
  const load = async <K extends SnapshotSource>(source: K, read: () => Promise<SnapshotData[K]>, personal = false): Promise<SnapshotData[K]> => {
    try {
      if (workspaceId.trim() && (!personal || userId.trim())) {
        const rows = await read();
        if (Array.isArray(rows)) return rows;
      }
    } catch {
      // Never echo repository errors or use a failed result as a verified zero.
    }
    unavailable.add(source);
    return [] as SnapshotData[K];
  };
  const year = new Date().getFullYear();
  const [tasks, projects, approvedLeave, myLeave, myBalances, pendingApprovalsForMe, myEntries, meetings, myReminders] =
    await Promise.all([
      load('tasks', () => db.tasks.listWorkspaceTasks(workspaceId)),
      load('projects', () => db.projects.list(workspaceId)),
      load('approvedLeave', () => db.leaveRequests.list(workspaceId, { status: 'approved' })),
      load('myLeave', () => db.leaveRequests.list(workspaceId, { userId }), true),
      load('myBalances', () => db.leaveBalances.forUser(workspaceId, userId, year), true),
      load('pendingApprovalsForMe', () => db.leaveRequests.list(workspaceId, { approverId: userId, status: 'pending' }), true),
      load('myEntries', () => db.timeEntries.list(workspaceId, userId), true),
      load('meetings', () => db.calendar.list(workspaceId)),
      load('myReminders', () => db.reminders.list(workspaceId, userId), true),
    ]);
  return { tasks, projects, approvedLeave, myLeave, myBalances, pendingApprovalsForMe, myEntries, meetings, myReminders, unavailable: [...unavailable] };
}

// ── Pure answer logic (unit-tested in phase4i.test.ts) ─────────────────────

const DONE_STATUSES = new Set(['done', 'completed', 'complete', 'closed']);
const MAX_LIST = 8;

function isDone(task: Task): boolean {
  return DONE_STATUSES.has((task.status ?? '').trim().toLowerCase());
}

function isOpen(task: Task): boolean {
  return !isDone(task) && !task.is_archived;
}

/** 'YYYY-MM-DD' for a date-only or ISO value, in local terms. */
function dateKeyOf(value?: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : localDateKey(d);
}

function fmtDate(key: string | null): string {
  if (!key) return 'no date';
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
}

function bulletList<T>(items: T[], render: (item: T) => string): string {
  const shown = items.slice(0, MAX_LIST).map((i) => `• ${render(i)}`);
  if (items.length > MAX_LIST) shown.push(`• …and ${items.length - MAX_LIST} more`);
  return shown.join('\n');
}

function taskLine(t: Task): string {
  const bits = [t.title];
  const project = (t as any).projects?.name as string | undefined;
  if (project) bits.push(`(${project})`);
  const due = dateKeyOf(t.due_date);
  if (due) bits.push(`— due ${fmtDate(due)}`);
  if (t.status) bits.push(`[${t.status}]`);
  return bits.join(' ');
}

function leaveLine(r: LeaveRequest): string {
  const who = r.user_name ?? 'A team member';
  const type = r.type_name ?? 'Leave';
  return `${who} — ${type}, ${fmtDate(r.start_date)} → ${fmtDate(r.end_date)} (${r.days_count} day${r.days_count === 1 ? '' : 's'})`;
}

function capabilitiesText(): string {
  return [
    'I can answer from this workspace\'s live data. Try:',
    '• "Show overdue tasks" or "What\'s due this week?"',
    '• "Who is on leave today?" or "What is my leave balance?"',
    '• "How much time did I track this week?"',
    '• "What meetings do I have today?"',
    '• "What needs my attention today?" for a daily summary',
    '• "Create a task: <title>" or "Remind me to <thing> tomorrow" — I\'ll ask you to confirm before creating anything.',
    '',
    LOCAL_MODE_NOTICE,
  ].join('\n');
}

/** Parses a trailing day phrase ("tomorrow", "on friday", "next week") off a
 *  reminder request; returns the cleaned title and a due date key. */
function parseReminderDue(text: string, now: Date): { title: string; dueKey: string } {
  let title = text.trim();
  let due = new Date(now);
  const lower = title.toLowerCase();
  const weekday = lower.match(/\b(?:on\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*$/);
  if (/\btomorrow\s*$/.test(lower)) {
    due.setDate(due.getDate() + 1);
    title = title.replace(/\s*tomorrow\s*$/i, '');
  } else if (/\btoday\s*$/.test(lower)) {
    title = title.replace(/\s*today\s*$/i, '');
  } else if (/\bnext week\s*$/.test(lower)) {
    due.setDate(due.getDate() + 7);
    title = title.replace(/\s*next week\s*$/i, '');
  } else if (weekday) {
    const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const target = names.indexOf(weekday[1]);
    let add = (target - due.getDay() + 7) % 7;
    if (add === 0) add = 7;
    due.setDate(due.getDate() + add);
    title = title.replace(/\s*(?:on\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*$/i, '');
  } else {
    due.setDate(due.getDate() + 1); // no day given — default to tomorrow
  }
  return { title: title.trim(), dueKey: localDateKey(due) };
}

export function answerQuestion(
  question: string,
  snap: WorkspaceSnapshot,
  userId: string,
  now: Date = new Date(),
): AssistantReply {
  const command = question.trim();
  const q = command.toLowerCase();
  const todayKey = localDateKey(now);
  const reply = (text: string, action?: AssistantAction): AssistantReply => ({ text, action, source: 'local-data' });
  const unavailable = (source: SnapshotSource) => snap.unavailable.includes(source);

  // ── Action commands (proposed, never executed without confirmation) ──
  const taskCmd = command.match(/^(?:please\s+)?(?:create|add|make|new)\s+(?:a\s+)?task\b[:\s]*(.+)$/i);
  if (taskCmd) {
    const title = taskCmd[1].trim();
    if (title) {
      const pretty = title.charAt(0).toUpperCase() + title.slice(1);
      return reply(
        `I can create the task "${pretty}" — confirm below and I'll add it to your workspace.`,
        { action: 'create_task', payload: { title: pretty } },
      );
    }
  }
  const remindCmd = command.match(/^(?:please\s+)?remind me\s+(?:to\s+)?(.+)$/i);
  if (remindCmd) {
    const { title, dueKey } = parseReminderDue(remindCmd[1], now);
    if (title) {
      const pretty = title.charAt(0).toUpperCase() + title.slice(1);
      return reply(
        `I can set a reminder "${pretty}" for ${fmtDate(dueKey)} — confirm below and I'll create it.`,
        { action: 'create_reminder', payload: { title: pretty, due_date: dueKey } },
      );
    }
  }

  if (/\b(payroll|payslips?|salary|salaries|compensation)\b/.test(q)) {
    return reply("I can't answer that one from workspace data. The assistant does not access payroll records. Use Payroll if you have access.");
  }

  // ── Greeting / help ──
  if (/^(hi|hello|hey|salam|aoa)\b/.test(q) && q.length < 30) {
    return reply(`Hi! ${capabilitiesText()}`);
  }
  if (/\bhelp\b|what can you do|capabilit|who are you/.test(q)) {
    return reply(capabilitiesText());
  }

  const openTasks = snap.tasks.filter(isOpen);
  const overdue = openTasks
    .filter((t) => { const k = dateKeyOf(t.due_date); return k !== null && k < todayKey; })
    .sort((a, b) => (dateKeyOf(a.due_date) ?? '').localeCompare(dateKeyOf(b.due_date) ?? ''));
  const dueToday = openTasks.filter((t) => dateKeyOf(t.due_date) === todayKey);
  // weekRange().to is next Monday (exclusive) — the last day IN the week is Sunday.
  const weekEnd = weekRange(now).to;
  weekEnd.setDate(weekEnd.getDate() - 1);
  const weekEndKey = localDateKey(weekEnd);
  const dueThisWeek = openTasks.filter((t) => {
    const k = dateKeyOf(t.due_date);
    return k !== null && k >= todayKey && k <= weekEndKey;
  });
  const myTasks = openTasks.filter((t) => t.assignee_id === userId);

  // ── Daily summary / attention ──
  if (/summar|attention|brief|what.*(happening|going on).*today|how does today look/.test(q) && !/meeting/.test(q)) {
    const usedSources: SnapshotSource[] = ['tasks', 'meetings', 'approvedLeave', 'pendingApprovalsForMe', 'myEntries'];
    const missing = usedSources.filter(unavailable);
    const lines: string[] = [missing.length === usedSources.length
      ? 'I couldn’t build today’s summary.'
      : missing.length ? 'Today’s summary is incomplete. Here’s what I could check:'
        : 'Today’s summary, based on workspace records:'];
    if (!unavailable('tasks')) {
      lines.push(overdue.length
        ? `\nOverdue tasks (${overdue.length}):\n${bulletList(overdue.slice(0, 5), taskLine)}`
        : '\nNo overdue tasks found.');
      lines.push(dueToday.length
        ? `\nDue today (${dueToday.length}):\n${bulletList(dueToday, taskLine)}`
        : 'No open tasks are due today.');
    }
    if (!unavailable('meetings')) {
      const todaysMeetings = snap.meetings.filter((m) => dateKeyOf(m.start_time) === todayKey);
      lines.push(todaysMeetings.length
        ? `\nMeetings today (${todaysMeetings.length}):\n${bulletList(todaysMeetings, (m) => `${m.title} — ${fmtTime(m.start_time)}`)}`
        : 'No meetings on the calendar today.');
    }
    const onLeaveToday = snap.approvedLeave.filter((r) => r.start_date <= todayKey && r.end_date >= todayKey);
    if (!unavailable('approvedLeave') && onLeaveToday.length) {
      lines.push(`\nOn leave today (${onLeaveToday.length}):\n${bulletList(onLeaveToday, leaveLine)}`);
    }
    if (!unavailable('pendingApprovalsForMe') && snap.pendingApprovalsForMe.length) {
      lines.push(`\nLeave requests waiting for your decision: ${snap.pendingApprovalsForMe.length}.`);
    }
    if (!unavailable('myEntries')) {
      const todayRange = dayRange(now);
      const todaySeconds = sumEntriesSeconds(filterEntriesByRange(snap.myEntries, todayRange.from, todayRange.to), now);
      lines.push(`\nTime you've tracked today: ${formatHM(todaySeconds)}.`);
    }
    if (missing.length) {
      lines.push(`\nCouldn’t load: ${missing.map(source => sourceLabels[source]).join(', ')}. Try again for a complete summary.`);
    }
    return reply(lines.join('\n'));
  }

  // ── Leave ──
  if (/leave balance|how much leave|leave do i have|remaining leave|leave left/.test(q)) {
    if (unavailable('myBalances')) return reply(unavailableMessage('myBalances'));
    if (snap.myBalances.length === 0) {
      return reply('No leave types are set up for this workspace yet, so there\'s no balance to report. An admin can set up leave policies under Leave → Policies.');
    }
    const lines = snap.myBalances.map((b) => b.remaining === null
      ? `• ${b.type_name}: no fixed cap — ${b.used} day(s) used this year`
      : `• ${b.type_name}: ${b.remaining} of ${b.entitlement ?? 0} days remaining (${b.used} used${b.pending ? `, ${b.pending} pending` : ''})`);
    return reply(`Your leave balance for ${now.getFullYear()}:\n${lines.join('\n')}`);
  }
  if (/my leave|leave requests? (did|have)|my requests/.test(q)) {
    if (unavailable('myLeave')) return reply(unavailableMessage('myLeave'));
    if (snap.myLeave.length === 0) return reply('You have no leave requests on record in this workspace.');
    const pending = snap.myLeave.filter((r) => r.status === 'pending');
    const upcoming = snap.myLeave.filter((r) => r.status === 'approved' && r.end_date >= todayKey);
    const ownLine = (r: LeaveRequest) => `${r.type_name ?? 'Leave'}, ${fmtDate(r.start_date)} → ${fmtDate(r.end_date)} (${r.days_count} day${r.days_count === 1 ? '' : 's'})`;
    const lines: string[] = [`You have ${snap.myLeave.length} leave request(s) on record.`];
    if (pending.length) lines.push(`\nPending (${pending.length}):\n${bulletList(pending, ownLine)}`);
    if (upcoming.length) lines.push(`\nApproved & upcoming (${upcoming.length}):\n${bulletList(upcoming, ownLine)}`);
    return reply(lines.join('\n'));
  }
  if (/on leave|who.*leave|leave today|leave this week|team.*leave/.test(q)) {
    if (unavailable('approvedLeave')) return reply(unavailableMessage('approvedLeave'));
    const thisWeek = /week/.test(q);
    const rangeEnd = thisWeek ? weekEndKey : todayKey;
    const rows = snap.approvedLeave.filter((r) => r.start_date <= rangeEnd && r.end_date >= todayKey);
    if (rows.length === 0) {
      return reply(thisWeek ? 'Nobody is on approved leave this week.' : 'Nobody is on approved leave today.');
    }
    return reply(`${thisWeek ? 'On leave this week' : 'On leave today'} (${rows.length}):\n${bulletList(rows, leaveLine)}`);
  }
  if (/leave/.test(q) && /approv|pending/.test(q)) {
    if (unavailable('pendingApprovalsForMe')) return reply(unavailableMessage('pendingApprovalsForMe'));
    if (snap.pendingApprovalsForMe.length === 0) return reply('No leave requests are waiting for your approval.');
    return reply(`Leave requests waiting for your decision (${snap.pendingApprovalsForMe.length}):\n${bulletList(snap.pendingApprovalsForMe, leaveLine)}`);
  }

  // ── Time ──
  if (/time track|time (?:did i|have i) track|time entries|hours|tracked|timesheet|worked/.test(q)) {
    if (unavailable('myEntries')) return reply(unavailableMessage('myEntries'));
    const isWeek = /week/.test(q);
    const isMonth = /month/.test(q);
    const range = isWeek ? weekRange(now) : isMonth
      ? monthRange(now)
      : dayRange(now);
    const seconds = sumEntriesSeconds(filterEntriesByRange(snap.myEntries, range.from, range.to), now);
    const label = isWeek ? 'this week' : isMonth ? 'this month' : 'today';
    const entries = filterEntriesByRange(snap.myEntries, range.from, range.to).length;
    return reply(entries === 0
      ? `You've tracked no time ${label} yet — start the timer on the Time Tracker page and I'll count it here.`
      : `You've tracked ${formatHM(seconds)} ${label} across ${entries} entr${entries === 1 ? 'y' : 'ies'}.`);
  }

  // ── Meetings ──
  if (/meeting|calendar|agenda|schedule/.test(q)) {
    if (unavailable('meetings')) return reply(unavailableMessage('meetings'));
    const chronological = [...snap.meetings].sort((a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    const todays = chronological.filter((m) => dateKeyOf(m.start_time) === todayKey);
    if (/today/.test(q)) {
      return reply(todays.length === 0
        ? 'No meetings on the calendar today.'
        : `Meetings today (${todays.length}):\n${bulletList(todays, (m) => `${m.title} — ${fmtTime(m.start_time)}`)}`);
    }
    const upcoming = chronological.filter((m) => new Date(m.start_time).getTime() >= now.getTime());
    return reply(upcoming.length === 0
      ? 'No upcoming meetings on the calendar.'
      : `Upcoming meetings (${upcoming.length}):\n${bulletList(upcoming, (m) => `${m.title} — ${fmtDate(dateKeyOf(m.start_time))} ${fmtTime(m.start_time)}`)}`);
  }

  // ── Tasks ──
  if (/overdue|past due|late tasks?/.test(q)) {
    if (unavailable('tasks')) return reply(unavailableMessage('tasks'));
    return reply(overdue.length === 0
      ? 'No overdue tasks found.'
      : `Overdue tasks (${overdue.length}):\n${bulletList(overdue, taskLine)}`);
  }
  if (/due today/.test(q)) {
    if (unavailable('tasks')) return reply(unavailableMessage('tasks'));
    return reply(dueToday.length === 0
      ? 'No tasks are due today.'
      : `Due today (${dueToday.length}):\n${bulletList(dueToday, taskLine)}`);
  }
  if (/due this week|due.*week|this week.*due/.test(q)) {
    if (unavailable('tasks')) return reply(unavailableMessage('tasks'));
    return reply(dueThisWeek.length === 0
      ? 'No tasks are due this week.'
      : `Due this week (${dueThisWeek.length}):\n${bulletList(dueThisWeek, taskLine)}`);
  }
  if (/my tasks|assigned to me|do i have to do|\btasks? (?:do i have|are mine)\b/.test(q)) {
    if (unavailable('tasks')) return reply(unavailableMessage('tasks'));
    return reply(myTasks.length === 0
      ? 'No open tasks are assigned to you right now.'
      : `Your open tasks (${myTasks.length}):\n${bulletList(myTasks, taskLine)}`);
  }

  // ── Projects ──
  if (/project/.test(q)) {
    if (unavailable('projects')) return reply(unavailableMessage('projects'));
    const active = snap.projects.filter((p) => !p.is_archived);
    if (/delay|late|risk|behind/.test(q)) {
      const pastDue = active.filter((p) => {
        const k = dateKeyOf(p.due_date);
        return k !== null && k < todayKey && !/complete|done|archived/i.test(p.status ?? '');
      });
      return reply(pastDue.length === 0
        ? 'No projects are past their due date.'
        : `Projects past their due date (${pastDue.length}):\n${bulletList(pastDue, (p) => `${p.name} — was due ${fmtDate(dateKeyOf(p.due_date))}${p.status ? ` [${p.status}]` : ''}`)}`);
    }
    if (active.length === 0) return reply('There are no active projects in this workspace yet.');
    return reply(`Active projects (${active.length}):\n${bulletList(active, (p) => `${p.name}${p.status ? ` [${p.status}]` : ''}${p.due_date ? ` — due ${fmtDate(dateKeyOf(p.due_date))}` : ''}`)}`);
  }

  // ── Reminders ──
  if (/reminder/.test(q)) {
    if (unavailable('myReminders')) return reply(unavailableMessage('myReminders'));
    const open = snap.myReminders
      .filter((r) => r.status !== 'Completed')
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    if (open.length === 0) return reply('You have no open reminders.');
    return reply(`Your open reminders (${open.length}):\n${bulletList(open, (r) => `${r.title} — ${fmtDate(r.due_date)}${r.due_date < todayKey ? ' (overdue)' : ''}`)}`);
  }

  // ── Generic tasks overview (kept after the specific intents) ──
  if (/task|to ?do/.test(q)) {
    if (unavailable('tasks')) return reply(unavailableMessage('tasks'));
    if (snap.tasks.length === 0) return reply('There are no tasks in this workspace yet.');
    const byStatus = new Map<string, number>();
    for (const t of snap.tasks) {
      if (t.is_archived) continue;
      const s = t.status ?? 'To Do';
      byStatus.set(s, (byStatus.get(s) ?? 0) + 1);
    }
    const counts = [...byStatus.entries()].map(([s, n]) => `${s}: ${n}`).join(' · ');
    const lines = [`Task overview — ${counts}.`];
    if (overdue.length) lines.push(`\nOverdue (${overdue.length}):\n${bulletList(overdue.slice(0, 5), taskLine)}`);
    return reply(lines.join('\n'));
  }

  // ── Honest fallback ──
  return reply(
    `I can't answer that one from workspace data. ${LOCAL_MODE_NOTICE}\n\n${capabilitiesText().split('\n').slice(0, 7).join('\n')}`,
  );
}

/** Extracts a ```json action block from a model reply (Firebase mode). */
export function parseModelAction(raw: string): { text: string; action?: AssistantAction } {
  const match = raw.match(/```json\s*([\s\S]*?)```/);
  if (!match) return { text: raw };
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed.action === 'string'
      && ['create_task', 'create_reminder', 'schedule_meeting'].includes(parsed.action)
      && parsed.payload && typeof parsed.payload === 'object') {
      return {
        text: raw.replace(match[0], '').trim(),
        action: { action: parsed.action, payload: parsed.payload },
      };
    }
  } catch { /* not an action block — return the text untouched */ }
  return { text: raw };
}

/**
 * The single entry point both assistant surfaces call.
 * Firebase mode → model via the aiChat function (grounded, action-aware).
 * Local mode → data-grounded demo responder.
 */
export async function askAssistant(
  question: string,
  ctx: { workspaceId: string; userId: string; history?: AiChatMessage[] },
): Promise<AssistantReply> {
  if (assistantMode() === 'model') {
    const raw = await generateAIResponse(question, ctx.workspaceId, '', ctx.history ?? []);
    const { text, action } = parseModelAction(raw);
    return { text: text || raw, action, source: 'model' };
  }
  const snap = await buildWorkspaceSnapshot(ctx.workspaceId, ctx.userId);
  return answerQuestion(question, snap, ctx.userId);
}

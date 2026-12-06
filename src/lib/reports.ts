import { db, backendMode } from './backend';

export interface WorkEntry { id: string; workspace_id: string; user_id: string; start_time: string; end_time?: string | null; duration_seconds?: number; entry_kind?: 'session' | 'segment'; session_id?: string; current_segment_id?: string; session_state?: 'running' | 'paused' | 'eod' | 'finished'; sod?: { goals: string; priorities: string; blockers: string }; eod?: { completed: string; pending: string; challenges: string }; created_at?: string }
export const canViewTeamReports = (role: string) => ['Super Admin', 'Owner', 'Admin', 'Manager'].includes(role);
export function workSeconds(entries: WorkEntry[], start: Date, end: Date, now = new Date()) {
  return entries.reduce((sum, entry) => {
    if (['sod', 'eod'].includes((entry as WorkEntry & { type?: string }).type || '')) return sum;
    const from = Date.parse(entry.start_time); const to = entry.end_time ? Date.parse(entry.end_time) : typeof entry.duration_seconds === 'number' ? from + entry.duration_seconds * 1000 : now.getTime();
    if (!Number.isFinite(from) || !Number.isFinite(to)) return sum;
    return sum + Math.max(0, Math.min(to, end.getTime(), now.getTime()) - Math.max(from, start.getTime())) / 1000;
  }, 0);
}
export function timeBounds(now = new Date()) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const week = new Date(day); week.setDate(week.getDate() - (week.getDay() + 6) % 7);
  return { day, week, month: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) };
}
export function formatTrackedTime(seconds: number) { const n = Math.max(0, Math.floor(seconds)); return `${String(Math.floor(n / 3600)).padStart(2, '0')}:${String(Math.floor(n % 3600 / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }

async function actor() { const { data: { user }, error } = await db.auth.getUser(); if (error || !user) throw new Error('Sign in to access reports.'); return user; }
async function ownEntry(ws: string, id: string) { const user = await actor(); const { data, error } = await db.from('time_entries').select('*').eq('workspace_id', ws).eq('user_id', user.id).eq('id', id).maybeSingle(); if (error) throw error; if (!data) throw new Error('Session not found in your workspace.'); return data as WorkEntry; }
async function update(ws: string, id: string, patch: Record<string, unknown>) { const user = await actor(); const { data, error } = await db.from('time_entries').update(patch).eq('workspace_id', ws).eq('user_id', user.id).eq('id', id).select(); if (error) throw error; if (!data?.length) throw new Error('Session changed or is unavailable.'); return data[0] as WorkEntry; }

export const reportsRepo = {
  async listMine(ws: string): Promise<WorkEntry[]> { const user = await actor(); const { data, error } = await db.from('time_entries').select('*').eq('workspace_id', ws).eq('user_id', user.id).order('start_time', { ascending: false }); if (error) throw error; return data || []; },
  async listTeam(ws: string): Promise<WorkEntry[]> {
    const user = await actor();
    if (backendMode === 'local') { const { data } = await db.from('profiles').select('*').eq('id', user.id).single(); if (!canViewTeamReports(data?.role || '')) throw new Error('Team reporting requires an administrator or manager.'); }
    const { data, error } = await db.from('time_entries').select('*').eq('workspace_id', ws).order('start_time', { ascending: false }); if (error) throw error; return data || [];
  },
  async start(ws: string, sod: { goals: string; priorities: string; blockers: string }, now = new Date()) {
    if (!sod.goals.trim() || !sod.priorities.trim()) throw new Error('Goals and priorities are required.');
    const existing = await reportsRepo.listMine(ws); if (existing.some(e => e.entry_kind === 'session' && e.session_state !== 'finished')) throw new Error('Finish your existing session before starting another.');
    const user = await actor(); const { data, error } = await db.from('time_entries').insert({ workspace_id: ws, user_id: user.id, start_time: now.toISOString(), end_time: null, entry_kind: 'session', session_state: 'running', sod: { goals: sod.goals.trim(), priorities: sod.priorities.trim(), blockers: sod.blockers.trim() } }).select().single(); if (error) throw error;
    return update(ws, data.id, { session_id: data.id, current_segment_id: data.id });
  },
  async pause(ws: string, id: string, stop = false, now = new Date()) {
    const root = await ownEntry(ws, id);
    if (root.session_state === 'running') { const segment = await ownEntry(ws, root.current_segment_id || id); const seconds = Math.max(0, (now.getTime() - Date.parse(segment.start_time)) / 1000); await update(ws, segment.id, { end_time: now.toISOString(), duration_seconds: seconds }); }
    else if (root.session_state !== 'paused') throw new Error('Only a running or paused session can stop.');
    return update(ws, id, { session_state: stop ? 'eod' : 'paused' });
  },
  async resume(ws: string, id: string, now = new Date()) {
    const root = await ownEntry(ws, id); if (root.session_state !== 'paused') throw new Error('Only paused sessions can resume.');
    const user = await actor(); const { data, error } = await db.from('time_entries').insert({ workspace_id: ws, user_id: user.id, start_time: now.toISOString(), end_time: null, entry_kind: 'segment', session_id: id }).select().single(); if (error) throw error;
    return update(ws, id, { session_state: 'running', current_segment_id: data.id });
  },
  async finish(ws: string, id: string, eod: { completed: string; pending: string; challenges: string }) {
    const root = await ownEntry(ws, id); if (root.session_state !== 'eod') throw new Error('Stop the timer before submitting an end-of-day report.'); if (!eod.completed.trim()) throw new Error('Completed work is required.');
    return update(ws, id, { session_state: 'finished', eod, finished_at: new Date().toISOString() });
  },
  async updateStatus(status: string) { if (!['Working', 'Away', 'In Meeting', 'Offline'].includes(status)) throw new Error('Invalid work status.'); const user = await actor(); const { error } = await db.from('profiles').update({ status }).eq('id', user.id); if (error) throw error; },
};

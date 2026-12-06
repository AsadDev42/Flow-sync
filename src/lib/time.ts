import type { TimeEntry } from './database.types';

export const FULL_DAY_SECONDS = 6 * 3600;

export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayRange(date: Date): { from: Date; to: Date } {
  const from = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const to = new Date(from); to.setDate(to.getDate() + 1);
  return { from, to };
}

export function weekRange(date: Date): { from: Date; to: Date } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diff = (day + 6) % 7; // Monday start
  const from = new Date(d); from.setDate(d.getDate() - diff);
  const to = new Date(from); to.setDate(to.getDate() + 7);
  return { from, to };
}

export function monthRange(date: Date): { from: Date; to: Date } {
  const from = new Date(date.getFullYear(), date.getMonth(), 1);
  const to = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return { from, to };
}

export function isOpenEntry(e: TimeEntry): boolean { return !e.end_time; }
export function isPausedEntry(e: TimeEntry): boolean { return isOpenEntry(e) && !!e.paused_at; }
export function isRunningEntry(e: TimeEntry): boolean { return isOpenEntry(e) && !e.paused_at; }

export function entryElapsedSeconds(e: TimeEntry, now: Date = new Date()): number {
  const start = new Date(e.start_time).getTime();
  if (Number.isNaN(start)) return 0;
  const pausedSeconds = e.paused_seconds ?? 0;
  let seconds: number;
  if (e.end_time) {
    if (e.duration_seconds != null) return Math.max(0, e.duration_seconds);
    const end = new Date(e.end_time).getTime();
    let pausedTail = 0;
    if (e.paused_at) {
      const p = new Date(e.paused_at).getTime();
      if (!Number.isNaN(p)) pausedTail = Math.max(0, (end - p) / 1000);
    }
    seconds = (end - start) / 1000 - pausedSeconds - pausedTail;
  } else if (e.paused_at) {
    const p = new Date(e.paused_at).getTime();
    seconds = (p - start) / 1000 - pausedSeconds;
  } else {
    seconds = (now.getTime() - start) / 1000 - pausedSeconds;
  }
  return Math.max(0, Math.floor(seconds));
}

export function editedEntryDuration(
  original: TimeEntry, update: Pick<TimeEntry, "start_time" | "end_time">,
): number {
  if (original.start_time === update.start_time && original.end_time === update.end_time) {
    return entryElapsedSeconds(original);
  }
  return entryElapsedSeconds({ ...original, ...update, paused_at: null, duration_seconds: null });
}

export function filterEntriesByRange(entries: TimeEntry[], from: Date, to: Date): TimeEntry[] {
  const f = from.getTime(), t = to.getTime();
  return entries.filter((e) => { const s = new Date(e.start_time).getTime(); return s >= f && s < t; });
}

export function sumEntriesSeconds(entries: TimeEntry[], now: Date = new Date()): number {
  return entries.reduce((acc, e) => acc + entryElapsedSeconds(e, now), 0);
}

export function groupEntriesSeconds(entries: TimeEntry[], keyFn: (e: TimeEntry) => string, now: Date = new Date()): Array<{ key: string; seconds: number; count: number }> {
  const map = new Map<string, { key: string; seconds: number; count: number }>();
  for (const e of entries) {
    const key = keyFn(e);
    const cur = map.get(key) ?? { key, seconds: 0, count: 0 };
    cur.seconds += entryElapsedSeconds(e, now);
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.seconds - a.seconds);
}

export function dailySeconds(entries: TimeEntry[], now: Date = new Date()): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of entries) {
    const key = localDateKey(new Date(e.start_time));
    map.set(key, (map.get(key) ?? 0) + entryElapsedSeconds(e, now));
  }
  return map;
}

export function deriveAttendanceStatus(args: { date: Date; seconds: number; hasLog: boolean; now?: Date }): 'full' | 'short' | 'absent' | 'weekend' | 'future' | 'none' {
  const { date, seconds, hasLog } = args;
  const now = args.now ?? new Date();
  const dow = date.getDay();
  if (dow === 0 || dow === 6) return 'weekend';
  const todayKey = localDateKey(now);
  const dateKey = localDateKey(date);
  if (dateKey > todayKey) return 'future';
  const isToday = dateKey === todayKey;
  if (!hasLog && seconds === 0) return isToday ? 'none' : 'absent';
  if (seconds >= FULL_DAY_SECONDS) return 'full';
  return 'short';
}

export function formatHMS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatHM(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h 0m`;
  return `${m}m`;
}

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function entriesToCsv(entries: TimeEntry[], names: { userName: (userId: string) => string }): string {
  const header = ['Date', 'User', 'Project', 'Task', 'Description', 'Start', 'End', 'Duration', 'Type'];
  const lines = [header.join(',')];
  for (const e of entries) {
    const row = [
      localDateKey(new Date(e.start_time)),
      names.userName(e.user_id),
      e.project_name ?? '',
      e.task_title ?? '',
      e.description ?? '',
      e.start_time ?? '',
      e.end_time ?? '',
      formatHMS(entryElapsedSeconds(e)),
      e.entry_type ?? 'timer',
    ];
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\n');
}

export function teamSummaryToCsv(rows: Array<{ name: string; daysPresent: number; entries: number; seconds: number }>): string {
  const header = ['Member', 'Days Present', 'Entries', 'Total Hours'];
  const lines = [header.join(',')];
  for (const r of rows) {
    const row = [r.name, String(r.daysPresent), String(r.entries), (r.seconds / 3600).toFixed(2)];
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\n');
}

export function downloadCsv(filename: string, csv: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') return;
  try {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch { /* non-DOM env */ }
}

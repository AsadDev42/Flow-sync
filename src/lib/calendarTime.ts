/** Resolve a date + clock time in the current browser timezone. */
export function calendarEventStart(date?: Date, time?: string): Date | null {
  if (!date || !Number.isFinite(date.getTime()) || !time) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const start = new Date(date);
  start.setHours(hour, minute, 0, 0);
  // If the clock jumps over the entered time, do not silently change it.
  return start.getDate() === date.getDate() && start.getHours() === hour && start.getMinutes() === minute ? start : null;
}

// Browsers coerce timeouts larger than this signed 32-bit range.
const MAX_TIMEOUT_MS = 2_147_483_647;
export function calendarReminderDelay(date: Date, offsetMs: number, now = Date.now()): number | null {
  const delay = date.getTime() - offsetMs - now;
  return delay > 0 && delay <= MAX_TIMEOUT_MS ? delay : null;
}

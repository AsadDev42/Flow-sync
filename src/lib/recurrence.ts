/**
 * Pure recurrence helpers (Phase 4c) — no backend imports.
 *
 * Dates are handled as plain calendar math on YYYY-MM-DD strings (UTC) so
 * month-end clamping is exact and timezone-free.
 */

function parseDateParts(dueDate: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate ?? '');
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function formatDate(y: number, m: number, d: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Advance a {y,m,d} triple by one step of the given repeat type, clamping the day to the target month. */
function advanceParts(
  parts: { y: number; m: number; d: number },
  repeatType: string,
): { y: number; m: number; d: number } {
  const { y, m, d } = parts;
  switch (repeatType) {
    case 'Daily': {
      const next = new Date(Date.UTC(y, m - 1, d + 1));
      return { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() };
    }
    case 'Weekly': {
      const next = new Date(Date.UTC(y, m - 1, d + 7));
      return { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() };
    }
    case 'Monthly': {
      const nm = m === 12 ? 1 : m + 1;
      const ny = m === 12 ? y + 1 : y;
      return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) };
    }
    case 'Yearly': {
      const ny = y + 1;
      return { y: ny, m, d: Math.min(d, daysInMonth(ny, m)) };
    }
    default:
      return parts;
  }
}

/**
 * Advance a YYYY-MM-DD date by one repeat step.
 * Daily +1d, Weekly +7d, Monthly +1 month (month-end clamped, e.g.
 * Jan 31 → Feb 28/29), Yearly +1 year (Feb 29 → Feb 28).
 * 'None' / unknown repeat types (or unparseable dates) return the input.
 */
export function nextDueDate(dueDate: string, repeatType: string): string {
  const parts = parseDateParts(dueDate);
  if (!parts) return dueDate;
  if (!['Daily', 'Weekly', 'Monthly', 'Yearly'].includes(repeatType)) return dueDate;
  const next = advanceParts(parts, repeatType);
  return formatDate(next.y, next.m, next.d);
}

const FREQ_TO_REPEAT: Record<string, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

const MAX_OCCURRENCES = 400;

/**
 * All occurrence start times of a calendar event within [rangeStart, rangeEnd].
 *
 * Non-recurring events return [start] when it falls inside the range, []
 * otherwise. Recurring events (recurrence.freq: daily|weekly|monthly|yearly)
 * expand from the original start, preserving time-of-day; monthly keeps the
 * same day-of-month with month-end clamping. Iteration is capped at
 * MAX_OCCURRENCES occurrences for safety.
 */
export function occurrenceStarts(
  event: { start_time: string; is_recurring?: boolean; recurrence?: { freq?: string } | null },
  rangeStart: Date,
  rangeEnd: Date,
): Date[] {
  const start = new Date(event.start_time);
  if (Number.isNaN(start.getTime())) return [];

  const freq = event.is_recurring ? (event.recurrence?.freq ?? '').toLowerCase() : '';
  const repeatType = FREQ_TO_REPEAT[freq];
  if (!repeatType) {
    return start >= rangeStart && start <= rangeEnd ? [start] : [];
  }

  // Step a NOMINAL (unclamped) date so monthly/yearly occurrences stay
  // anchored to the original day-of-month: Jan 31 monthly → Feb 28 (clamped
  // only when materialised) → Mar 31, not Mar 28.
  let nominal = { y: start.getFullYear(), m: start.getMonth() + 1, d: start.getDate() };
  const results: Date[] = [];
  let guard = 0;
  // Occurrences before the range are stepped over without being collected;
  // collection is capped at MAX_OCCURRENCES and the stepping itself has a
  // much larger hard guard so an old daily event cannot loop forever.
  while (results.length < MAX_OCCURRENCES && guard < 100000) {
    const day = Math.min(nominal.d, daysInMonth(nominal.y, nominal.m));
    const occurrence = new Date(start);
    occurrence.setFullYear(nominal.y, nominal.m - 1, day);
    if (occurrence > rangeEnd) break;
    if (occurrence >= rangeStart) results.push(occurrence);
    if (repeatType === 'Monthly') {
      nominal = { y: nominal.m === 12 ? nominal.y + 1 : nominal.y, m: nominal.m === 12 ? 1 : nominal.m + 1, d: nominal.d };
    } else if (repeatType === 'Yearly') {
      nominal = { y: nominal.y + 1, m: nominal.m, d: nominal.d };
    } else {
      const next = new Date(Date.UTC(nominal.y, nominal.m - 1, nominal.d + (repeatType === 'Weekly' ? 7 : 1)));
      nominal = { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() };
    }
    guard += 1;
  }
  return results;
}

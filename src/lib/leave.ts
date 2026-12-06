import type { LeaveBalance, LeaveBalanceSummary, LeaveRequest, LeaveType } from './database.types';

// ── Leave pure logic (Phase 4f) ─────────────────────────────────────────────
// All date handling works on local 'YYYY-MM-DD' keys, parsed manually into
// (year, month, day) so no UTC-shift bugs creep in (same convention as
// localDateKey in src/lib/time.ts). Balances are always COMPUTED from types +
// requests + admin adjustments — never stored.

/** Default leave types seeded per workspace by db.leaveTypes.ensureDefaults. */
export const DEFAULT_LEAVE_TYPES: Array<Omit<LeaveType, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>> = [
  { name: 'Annual', entitlement_days: 20, paid: true, requires_attachment: false, carry_over_days: 0, color: 'primary', is_active: true },
  { name: 'Sick', entitlement_days: 10, paid: true, requires_attachment: true, carry_over_days: 0, color: 'error', is_active: true },
  { name: 'Casual', entitlement_days: 10, paid: true, requires_attachment: false, carry_over_days: 0, color: 'tertiary', is_active: true },
  { name: 'Unpaid', entitlement_days: null, paid: false, requires_attachment: false, carry_over_days: 0, color: 'secondary', is_active: true },
  { name: 'Work From Home', entitlement_days: null, paid: true, requires_attachment: false, carry_over_days: 0, color: 'success', is_active: true },
];

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateKey(key: string): { y: number; m: number; d: number } | null {
  if (typeof key !== 'string' || !DATE_KEY_RE.test(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return { y, m, d };
}

function toDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Returns an error string, or null when the range is well-formed and ordered. */
export function validateLeaveDates(start: string, end: string): string | null {
  if (!parseDateKey(start)) return `Invalid start date: ${start}`;
  if (!parseDateKey(end)) return `Invalid end date: ${end}`;
  if (end < start) return 'End date must not be before start date';
  return null;
}

/** Monday–Friday are working days. Malformed keys are not working days. */
export function isWorkingDay(dateKey: string): boolean {
  const p = parseDateKey(dateKey);
  if (!p) return false;
  const dow = new Date(p.y, p.m - 1, p.d).getDay(); // 0 Sun .. 6 Sat
  return dow >= 1 && dow <= 5;
}

/** Inclusive list of 'YYYY-MM-DD' keys from startKey to endKey ([] if invalid/reversed). */
export function eachDateKey(startKey: string, endKey: string): string[] {
  const s = parseDateKey(startKey);
  const e = parseDateKey(endKey);
  if (!s || !e || endKey < startKey) return [];
  const out: string[] = [];
  const cursor = new Date(s.y, s.m - 1, s.d);
  const last = new Date(e.y, e.m - 1, e.d);
  while (cursor.getTime() <= last.getTime()) {
    out.push(toDateKey(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate()));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

/**
 * Working days in [start, end]. A half-day flag on a working day subtracts
 * 0.5; when start === end and either half flag is set the result is 0.5
 * (when that day is a working day). Weekend-only ranges are 0; never negative.
 */
export function computeLeaveDays(
  start: string,
  end: string,
  opts?: { halfDayStart?: boolean; halfDayEnd?: boolean },
): number {
  const keys = eachDateKey(start, end);
  let days = 0;
  keys.forEach((key, i) => {
    if (!isWorkingDay(key)) return;
    days += 1;
    if (keys.length === 1) {
      if (opts?.halfDayStart || opts?.halfDayEnd) days -= 0.5;
    } else {
      if (i === 0 && opts?.halfDayStart) days -= 0.5;
      if (i === keys.length - 1 && opts?.halfDayEnd) days -= 0.5;
    }
  });
  return Math.max(0, days);
}

/** ISO date keys compare lexicographically, so range overlap is a string check. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** First pending/approved request overlapping [start, end], if any. */
export function findBlockingOverlap(
  requests: Array<Pick<LeaveRequest, 'id' | 'status' | 'start_date' | 'end_date'>>,
  start: string,
  end: string,
  excludeId?: string,
): (typeof requests)[number] | undefined {
  return requests.find(
    (r) => r.id !== excludeId
      && (r.status === 'pending' || r.status === 'approved')
      && rangesOverlap(start, end, r.start_date, r.end_date),
  );
}

function yearOf(dateKey: string): number {
  return Number(String(dateKey).slice(0, 4));
}

function sumDays(
  requests: LeaveRequest[],
  userId: string,
  leaveTypeId: string,
  year: number,
  status: LeaveRequest['status'],
): number {
  return requests
    .filter((r) => r.user_id === userId && r.leave_type_id === leaveTypeId && r.status === status && yearOf(r.start_date) === year)
    .reduce((acc, r) => acc + (r.days_count ?? 0), 0);
}

function sumAdjustments(adjustments: LeaveBalance[], userId: string, leaveTypeId: string, year: number): number {
  return adjustments
    .filter((a) => a.user_id === userId && a.leave_type_id === leaveTypeId && a.year === year)
    .reduce((acc, a) => acc + (a.adjustment_days ?? 0), 0);
}

/**
 * Per-type balance summaries for one user and year.
 * used    = APPROVED days whose start_date falls in `year`
 * pending = PENDING days likewise (reported separately; does NOT reduce remaining)
 * carry_over = min(previous year's positive remaining-before-carryover,
 *                  type.carry_over_days) when carry_over_days > 0, else 0
 * remaining = entitlement + carry_over + adjustment − used (null when uncapped)
 */
export function computeBalances(
  types: LeaveType[],
  requests: LeaveRequest[],
  adjustments: LeaveBalance[],
  userId: string,
  year: number,
): LeaveBalanceSummary[] {
  return types
    .filter((t) => t.is_active !== false)
    .map((t) => {
      const entitlement = t.entitlement_days ?? null;
      const used = sumDays(requests, userId, t.id, year, 'approved');
      const pending = sumDays(requests, userId, t.id, year, 'pending');
      const adjustment = sumAdjustments(adjustments, userId, t.id, year);

      let carry_over = 0;
      const cap = t.carry_over_days ?? 0;
      if (cap > 0 && entitlement != null) {
        const prevUsed = sumDays(requests, userId, t.id, year - 1, 'approved');
        const prevAdjustment = sumAdjustments(adjustments, userId, t.id, year - 1);
        const prevRemaining = entitlement + prevAdjustment - prevUsed;
        if (prevRemaining > 0) carry_over = Math.min(prevRemaining, cap);
      }

      const remaining = entitlement == null ? null : entitlement + carry_over + adjustment - used;
      return {
        leave_type_id: t.id,
        type_name: t.name,
        paid: !!t.paid,
        entitlement,
        carry_over,
        adjustment,
        used,
        pending,
        remaining,
        year,
      };
    });
}

/** True when an APPROVED request covers the given date key (calendar OOO overlay). */
export function leaveCoversDate(request: Pick<LeaveRequest, 'status' | 'start_date' | 'end_date'>, dateKey: string): boolean {
  return request.status === 'approved' && request.start_date <= dateKey && dateKey <= request.end_date;
}

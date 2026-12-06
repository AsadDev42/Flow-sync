// Payroll pure logic (Phase 4g).
//
// `computePayrollItem` mirrors functions/src/payroll.ts EXACTLY — keep the
// two in sync. It is a faithful copy of the Cloud Function's pure function so
// the client can assemble draft runs with identical math; the server
// function remains the authority when it recomputes.
import type { LeaveRequest, PayrollItem, PayrollRun } from './database.types';
import { computeLeaveDays, eachDateKey, isWorkingDay } from './leave';

export interface SalaryComponentInput {
  name?: string;
  /** "fixed" = currency amount; "percent_of_basic" = % of basic salary. */
  type: "fixed" | "percent_of_basic";
  amount: number;
}

export interface PayrollItemInput {
  basicSalary: number;
  earnings?: SalaryComponentInput[];
  deductions?: SalaryComponentInput[];
  /** Days in the pay period used for per-day rates. Default 30. */
  workingDays?: number;
  unpaidLeaveDays?: number;
  overtimeHours?: number;
  /** Overtime pay multiplier on the hourly rate. Default 1.5. */
  overtimeMultiplier?: number;
  /** Defaults to monthly salary / (workingDays * 8). */
  hourlyRate?: number;
}

export interface PayrollItemResult {
  basicSalary: number;
  earningsTotal: number;
  overtimePay: number;
  unpaidLeaveDeduction: number;
  deductionsTotal: number;
  gross: number;
  totalDeductions: number;
  net: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function componentValue(component: SalaryComponentInput, basicSalary: number): number {
  const amount = Number(component.amount) || 0;
  return component.type === "percent_of_basic" ? (basicSalary * amount) / 100 : amount;
}

function sumComponents(components: SalaryComponentInput[] | undefined, basicSalary: number): number {
  return (components ?? []).reduce((sum, c) => sum + componentValue(c, basicSalary), 0);
}

export function computePayrollItem(input: PayrollItemInput): PayrollItemResult {
  const basicSalary = Number(input.basicSalary) || 0;
  const workingDays = input.workingDays && input.workingDays > 0 ? input.workingDays : 30;
  const unpaidLeaveDays = Math.max(0, Number(input.unpaidLeaveDays) || 0);
  const overtimeHours = Math.max(0, Number(input.overtimeHours) || 0);
  const overtimeMultiplier = input.overtimeMultiplier ?? 1.5;

  const earningsTotal = sumComponents(input.earnings, basicSalary);
  const deductionsTotal = sumComponents(input.deductions, basicSalary);

  // Monthly salary for per-day / per-hour rates = basic + fixed earnings.
  const monthlySalary = basicSalary + earningsTotal;
  const hourlyRate =
    input.hourlyRate && input.hourlyRate > 0
      ? input.hourlyRate
      : monthlySalary / (workingDays * 8);

  const overtimePay = hourlyRate * overtimeMultiplier * overtimeHours;
  const unpaidLeaveDeduction = (monthlySalary / workingDays) * unpaidLeaveDays;

  const gross = basicSalary + earningsTotal + overtimePay;
  const totalDeductions = deductionsTotal + unpaidLeaveDeduction;
  const net = gross - totalDeductions;

  return {
    basicSalary: round2(basicSalary),
    earningsTotal: round2(earningsTotal),
    overtimePay: round2(overtimePay),
    unpaidLeaveDeduction: round2(unpaidLeaveDeduction),
    deductionsTotal: round2(deductionsTotal),
    gross: round2(gross),
    totalDeductions: round2(totalDeductions),
    net: round2(net),
  };
}

// ── Period helpers ──────────────────────────────────────────────────────────

/** Monday–Friday days in the inclusive [startKey, endKey] period. */
export function workingDaysInPeriod(startKey: string, endKey: string): number {
  return eachDateKey(startKey, endKey).filter((key) => isWorkingDay(key)).length;
}

/** A leave request enriched with its leave type's `paid` flag. */
export type UnpaidLeaveRequestInput = Pick<
  LeaveRequest,
  'status' | 'start_date' | 'end_date' | 'half_day_start' | 'half_day_end'
> & { paid?: boolean };

/**
 * Approved UNPAID leave days falling inside [periodStart, periodEnd].
 * Each request is intersected with the period; half-day flags apply only
 * when the intersection edge is the request's own edge.
 */
export function unpaidLeaveDaysInPeriod(
  requests: UnpaidLeaveRequestInput[],
  periodStart: string,
  periodEnd: string,
): number {
  let total = 0;
  for (const r of requests ?? []) {
    if (r.status !== 'approved') continue;
    if (r.paid !== false) continue;
    const start = r.start_date > periodStart ? r.start_date : periodStart;
    const end = r.end_date < periodEnd ? r.end_date : periodEnd;
    if (end < start) continue;
    total += computeLeaveDays(start, end, {
      halfDayStart: start === r.start_date ? !!r.half_day_start : false,
      halfDayEnd: end === r.end_date ? !!r.half_day_end : false,
    });
  }
  return total;
}

/** Sum of precomputed per-entry hours whose dateKey falls in the period. */
export function trackedHoursInPeriod(
  entries: Array<{ dateKey: string; hours: number }>,
  periodStart: string,
  periodEnd: string,
): number {
  return (entries ?? []).reduce(
    (sum, e) => (e.dateKey >= periodStart && e.dateKey <= periodEnd ? sum + (Number(e.hours) || 0) : sum),
    0,
  );
}

/** Hours beyond the standard workingDays × 8 for the period. */
export function overtimeHoursForPeriod(totalHours: number, workingDays: number): number {
  return Math.max(0, (Number(totalHours) || 0) - (Number(workingDays) || 0) * 8);
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** The calendar-month period for (year, month 1–12) as date keys + label. */
export function monthPeriod(year: number, month1to12: number): { start: string; end: string; label: string } {
  const m = Math.min(12, Math.max(1, Math.floor(month1to12)));
  const mm = String(m).padStart(2, '0');
  const lastDay = new Date(year, m, 0).getDate();
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    label: `${MONTH_NAMES[m - 1]} ${year}`,
  };
}

export function formatMoney(amount: number, currency: string): string {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/** Run totals from its items. */
export function summariseItems(
  items: Array<Pick<PayrollItem, 'gross' | 'total_deductions' | 'net'>>,
): { total_gross: number; total_deductions: number; total_net: number; headcount: number } {
  const list = items ?? [];
  return {
    total_gross: round2(list.reduce((s, i) => s + (Number(i.gross) || 0), 0)),
    total_deductions: round2(list.reduce((s, i) => s + (Number(i.total_deductions) || 0), 0)),
    total_net: round2(list.reduce((s, i) => s + (Number(i.net) || 0), 0)),
    headcount: list.length,
  };
}

// ── CSV export ──────────────────────────────────────────────────────────────

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function buildRunCsv(
  run: Pick<PayrollRun, 'total_gross' | 'total_deductions' | 'total_net'>,
  items: PayrollItem[],
): string {
  const header = [
    'Employee', 'Basic', 'Earnings', 'Overtime Hours', 'Overtime Pay',
    'Unpaid Leave Days', 'Unpaid Leave Deduction', 'Gross', 'Deductions', 'Net', 'Status',
  ];
  const lines = [header.join(',')];
  let basic = 0, earnings = 0, otHours = 0, otPay = 0, unpaidDays = 0, unpaidDeduction = 0;
  for (const item of items ?? []) {
    basic += Number(item.basic_salary) || 0;
    earnings += Number(item.earnings_total) || 0;
    otHours += Number(item.overtime_hours) || 0;
    otPay += Number(item.overtime_pay) || 0;
    unpaidDays += Number(item.unpaid_leave_days) || 0;
    unpaidDeduction += Number(item.unpaid_leave_deduction) || 0;
    lines.push([
      item.user_name ?? item.user_id,
      item.basic_salary, item.earnings_total, item.overtime_hours, item.overtime_pay,
      item.unpaid_leave_days, item.unpaid_leave_deduction, item.gross,
      item.total_deductions, item.net, item.status,
    ].map(csvEscape).join(','));
  }
  lines.push([
    'Total', round2(basic), round2(earnings), round2(otHours), round2(otPay),
    round2(unpaidDays), round2(unpaidDeduction),
    run.total_gross, run.total_deductions, run.total_net, '',
  ].map(csvEscape).join(','));
  return lines.join('\n');
}

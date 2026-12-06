// Payroll computation.
//
// `computePayrollItem` is a PURE function (no Firebase imports at runtime in
// its code path) so it can be unit-tested in isolation. `payrollCompute` is
// the thin onCall wrapper the client uses.
import { HttpsError, onCall } from "firebase-functions/v2/https";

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

function componentValue(component: SalaryComponentInput, basicSalary: number): number {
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

export const payrollCompute = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign-in required.");
  }
  const data = (request.data ?? {}) as PayrollItemInput;
  if (typeof data.basicSalary !== "number" || Number.isNaN(data.basicSalary) || data.basicSalary < 0) {
    throw new HttpsError("invalid-argument", "basicSalary must be a non-negative number.");
  }
  return computePayrollItem(data);
});

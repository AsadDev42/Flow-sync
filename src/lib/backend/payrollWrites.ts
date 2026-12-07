// Monthly payroll publishes one run and its employee rows together.
export type PayrollRow = Record<string, any>;
export const MAX_ATOMIC_PAYROLL_ITEMS = 450;

export function checkPayrollRows(items: PayrollRow[]) {
  if (!items.length) throw new Error("No eligible pay profiles for this month. Set up at least one active pay profile first.");
  if (items.length > MAX_ATOMIC_PAYROLL_ITEMS) throw new Error("This run exceeds the 450-employee limit for a single payroll run.");
  if (new Set(items.map(item => item.user_id)).size !== items.length) throw new Error("An employee has more than one pay profile in this run.");
  if (new Set(items.map(item => item.currency)).size !== 1) throw new Error("This run contains different currencies. Use one currency per workspace payroll run.");
}

export type FinalisePayroll = (run: PayrollRow, items: PayrollRow[]) => {
  patch: PayrollRow; slips: PayrollRow[];
};

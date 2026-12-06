import { describe, expect, it, vi } from 'vitest';
vi.mock('./backend', () => ({ db: {}, backendMode: 'local' }));
import { calculatePay, validatePayrollRun, validatePayrollTransition, canManagePayroll, type PayItem } from './payrollTemplates';

const item: PayItem = { user_id: 'person', name: 'Employee', currency: 'USD', basic_salary: 2400, allowance: 600, deduction: 100, working_days: 30, overtime_hours: 8, overtime_multiplier: 1.5, unpaid_days: 2 };
describe('payroll calculations and lifecycle', () => {
  it('calculates overtime and unpaid leave from monthly salary including allowances', () => {
    expect(calculatePay(item)).toEqual({ overtime: 150, unpaid: 200, gross: 3150, deductions: 300, net: 2850 });
  });
  it('rounds currency results and rejects non-finite and invalid days', () => {
    expect(calculatePay({ ...item, basic_salary: 100, allowance: 0, overtime_hours: 1, unpaid_days: 0 }).overtime).toBe(0.63);
    expect(() => calculatePay({ ...item, working_days: 0 })).toThrow();
    expect(() => calculatePay({ ...item, unpaid_days: 31 })).toThrow();
    expect(() => calculatePay({ ...item, basic_salary: Infinity })).toThrow();
    expect(() => calculatePay({ ...item, overtime_hours: -1 })).toThrow();
  });
  it('rejects empty runs, duplicate employees, mixed currencies and negative net pay', () => {
    const run = { period: '2026-12', currency: 'USD', items: [item] };
    expect(() => validatePayrollRun(run)).not.toThrow();
    expect(() => validatePayrollRun({ ...run, items: [] })).toThrow();
    expect(() => validatePayrollRun({ ...run, items: [item, item] })).toThrow(/Duplicate/);
    expect(() => validatePayrollRun({ ...run, currency: 'PKR' })).toThrow(/currency/);
    expect(() => validatePayrollRun({ ...run, items: [{ ...item, deduction: 10000 }] })).toThrow(/deductions/);
    expect(() => validatePayrollRun({ ...run, period: '2026-13' })).toThrow();
  });
  it('permits only draft → finalised → paid and restricts management roles', () => {
    expect(() => validatePayrollTransition('draft', 'finalised')).not.toThrow();
    expect(() => validatePayrollTransition('finalised', 'paid')).not.toThrow();
    expect(() => validatePayrollTransition('draft', 'paid')).toThrow();
    expect(() => validatePayrollTransition('paid', 'draft')).toThrow();
    expect(canManagePayroll('Super Admin')).toBe(true);
    expect(canManagePayroll('Member')).toBe(false);
    expect(canManagePayroll('Client')).toBe(false);
  });
});

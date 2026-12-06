import { z } from 'zod';
import { db, backendMode } from './backend';

export const canManagePayroll = (role: string) => ['Super Admin', 'Owner', 'Admin'].includes(role);
const amount = z.coerce.number().finite().min(0).max(1_000_000_000);
export const salaryComponentSchema = z.object({ id: z.string(), name: z.string().trim().min(1), kind: z.enum(['earning', 'deduction']), type: z.enum(['fixed', 'percent_of_basic']), amount });
export type SalaryComponent = { id: string; name: string; kind: 'earning' | 'deduction'; type: 'fixed' | 'percent_of_basic'; amount: number };
export const payProfileSchema = z.object({
  user_id: z.string().min(1), name: z.string().min(1), currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED']),
  basic_salary: amount, allowance: amount, deduction: amount,
  working_days: z.coerce.number().int().min(1).max(31),
  components: z.array(salaryComponentSchema).optional(),
  template_id: z.string().optional(),
  template_name: z.string().optional(),
  payslip_style: z.enum(['standard', 'minimal', 'ledger']).optional(),
  pay_day: z.coerce.number().int().min(1).max(31).optional(),
});
export interface PayProfileInput { user_id: string; name: string; currency: 'PKR' | 'USD' | 'EUR' | 'GBP' | 'AED'; basic_salary: number; allowance: number; deduction: number; working_days: number; components?: SalaryComponent[]; template_id?: string; template_name?: string; payslip_style?: 'standard' | 'minimal' | 'ledger'; pay_day?: number }
export interface PayrollTemplate extends Omit<PayProfileInput, 'user_id' | 'name'> { id: string; name: string; description: string; pay_day: number; workspace_id?: string }
export function componentTotal(item: PayProfileInput, kind: SalaryComponent['kind']) {
  return (item.components || []).filter(c => c.kind === kind).reduce((sum, c) => sum + (c.type === 'percent_of_basic' ? item.basic_salary * c.amount / 100 : c.amount), 0);
}
export type PayProfile = PayProfileInput & { id: string; workspace_id: string };
export type PayItem = PayProfileInput & { overtime_hours: number; unpaid_days: number; overtime_multiplier: number };
export type PayrollRun = { id: string; workspace_id: string; period: string; currency: string; status: 'draft' | 'finalised' | 'paid'; items: PayItem[]; pay_date?: string; source_run_id?: string; created_at?: string; finalised_at?: string; paid_at?: string; payment_reference?: string };
export function nextPayrollPeriod(period: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Invalid pay period.');
  const [year, month] = period.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}
export function payrollPayDate(period: string, payDay = 1) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !Number.isInteger(payDay) || payDay < 1 || payDay > 31) throw new Error('Invalid pay period or pay day.');
  const [year, month] = period.split('-').map(Number);
  return `${period}-${String(Math.min(payDay, new Date(year, month, 0).getDate())).padStart(2, '0')}`;
}
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function calculatePay(item: PayItem) {
  payProfileSchema.parse(item);
  const overtimeHours = amount.max(744).parse(item.overtime_hours);
  const unpaidDays = amount.max(item.working_days).parse(item.unpaid_days);
  const multiplier = amount.max(10).parse(item.overtime_multiplier);
  const monthly = item.basic_salary + item.allowance + componentTotal(item, 'earning');
  const overtime = round(monthly / (item.working_days * 8) * overtimeHours * multiplier);
  const unpaid = round(monthly / item.working_days * unpaidDays);
  const gross = round(monthly + overtime);
  const deductions = round(item.deduction + componentTotal(item, 'deduction') + unpaid);
  return { overtime, unpaid, gross, deductions, net: round(gross - deductions) };
}

export function validatePayrollRun(run: Pick<PayrollRun, 'items' | 'currency' | 'period'>) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(run.period)) throw new Error('Select a valid pay month.');
  if (!run.items.length) throw new Error('Add at least one salary profile in this currency.');
  const ids = new Set<string>();
  for (const item of run.items) {
    if (ids.has(item.user_id)) throw new Error('Duplicate employee in this run.');
    ids.add(item.user_id);
    if (item.currency !== run.currency) throw new Error('A payroll run must use one currency.');
    if (calculatePay(item).net < 0) throw new Error(`${item.name}: deductions exceed gross pay.`);
  }
}

export function validatePayrollTransition(from: PayrollRun['status'], to: PayrollRun['status']) {
  if (!((from === 'draft' && to === 'finalised') || (from === 'finalised' && to === 'paid'))) throw new Error('This payroll status transition is not allowed.');
}

async function scope(workspaceId: string) {
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) throw new Error('Sign in to access payroll.');
  const { data: ws, error } = await db.from('workspaces').select('*').eq('id', workspaceId).single();
  if (error || !ws) throw new Error('Workspace not found.');
  if (backendMode === 'local') {
    const { data: profile } = await db.from('profiles').select('*').eq('id', user.id).single();
    if (!canManagePayroll(profile?.role || '')) throw new Error('Payroll requires an administrator.');
  } else {
    const { data: members, error: memberError } = await db.from('organization_members').select('*').eq('organization_id', ws.organization_id).eq('user_id', user.id);
    if (memberError || !members?.some((m: any) => ['Owner', 'Admin'].includes(m.role))) throw new Error('Payroll requires organization Owner or Admin access.');
  }
  return { workspace_id: workspaceId, ...(ws.organization_id ? { organization_id: ws.organization_id } : {}), actor: user.id };
}

async function rows(table: string, workspaceId: string) {
  const { data, error } = await db.from(table).select('*').eq('workspace_id', workspaceId);
  if (error) throw new Error(error.message);
  return data || [];
}

async function runById(workspaceId: string, id: string): Promise<PayrollRun> {
  const { data, error } = await db.from('payroll_runs').select('*').eq('id', id).eq('workspace_id', workspaceId).single();
  if (error || !data) throw new Error('Payroll run not found.');
  return data;
}

export const payrollRepo = {
  async listTemplates(workspaceId: string): Promise<PayrollTemplate[]> { await scope(workspaceId); return rows('payroll_templates', workspaceId); },
  async saveTemplate(workspaceId: string, input: PayrollTemplate) {
    const scoped = await scope(workspaceId);
    const profile = payProfileSchema.parse({ ...input, user_id: 'template', name: input.name });
    if (!input.name.trim() || !Number.isInteger(input.pay_day) || input.pay_day < 1 || input.pay_day > 31) throw new Error('Template name and a pay day from 1–31 are required.');
    if (calculatePay({ ...(profile as PayProfileInput), overtime_hours: 0, unpaid_days: 0, overtime_multiplier: 1.5 }).net < 0) throw new Error('Template deductions exceed gross pay.');
    const existing = input.id ? (await rows('payroll_templates', workspaceId)).find(t => t.id === input.id) : null;
    if (input.id && !existing) throw new Error('Template not found in this workspace.');
    const { user_id: _uid, template_id: _tid, ...settings } = profile;
    const row = { ...settings, name: input.name.trim(), description: input.description.trim(), pay_day: input.pay_day, ...scoped, updated_at: new Date().toISOString() };
    const result = existing ? await db.from('payroll_templates').update(row).eq('id', existing.id).eq('workspace_id', workspaceId).select().single() : await db.from('payroll_templates').insert(row).select().single();
    if (result.error) throw new Error(result.error.message);
    return result.data as PayrollTemplate;
  },
};

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeFlowsyncStore } from '../../../mcp/store';
const state = vi.hoisted(() => ({ client: null as any }));
vi.mock('../backend', () => ({ backendMode: 'local', db: { auth: { getUser: () => state.client.auth.getUser() }, from: (table: string) => state.client.from(table) } }));
import { calculatePay, payrollPayDate, payrollRepo, type PayrollTemplate } from '../payrollTemplates';
import { buildPayslipHtml } from '@/components/payroll/payslip';

const WS = 'ws_flowsync_main';
const template: PayrollTemplate = { id: '', name: 'Design team', description: 'Recurring monthly pay', currency: 'PKR', basic_salary: 1000, allowance: 0, deduction: 0, working_days: 30, pay_day: 31, payslip_style: 'ledger', components: [
  { id: 'housing', name: 'Housing', kind: 'earning', type: 'percent_of_basic', amount: 20 },
  { id: 'benefits', name: 'Benefits', kind: 'deduction', type: 'fixed', amount: 50 },
] };

describe('reusable payroll templates', () => {
  let folder: string;
  beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsync-template-')); state.client = new NodeFlowsyncStore(folder); });
  afterEach(() => { if (!path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected test folder'); fs.rmSync(folder, { recursive: true, force: true }); });

  it('rejects invalid structures, foreign template updates, and non-admin template access', async () => {
    await expect(payrollRepo.saveTemplate(WS, { ...template, components: [{ id: 'x', name: 'Excess', kind: 'deduction', type: 'fixed', amount: 5000 }] })).rejects.toThrow(/deductions exceed/);
    const saved = await payrollRepo.saveTemplate(WS, template);
    await state.client.from('workspaces').insert({ id: 'ws_other', name: 'Other' });
    await expect(payrollRepo.saveTemplate('ws_other', saved)).rejects.toThrow(/not found in this workspace/);
    await state.client.from('profiles').update({ role: 'Member' }).eq('id', 'usr_asad_01');
    await expect(payrollRepo.listTemplates(WS)).rejects.toThrow(/administrator/);
    await expect(payrollRepo.saveTemplate(WS, template)).rejects.toThrow(/administrator/);
  });

  it('clamps monthly pay dates and escapes employee data in printable payslips', async () => {
    expect(payrollPayDate('2027-02', 31)).toBe('2027-02-28');
    expect(payrollPayDate('2028-02', 31)).toBe('2028-02-29');
    const item = { ...template, user_id: 'employee', name: '<script>bad()</script>', overtime_hours: 0, unpaid_days: 0, overtime_multiplier: 1.5 };
    const html = buildPayslipHtml({ id: 'run', workspace_id: WS, period: '2027-02', currency: 'PKR', status: 'draft', items: [item] }, item, '<Workspace>');
    expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;');
    expect(html).toContain('Housing (20% of basic)');
    expect(html).not.toContain('<script>');
  });
});

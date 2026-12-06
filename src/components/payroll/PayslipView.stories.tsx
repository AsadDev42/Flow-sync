import type { Meta, StoryObj } from "@storybook/react";
import PayslipView from "./PayslipView";
import type { Payslip } from "@/lib/database.types";

const sample: Payslip = {
  id: "slip-1",
  workspace_id: "ws-1",
  payroll_run_id: "run-1",
  payroll_item_id: "item-1",
  user_id: "usr-1",
  user_name: "Ayesha Khan",
  workspace_name: "Pixel2Tech",
  period_start: "2026-11-01",
  period_end: "2026-11-30",
  period_label: "November 2026",
  currency: "PKR",
  basic_salary: 200000,
  earnings: [
    { name: "House rent allowance", kind: "earning", type: "percent_of_basic", amount: 45, computed_amount: 90000, source: "structure" },
    { name: "Transport allowance", kind: "earning", type: "fixed", amount: 15000, computed_amount: 15000, source: "structure" },
    { name: "Performance bonus", kind: "earning", type: "fixed", amount: 25000, computed_amount: 25000, source: "one_off" },
  ],
  deductions: [
    { name: "Income tax", kind: "deduction", type: "fixed", amount: 18500, computed_amount: 18500, source: "structure" },
    { name: "Advance recovery", kind: "deduction", type: "fixed", amount: 10000, computed_amount: 10000, source: "one_off" },
  ],
  earnings_total: 130000,
  deductions_total: 28500,
  unpaid_leave_days: 2,
  unpaid_leave_deduction: 15385,
  overtime_hours: 6,
  overtime_pay: 6923,
  gross: 336923,
  total_deductions: 43885,
  net: 293038,
  status: "paid",
  issued_at: "2026-12-01T09:00:00.000Z",
  paid_at: "2026-12-02T11:30:00.000Z",
};

const meta: Meta<typeof PayslipView> = {
  title: "Payroll/PayslipView",
  component: PayslipView,
};

export default meta;
type Story = StoryObj<typeof PayslipView>;

export const PaidWithOvertimeAndUnpaidLeave: Story = {
  args: { payslip: sample, workspaceName: "Pixel2Tech" },
};

export const IssuedNotYetPaid: Story = {
  args: {
    payslip: { ...sample, status: "issued", paid_at: null },
    workspaceName: "Pixel2Tech",
  },
};

export const NoDeductions: Story = {
  args: {
    payslip: {
      ...sample,
      id: "slip-2",
      user_name: "Bilal Ahmed",
      deductions: [],
      deductions_total: 0,
      unpaid_leave_days: 0,
      unpaid_leave_deduction: 0,
      overtime_hours: 0,
      overtime_pay: 0,
      gross: 330000,
      total_deductions: 0,
      net: 330000,
      status: "issued",
      paid_at: null,
    },
    workspaceName: "Pixel2Tech",
  },
};

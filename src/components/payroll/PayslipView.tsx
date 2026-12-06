import type { Payslip } from "@/lib/database.types";
import { formatMoney } from "@/lib/payroll";
import PayrollStatusChip from "./PayrollStatusChip";
import { formatHours, formatPayrollDate } from "./payrollUtils";

interface PayslipViewProps {
  payslip: Payslip;
  /** Falls back to the workspace name carried on the payslip itself. */
  workspaceName?: string;
}

function MoneyRow({
  label,
  amount,
  currency,
  muted = false,
  note,
}: {
  label: string;
  amount: number;
  currency: string;
  muted?: boolean;
  note?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className={`text-sm ${muted ? "text-muted-foreground" : "text-foreground"}`}>
        {label}
        {note && <span className="text-muted-foreground"> · {note}</span>}
      </span>
      <span className="text-sm tabular-nums text-foreground">{formatMoney(amount, currency)}</span>
    </div>
  );
}

/**
 * Itemised payslip: branded header, earnings, deductions and the net-pay
 * summary. Print-friendly via Tailwind `print:` variants — when printed from
 * its dialog, the surrounding chrome is hidden by the host page and this
 * sheet renders borderless at full width.
 */
export default function PayslipView({ payslip, workspaceName }: PayslipViewProps) {
  const currency = payslip.currency;
  const brand = workspaceName ?? payslip.workspace_name ?? "Workspace";

  return (
    <div className="bg-card text-card-foreground print:bg-white print:text-black">
      {/* Branded header */}
      <div className="border-b border-border pb-4 print:border-black/20">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-bold tracking-tight text-foreground print:text-black">{brand}</p>
            <p className="text-sm text-muted-foreground print:text-black/60">Payslip · {payslip.period_label}</p>
          </div>
          <PayrollStatusChip status={payslip.status} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span className="text-foreground print:text-black">
            <span className="text-muted-foreground print:text-black/60">Employee: </span>
            {payslip.user_name ?? "Employee"}
          </span>
          <span className="text-foreground print:text-black">
            <span className="text-muted-foreground print:text-black/60">Period: </span>
            {formatPayrollDate(payslip.period_start)} – {formatPayrollDate(payslip.period_end)}
          </span>
        </div>
      </div>

      {/* Earnings */}
      <div className="pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground print:text-black/60">
          Earnings
        </h3>
        <div className="divide-y divide-border/50 print:divide-black/10">
          <MoneyRow label="Basic salary" amount={payslip.basic_salary} currency={currency} />
          {(payslip.earnings ?? []).map((line, i) => (
            <MoneyRow
              key={`e-${i}`}
              label={line.name}
              amount={line.computed_amount}
              currency={currency}
              note={line.source === "one_off" ? "One-off" : undefined}
            />
          ))}
          {payslip.overtime_pay > 0 && (
            <MoneyRow
              label="Overtime"
              amount={payslip.overtime_pay}
              currency={currency}
              note={`${formatHours(payslip.overtime_hours)} hrs`}
            />
          )}
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2 mt-1 print:border-black/20">
          <span className="text-sm font-medium text-foreground print:text-black">Gross pay</span>
          <span className="text-sm font-medium tabular-nums text-foreground print:text-black">
            {formatMoney(payslip.gross, currency)}
          </span>
        </div>
      </div>

      {/* Deductions */}
      <div className="pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground print:text-black/60">
          Deductions
        </h3>
        <div className="divide-y divide-border/50 print:divide-black/10">
          {(payslip.deductions ?? []).map((line, i) => (
            <MoneyRow
              key={`d-${i}`}
              label={line.name}
              amount={line.computed_amount}
              currency={currency}
              note={line.source === "one_off" ? "One-off" : undefined}
            />
          ))}
          {payslip.unpaid_leave_deduction > 0 && (
            <MoneyRow
              label="Unpaid leave deduction"
              amount={payslip.unpaid_leave_deduction}
              currency={currency}
              note={`${formatHours(payslip.unpaid_leave_days)} day${payslip.unpaid_leave_days === 1 ? "" : "s"}`}
            />
          )}
          {(payslip.deductions ?? []).length === 0 && payslip.unpaid_leave_deduction <= 0 && (
            <p className="py-1.5 text-sm text-muted-foreground print:text-black/60">No deductions this period.</p>
          )}
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2 mt-1 print:border-black/20">
          <span className="text-sm font-medium text-foreground print:text-black">Total deductions</span>
          <span className="text-sm font-medium tabular-nums text-foreground print:text-black">
            {formatMoney(payslip.total_deductions, currency)}
          </span>
        </div>
      </div>

      {/* Net */}
      <div className="mt-5 flex items-baseline justify-between gap-4 rounded-xl bg-primary/10 px-4 py-3 print:bg-transparent print:border print:border-black/20 print:rounded-none">
        <span className="text-base font-semibold text-foreground print:text-black">Net pay</span>
        <span className="text-xl font-bold tabular-nums text-primary print:text-black">
          {formatMoney(payslip.net, currency)}
        </span>
      </div>

      {/* Footer */}
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground print:text-black/60">
        <span>Issued {formatPayrollDate(payslip.issued_at)}</span>
        {payslip.status === "paid" && payslip.paid_at && <span>Paid {formatPayrollDate(payslip.paid_at)}</span>}
      </div>
    </div>
  );
}

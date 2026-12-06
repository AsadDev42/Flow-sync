import type { BillingInvoice } from "@/lib/billing";
import { formatMoney } from "@/lib/payroll";
import BillingStatusChip from "./BillingStatusChip";
import { formatBillingDate } from "./billingUtils";

interface InvoiceViewProps {
  invoice: BillingInvoice;
  workspaceName?: string;
}

function Row({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className={`text-sm ${muted ? "text-muted-foreground" : "text-foreground"}`}>{label}</span>
      <span className="text-sm tabular-nums text-foreground">{value}</span>
    </div>
  );
}

/**
 * Printable billing invoice document, mirroring PayslipView's print approach:
 * Tailwind `print:` variants, borderless at full width when printed from its
 * dialog. In demo mode the status is always "Demo — not charged".
 */
export default function InvoiceView({ invoice, workspaceName }: InvoiceViewProps) {
  const brand = workspaceName ?? "Workspace";

  return (
    <div className="bg-card text-card-foreground print:bg-white print:text-black">
      <div className="border-b border-border pb-4 print:border-black/20">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-bold tracking-tight text-foreground print:text-black">{brand}</p>
            <p className="text-sm text-muted-foreground print:text-black/60">Invoice {invoice.number}</p>
          </div>
          <BillingStatusChip status={invoice.status} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span className="text-foreground print:text-black">
            <span className="text-muted-foreground print:text-black/60">Issued: </span>
            {formatBillingDate(invoice.issued_at)}
          </span>
          <span className="text-foreground print:text-black">
            <span className="text-muted-foreground print:text-black/60">Period: </span>
            {formatBillingDate(invoice.period_start)} – {formatBillingDate(invoice.period_end)}
          </span>
        </div>
      </div>

      <div className="pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground print:text-black/60">
          Charge
        </h3>
        <div className="divide-y divide-border/50 print:divide-black/10">
          <Row label="Description" value={invoice.description} />
          <Row label="Plan" value={invoice.plan_name} />
          <Row label="Billing cycle" value={invoice.billing_cycle === "annual" ? "Annual" : "Monthly"} />
          <Row
            label="Seats"
            value={`${invoice.seats} × ${formatMoney(invoice.unit_price, invoice.currency)}/user/mo`}
          />
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4 rounded-xl bg-primary/10 px-4 py-3 print:bg-transparent print:border print:border-black/20 print:rounded-none">
        <span className="text-base font-semibold text-foreground print:text-black">Amount</span>
        <span className="text-xl font-bold tabular-nums text-primary print:text-black">
          {formatMoney(invoice.amount, invoice.currency)}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground print:text-black/60">
        <span>Provider: {invoice.provider}</span>
        <span>Demo mode — no payment was taken for this invoice.</span>
      </div>
    </div>
  );
}

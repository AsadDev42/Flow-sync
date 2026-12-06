import { Badge } from "@/components/ui/badge";
import { Ban, CheckCircle2, CircleDollarSign, Clock } from "lucide-react";

/**
 * Status chip for billing invoices and subscriptions.
 * One config map, semantic tokens only (mirrors PayrollStatusChip).
 *
 * Invoice status 'demo_not_charged' is the only invoice status in demo mode —
 * it must never be presented as paid.
 */
export type BillingStatus = "demo_not_charged" | "active" | "cancelled" | string;

const STATUS_CONFIG: Record<string, { label: string; className: string; Icon: typeof Clock }> = {
  demo_not_charged: {
    label: "Demo — not charged",
    className: "bg-secondary border-border text-secondary-foreground",
    Icon: CircleDollarSign,
  },
  active: { label: "Active", className: "bg-primary/10 border-primary/20 text-primary", Icon: CheckCircle2 },
  cancelled: { label: "Cancelled", className: "bg-destructive/10 border-destructive/20 text-destructive", Icon: Ban },
};

export default function BillingStatusChip({ status }: { status: BillingStatus }) {
  const config = STATUS_CONFIG[status] ?? {
    label: status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " "),
    className: "bg-muted border-border text-muted-foreground",
    Icon: Clock,
  };
  const { Icon } = config;
  return (
    <Badge variant="outline" className={`gap-1 text-xs font-medium ${config.className}`}>
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

import { Badge } from "@/components/ui/badge";
import { Ban, CheckCircle2, CircleDollarSign, Clock, FileCheck2, Lock } from "lucide-react";

/**
 * Status chip for payroll runs, payroll items, payslips and advances.
 * Follows the InviteStatusChip pattern: one config map, semantic tokens only.
 */
export type PayrollStatus =
  | "draft"
  | "finalised"
  | "paid"
  | "issued"
  | "pending"
  | "recorded"
  | "recovered"
  | "cancelled"
  | "active"
  | "inactive"
  | string;

const STATUS_CONFIG: Record<string, { label: string; className: string; Icon: typeof Clock }> = {
  draft: { label: "Draft", className: "bg-secondary border-border text-secondary-foreground", Icon: Clock },
  finalised: { label: "Finalised", className: "bg-muted border-border text-muted-foreground", Icon: Lock },
  paid: { label: "Paid", className: "bg-primary text-primary-foreground border-primary", Icon: CheckCircle2 },
  issued: { label: "Issued", className: "bg-secondary border-border text-secondary-foreground", Icon: FileCheck2 },
  pending: { label: "Pending", className: "bg-secondary border-border text-secondary-foreground", Icon: Clock },
  recorded: { label: "Recorded", className: "bg-primary/10 border-primary/20 text-primary", Icon: CircleDollarSign },
  recovered: { label: "Recovered", className: "bg-muted border-border text-muted-foreground", Icon: CheckCircle2 },
  cancelled: { label: "Cancelled", className: "bg-destructive/10 border-destructive/20 text-destructive", Icon: Ban },
  active: { label: "Active", className: "bg-primary/10 border-primary/20 text-primary", Icon: CheckCircle2 },
  inactive: { label: "Inactive", className: "bg-muted border-border text-muted-foreground", Icon: Ban },
};

export default function PayrollStatusChip({ status }: { status: PayrollStatus }) {
  const config = STATUS_CONFIG[status] ?? {
    label: status.charAt(0).toUpperCase() + status.slice(1),
    className: "bg-muted border-border text-muted-foreground",
    Icon: Clock,
  };
  const { Icon } = config;
  return (
    <Badge variant="outline" className={`gap-1 text-xs font-medium ${config.className}`}>
      <Icon aria-hidden="true" className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

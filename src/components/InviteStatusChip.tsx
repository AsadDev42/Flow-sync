import { Badge } from "@/components/ui/badge";
import { Clock, CheckCircle2, XCircle, Ban } from "lucide-react";

export type InviteStatus = "Pending" | "Accepted" | "Declined" | "Revoked" | string;

const STATUS_CONFIG: Record<string, { label: string; className: string; Icon: typeof Clock }> = {
  Pending: { label: "Pending", className: "bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-600", Icon: Clock },
  Accepted: { label: "Accepted", className: "bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-600", Icon: CheckCircle2 },
  Declined: { label: "Declined", className: "bg-destructive/10 border-destructive/20 text-destructive", Icon: XCircle },
  Revoked: { label: "Revoked", className: "bg-muted border-border text-muted-foreground", Icon: Ban },
};

export default function InviteStatusChip({ status }: { status: InviteStatus }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.Pending;
  const { Icon } = config;
  return (
    <Badge variant="outline" className={`gap-1 text-xs font-medium ${config.className}`}>
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

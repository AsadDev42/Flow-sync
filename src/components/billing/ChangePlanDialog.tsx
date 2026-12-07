import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";
import {
  computeInvoiceAmount,
  planPriceForCycle,
  type BillingCycle,
  type BillingPlan,
} from "@/lib/billing";
import { formatMoney } from "@/lib/payroll";
import { bytesToGb, formatGb } from "./billingUtils";

export interface BillingUsage {
  members: number;
  projects: number;
  storage_bytes: number;
}

interface ChangePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromPlan: BillingPlan | null;
  toPlan: BillingPlan | null;
  cycle: BillingCycle;
  fromCycle?: BillingCycle;
  seats: number;
  usage?: BillingUsage | null;
  onConfirm: () => void;
  confirming?: boolean;
}

function overLimitWarnings(toPlan: BillingPlan, usage?: BillingUsage | null): string[] {
  if (!usage) return [];
  const warnings: string[] = [];
  const { members, projects, storage_gb } = toPlan.limits ?? { members: null, projects: null, storage_gb: null };
  if (members != null && usage.members > members) {
    warnings.push(`Your workspace has ${usage.members} members, over the ${toPlan.name} limit of ${members}.`);
  }
  if (projects != null && usage.projects > projects) {
    warnings.push(`Your workspace has ${usage.projects} projects, over the ${toPlan.name} limit of ${projects}.`);
  }
  if (storage_gb != null && bytesToGb(usage.storage_bytes) > storage_gb) {
    warnings.push(
      `Your workspace uses ${formatGb(bytesToGb(usage.storage_bytes))} of storage, over the ${toPlan.name} limit of ${formatGb(storage_gb)}.`,
    );
  }
  return warnings;
}

/**
 * Confirms a plan change in demo mode. The total is spelled out from the same
 * helpers the invoice is generated with, the demo warning is persistent, and
 * moving to a plan whose limits are below current usage warns first.
 */
export default function ChangePlanDialog({
  open,
  onOpenChange,
  fromPlan,
  toPlan,
  cycle,
  fromCycle,
  seats,
  usage,
  onConfirm,
  confirming = false,
}: ChangePlanDialogProps) {
  if (!toPlan) return null;

  const cycleOnly = fromPlan?.id === toPlan.id;
  const unitPrice = planPriceForCycle(toPlan, cycle);
  const total = computeInvoiceAmount(toPlan, cycle, seats);
  const currency = toPlan.currency;
  const math =
    cycle === "annual"
      ? `${formatMoney(unitPrice, currency)} × ${seats} user${seats === 1 ? "" : "s"} × 12 months`
      : `${formatMoney(unitPrice, currency)} × ${seats} user${seats === 1 ? "" : "s"}`;
  const warnings = overLimitWarnings(toPlan, usage);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{cycleOnly ? "Change billing cycle" : "Change plan"}</DialogTitle>
          <DialogDescription>
            Review the change for your workspace before confirming.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground">Current</p>
              <p className="font-medium text-foreground">{fromPlan?.name ?? "No plan"}</p>
              {fromCycle && <p className="text-xs capitalize text-muted-foreground">{fromCycle}</p>}
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="flex-1 min-w-0 text-right">
              <p className="text-xs text-muted-foreground">New</p>
              <p className="font-medium text-foreground">{toPlan.name}</p>
              <p className="text-xs capitalize text-muted-foreground">{cycle}</p>
            </div>
          </div>

          <div className="space-y-1.5 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-muted-foreground">Billing cycle</span>
              <span className="text-foreground capitalize">{cycle}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-muted-foreground">Seats</span>
              <span className="tabular-nums text-foreground">{seats}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-muted-foreground">Price per user / month</span>
              <span className="tabular-nums text-foreground">{formatMoney(unitPrice, currency)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2">
              <span className="font-medium text-foreground">Total for this period</span>
              <span className="font-semibold tabular-nums text-foreground">{formatMoney(total, currency)}</span>
            </div>
            <p className="text-xs text-muted-foreground">{math} = {formatMoney(total, currency)}</p>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3">
              <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" /> This plan is below your current usage
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-destructive">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-destructive">
                Nothing is deleted, but you will not be able to add more until usage is within the new limits.
              </p>
            </div>
          )}

          <div className="flex gap-2.5 rounded-xl border border-border bg-secondary px-4 py-3 text-secondary-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-sm">
              Demo only. This records a plan and billing cycle in this browser. No payment will be taken.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={confirming}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={confirming}>
            {confirming ? "Changing…" : cycleOnly ? "Change billing cycle (demo)" : "Change plan (demo)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

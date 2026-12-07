import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Check, Pencil, Zap } from "lucide-react";
import { planPriceForCycle, type BillingCycle, type BillingPlan } from "@/lib/billing";
import { formatMoney } from "@/lib/payroll";

interface PlanCardProps {
  plan: BillingPlan;
  cycle: BillingCycle;
  current?: boolean;
  disabled?: boolean;
  actionLabel?: string;
  onSelect?: () => void;
  /** Admin catalogue editing — renders a small Edit button when provided. */
  onEdit?: () => void;
}

/**
 * One plan in the catalogue. Highlighted plans get the M3 primary-container
 * treatment via tokens (bg-primary/10 + primary border) — no glow, no gradient.
 * The current plan retains its badge when a different cycle is available.
 */
export default function PlanCard({
  plan,
  cycle,
  current = false,
  disabled = false,
  actionLabel,
  onSelect,
  onEdit,
}: PlanCardProps) {
  const unitPrice = planPriceForCycle(plan, cycle);

  return (
    <Card
      className={`relative flex h-full flex-col p-6 ${
        plan.highlighted ? "border-primary bg-primary/5" : ""
      }`}
    >
      {plan.highlighted && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <Badge className="gap-1">
            <Zap className="h-3 w-3" /> Most popular
          </Badge>
        </div>
      )}

      <div className="mb-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-xl font-semibold text-foreground">{plan.name}</h3>
          {onEdit && (
            <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${plan.name} plan`}>
              <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit
            </Button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
      </div>

      <div className="mb-6">
        <span className="text-4xl font-bold tabular-nums text-foreground">
          {formatMoney(unitPrice, plan.currency)}
        </span>
        <span className="text-muted-foreground">/user/mo</span>
        {cycle === "annual" && (
          <p className="mt-1 text-xs text-muted-foreground">
            Billed annually — {formatMoney(unitPrice * 12, plan.currency)}/user/year
          </p>
        )}
      </div>

      <ul className="mb-8 flex-1 space-y-3">
        {(plan.features ?? []).map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-sm text-muted-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      {current && (
        <div className={onSelect ? "mb-2" : undefined}>
          <Badge variant="outline" className="border-primary/20 bg-primary/10 text-primary">
            Current plan
          </Badge>
        </div>
      )}
      {onSelect && (
        <Button
          className="w-full"
          variant={plan.highlighted ? "default" : "outline"}
          disabled={disabled}
          onClick={onSelect}
        >
          {actionLabel ?? `Change to ${plan.name}`}
        </Button>
      )}
    </Card>
  );
}

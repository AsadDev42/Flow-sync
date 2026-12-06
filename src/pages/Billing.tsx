import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle, Eye, Info, Printer, Receipt } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import { catalogueById, effectiveStatus } from "@/lib/integrations";
import {
  planPriceForCycle,
  type BillingCycle,
  type BillingInvoice,
  type BillingPlan,
  type Subscription,
} from "@/lib/billing";
import { formatMoney } from "@/lib/payroll";
import { toast } from "sonner";
import type { IntegrationRecord } from "@/lib/database.types";
import PlanCard from "@/components/billing/PlanCard";
import UsageMeter from "@/components/billing/UsageMeter";
import BillingStatusChip from "@/components/billing/BillingStatusChip";
import ChangePlanDialog, { type BillingUsage } from "@/components/billing/ChangePlanDialog";
import InvoiceView from "@/components/billing/InvoiceView";
import PlanEditDialog from "@/components/billing/PlanEditDialog";
import { bytesToGb, errMessage, formatBillingDate, formatGb } from "@/components/billing/billingUtils";

const ADMIN_ROLES = ["Super Admin", "Owner", "Admin"];
const spring = { type: "spring" as const, stiffness: 320, damping: 28, duration: 0.24 };

// db.billing contract (Phase 4k backend, src/lib/db.ts + src/lib/billing.ts).

export default function Billing() {
  const { activeWorkspace, userRole } = useWorkspace();
  const reduceMotion = useReducedMotion();
  const workspaceId = activeWorkspace?.id;
  const workspaceName = activeWorkspace?.name;
  const isAdmin = ADMIN_ROLES.includes(userRole);

  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [subscriptionBlocked, setSubscriptionBlocked] = useState(false);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [usage, setUsage] = useState<BillingUsage | null>(null);
  const [stripeRecord, setStripeRecord] = useState<IntegrationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cycle, setCycle] = useState<BillingCycle>("annual");
  const [cycleTouched, setCycleTouched] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<BillingPlan | null>(null);
  const [changing, setChanging] = useState(false);
  const [editPlan, setEditPlan] = useState<BillingPlan | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<BillingInvoice | null>(null);

  const fetchAll = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const planList = await db.billing.plans.list();
      setPlans(planList ?? []);

      try {
        const usageData = await db.billing.usage(workspaceId);
        setUsage(usageData ?? null);
      } catch {
        setUsage(null);
      }

      try {
        const stripe = await db.integrations.get(workspaceId, "stripe");
        setStripeRecord((stripe ?? null) as IntegrationRecord | null);
      } catch {
        setStripeRecord(null);
      }

      if (isAdmin) {
        const sub = await db.billing.subscription.ensure(workspaceId);
        setSubscription(sub ?? null);
        setSubscriptionBlocked(false);
        const invoiceList = await db.billing.invoices.list(workspaceId);
        setInvoices(invoiceList ?? []);
      } else {
        // In Firebase mode non-admin reads of the subscription are denied by
        // rules — degrade to the "managed by your admin" state, never crash.
        try {
          const sub = await db.billing.subscription.get(workspaceId);
          setSubscription(sub ?? null);
          setSubscriptionBlocked(false);
        } catch {
          setSubscription(null);
          setSubscriptionBlocked(true);
        }
        setInvoices([]);
      }
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load billing: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, isAdmin]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Default the cycle toggle to the subscription's cycle until the user flips it.
  useEffect(() => {
    if (!cycleTouched && subscription?.billing_cycle) {
      setCycle(subscription.billing_cycle);
    }
  }, [subscription, cycleTouched]);

  const currentPlan = useMemo(
    () => plans.find((p) => p.id === subscription?.plan_id) ?? null,
    [plans, subscription],
  );

  // Stripe's catalogue entry is configuration-only in this phase; a verified
  // record plus the Firebase backend is what would make payments live.
  void catalogueById("stripe");
  const stripeVerified = stripeRecord != null && effectiveStatus(stripeRecord) === "verified";
  const paymentsLive = backendMode === "firebase" && stripeVerified;

  const actionLabelFor = useCallback(
    (plan: BillingPlan): string => {
      if (!currentPlan) return `Change to ${plan.name}`;
      const target = planPriceForCycle(plan, cycle);
      const current = planPriceForCycle(currentPlan, cycle);
      if (target > current) return `Upgrade to ${plan.name}`;
      if (target < current) return `Downgrade to ${plan.name}`;
      return "Switch plan";
    },
    [currentPlan, cycle],
  );

  const confirmChangePlan = async () => {
    if (!workspaceId || !pendingPlan) return;
    setChanging(true);
    try {
      await db.billing.changePlan(workspaceId, pendingPlan.id, cycle);
      toast.success("Plan changed — demo mode, no payment taken.");
      setPendingPlan(null);
      await fetchAll();
    } catch (err) {
      toast.error("Could not change the plan: " + errMessage(err));
    } finally {
      setChanging(false);
    }
  };

  const savePlanEdit = async (id: string, patch: Partial<BillingPlan>) => {
    setSavingPlan(true);
    try {
      await db.billing.plans.update(id, patch);
      toast.success("Plan updated.");
      setEditPlan(null);
      await fetchAll();
    } catch (err) {
      toast.error("Could not update the plan: " + errMessage(err));
    } finally {
      setSavingPlan(false);
    }
  };

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load billing</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading billing data. Your data hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchAll}>Retry</Button>
      </div>
    );
  }

  const seats = subscription?.seats ?? usage?.members ?? 1;

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Plans & Billing</h1>
        <p className="text-muted-foreground mt-1">
          Your workspace plan, usage and billing history.
        </p>
      </div>

      {!paymentsLive && (
        <div className="flex gap-2.5 rounded-xl border border-border bg-secondary px-4 py-3 text-secondary-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm">
            Payments are not live yet. You&apos;re in demo mode: plan changes are recorded for your
            workspace, but no card is charged. Live payments arrive with the Firebase backend and Stripe keys.
          </p>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </Card>
          <div className="grid gap-6 md:grid-cols-3">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
      ) : (
        <>
          {/* ── Current plan (admins) ─────────────────────────────────── */}
          {isAdmin &&
            (subscription && currentPlan ? (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={spring}
              >
                <Card className="p-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-lg font-semibold text-foreground">{currentPlan.name} plan</h2>
                    <BillingStatusChip status={subscription.status} />
                    <span className="text-sm capitalize text-muted-foreground">{subscription.billing_cycle} billing</span>
                    <span className="text-sm text-muted-foreground">
                      {subscription.seats} seat{subscription.seats === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Current period: {formatBillingDate(subscription.current_period_start)} →{" "}
                    {formatBillingDate(subscription.current_period_end)}
                  </p>
                  {usage && (
                    <div className="mt-5 grid gap-5 sm:grid-cols-3">
                      <UsageMeter label="Members" used={usage.members} limit={currentPlan.limits.members} />
                      <UsageMeter label="Projects" used={usage.projects} limit={currentPlan.limits.projects} />
                      <UsageMeter
                        label="Storage"
                        used={bytesToGb(usage.storage_bytes)}
                        limit={currentPlan.limits.storage_gb}
                        formatUsed={(n) => formatGb(n)}
                      />
                    </div>
                  )}
                </Card>
              </motion.div>
            ) : (
              <Card className="p-6 text-muted-foreground">
                No active subscription was found for this workspace yet.
              </Card>
            ))}

          {!isAdmin && (
            <Card className="p-6">
              <p className="text-sm text-muted-foreground">
                {subscriptionBlocked
                  ? "Billing for this workspace is managed by your admin."
                  : subscription && currentPlan
                    ? `This workspace is on the ${currentPlan.name} plan. Billing is managed by your workspace admin — plan changes and invoices are admin-only.`
                    : "Billing for this workspace is managed by your admin. You can review the plans below."}
              </p>
            </Card>
          )}

          {/* ── Plans ─────────────────────────────────────────────────── */}
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-foreground">Plans</h2>
              <div className="flex items-center gap-3">
                <Label htmlFor="billing-cycle" className={!cycleTouched || cycle === "monthly" ? "text-foreground" : "text-muted-foreground"}>
                  Monthly
                </Label>
                <Switch
                  id="billing-cycle"
                  checked={cycle === "annual"}
                  onCheckedChange={(checked) => {
                    setCycleTouched(true);
                    setCycle(checked ? "annual" : "monthly");
                  }}
                />
                <span className={cycle === "annual" ? "text-sm font-medium text-foreground" : "text-sm text-muted-foreground"}>
                  Annually
                </span>
              </div>
            </div>

            {plans.length === 0 ? (
              <Card className="p-8 text-center text-muted-foreground">No plans are available yet.</Card>
            ) : (
              <div className="grid gap-6 pt-3 md:grid-cols-3">
                {plans.map((plan, i) => {
                  const isCurrent = !!subscription && subscription.plan_id === plan.id;
                  return (
                    <motion.div
                      key={plan.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...spring, delay: reduceMotion ? 0 : i * 0.05 }}
                    >
                      <PlanCard
                        plan={plan}
                        cycle={cycle}
                        current={isCurrent}
                        actionLabel={isAdmin && !isCurrent ? actionLabelFor(plan) : undefined}
                        onSelect={isAdmin && !isCurrent ? () => setPendingPlan(plan) : undefined}
                        onEdit={isAdmin ? () => setEditPlan(plan) : undefined}
                      />
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Invoices (admins) ─────────────────────────────────────── */}
          {isAdmin && (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-foreground">Billing history</h2>
              {invoices.length === 0 ? (
                <Card className="p-8 text-center">
                  <Receipt className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                  <p className="text-muted-foreground">
                    No invoices yet — an invoice is generated whenever your plan changes.
                  </p>
                </Card>
              ) : (
                <Card className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="px-4 py-3 font-medium">Number</th>
                        <th className="px-4 py-3 font-medium">Date issued</th>
                        <th className="px-4 py-3 font-medium">Description</th>
                        <th className="px-4 py-3 font-medium text-right">Seats</th>
                        <th className="px-4 py-3 font-medium text-right">Amount</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Invoice</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((invoice) => (
                        <tr key={invoice.id} className="border-b border-border/50 last:border-0">
                          <td className="px-4 py-3 font-medium whitespace-nowrap text-foreground">{invoice.number}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                            {formatBillingDate(invoice.issued_at)}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {invoice.description}
                            <span className="block text-xs">{invoice.plan_name}</span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{invoice.seats}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-medium text-foreground">
                            {formatMoney(invoice.amount, invoice.currency)}
                          </td>
                          <td className="px-4 py-3">
                            <BillingStatusChip status={invoice.status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button size="sm" variant="outline" onClick={() => setViewInvoice(invoice)}>
                              <Eye className="mr-1.5 h-3.5 w-3.5" /> View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              )}
            </section>
          )}
        </>
      )}

      {/* ── Dialogs ─────────────────────────────────────────────────── */}
      <ChangePlanDialog
        open={!!pendingPlan}
        onOpenChange={(o) => !o && setPendingPlan(null)}
        fromPlan={currentPlan}
        toPlan={pendingPlan}
        cycle={cycle}
        seats={seats}
        usage={usage}
        onConfirm={confirmChangePlan}
        confirming={changing}
      />

      <PlanEditDialog
        open={!!editPlan}
        onOpenChange={(o) => !o && setEditPlan(null)}
        plan={editPlan}
        onSave={savePlanEdit}
        saving={savingPlan}
      />

      <Dialog open={!!viewInvoice} onOpenChange={(o) => !o && setViewInvoice(null)}>
        <DialogContent className="sm:max-w-2xl print:border-none print:shadow-none">
          <DialogHeader className="print:hidden">
            <DialogTitle>Invoice</DialogTitle>
            <DialogDescription>{viewInvoice?.number}</DialogDescription>
          </DialogHeader>
          {viewInvoice && <InvoiceView invoice={viewInvoice} workspaceName={workspaceName} />}
          <DialogFooter className="print:hidden">
            <Button variant="outline" onClick={() => setViewInvoice(null)}>
              Close
            </Button>
            <Button onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

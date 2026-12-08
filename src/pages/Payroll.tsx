import { payrollRosterIds } from "@/lib/backend/workspaceMembership";
import { Link, useSearchParams } from "react-router-dom";
import PayrollTemplateLibrary from "@/components/payroll/PayrollTemplateLibrary";
import type { PayrollTemplate } from "@/lib/payrollTemplates";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AlertTriangle,
  Banknote,
  Check,
  Download,
  Eye,
  History,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode, getHostedPayrollAccountId } from "@/lib/backend";
import { isPagesDemo } from "@/lib/appRouting";
import { formatMoney, monthPeriod } from "@/lib/payroll";
import { toast } from "sonner";
import type {
  Advance,
  PayProfile,
  PayrollItem,
  PayrollItemLine,
  PayrollRun,
  Payslip,
} from "@/lib/database.types";
import PayrollRunHistory from "@/components/payroll/PayrollRunHistory";
import PayrollStatusChip from "@/components/payroll/PayrollStatusChip";
import PayslipView from "@/components/payroll/PayslipView";
import PayProfileDialog from "@/components/payroll/PayProfileDialog";
import { errMessage, formatHours, formatPayrollDate } from "@/components/payroll/payrollUtils";

const ADMIN_ROLES = ["Super Admin", "Owner", "Admin"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const PAYROLL_PAGE_SIZE = 25;
const PAYMENT_METHODS = ["Bank transfer", "Cash", "Cheque", "Other"];

const spring = { type: "spring" as const, stiffness: 320, damping: 28, duration: 0.24 };

// ── My Payslips (shared by the non-admin view and the admin tab) ────────────

function MyPayslips({
  payslips,
  onView,
}: {
  payslips: Payslip[];
  onView: (p: Payslip) => void;
}) {
  const reduceMotion = useReducedMotion();
  if (payslips.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Wallet className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="text-muted-foreground">
          No payslips yet — your payslips will appear here once a payroll run is finalised. A payslip does not mean payment has been recorded.
        </p>
      </Card>
    );
  }
  return (
    <div className="space-y-2">
      {payslips.map((p) => (
        <motion.button
          key={p.id}
          type="button"
          onClick={() => onView(p)}
          initial={reduceMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
          className="w-full flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-4 rounded-xl border border-border/50 bg-card text-left hover:bg-secondary/50 transition-colors"
        >
          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm text-foreground">{p.period_label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {formatPayrollDate(p.period_start)} – {formatPayrollDate(p.period_end)}
            </p>
          </div>
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {formatMoney(p.net, p.currency)}
          </span>
          <PayrollStatusChip status={p.status} />
          <Eye className="w-4 h-4 text-muted-foreground shrink-0 hidden sm:block" />
        </motion.button>
      ))}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

function payslipEmailStatus(slip: Payslip): string {
  switch (slip.payslip_email_delivery?.status) {
    case "demo_preview": return "Email preview only · no email sent";
    case "accepted": return "Accepted by email provider";
    case "recipient_unverified": return "Email not sent · verified work account required";
    case "not_configured": return "Email delivery is not configured";
    case "failed": return "Email needs review · delivery not confirmed";
    case "processing":
      return Date.now() - Date.parse(slip.payslip_email_delivery.checked_at) < 10 * 60 * 1000
        ? "Processing payslip email" : "Email needs review · delivery not confirmed";
    default: return "No payslip email recorded yet";
  }
}

export default function Payroll() {
  const workspace = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedWorkspaceId = searchParams.get("slip") ? searchParams.get("workspace") : null;
  if (linkedWorkspaceId && workspace.activeWorkspace?.id !== linkedWorkspaceId) {
    const target = workspace.workspaces.find((entry) => entry.id === linkedWorkspaceId);
    const clearUrl = () => setSearchParams({}, { replace: true });
    return <div className="space-y-3 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold tracking-tight">Payroll</h1>
      <p role="status" className="text-muted-foreground">{workspace.isLoadingWorkspaces
        ? "Checking workspace access…"
        : target ? "This payslip belongs to another workspace you can access." : "This payslip is not available to this account."}</p>
      {target && <Button onClick={() => workspace.setActiveWorkspace(target)}>Open payroll in {target.name}</Button>}
      <Button variant="ghost" onClick={clearUrl}>Back to Payroll</Button>
    </div>;
  }
  // Never carry an open run, sensitive dialog or pending detail selection into
  // a different workspace or identity. The server still owns authorization.
  const viewKey = JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole]);
  return <PayrollWorkspace key={viewKey} {...workspace} />;
}

function PayrollWorkspace({ activeWorkspace, userProfile, userRole, teamMembers: directoryMembers }: ReturnType<typeof useWorkspace>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedSlipId = searchParams.get("slip");
  const reduceMotion = useReducedMotion();
  const myId = userProfile?.id;
  const workspaceId = activeWorkspace?.id;
  const organizationId = (activeWorkspace as any)?.organization_id ?? undefined;
  const isDemo = isPagesDemo || backendMode === "local";
  const isAdmin = ADMIN_ROLES.includes(userRole);
  const workspaceName = activeWorkspace?.name;

  const [profiles, setProfiles] = useState<PayProfile[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [myPayslips, setMyPayslips] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [profileTarget, setProfileTarget] = useState<{ member: { id: string; name: string; email?: string }; profile: PayProfile | null } | null>(null);
  const [salaryTemplate, setSalaryTemplate] = useState<PayrollTemplate | null>(null);
  const [viewPayslip, setViewPayslip] = useState<Payslip | null>(null);

  // Runs
  const profileSearchInput = useRef<HTMLInputElement>(null);
  const [profileSearch, setProfileSearch] = useState("");
  const [profilePage, setProfilePage] = useState(1);
  const [payrollTab, setPayrollTab] = useState(linkedSlipId ? "mine" : "profiles");
  const profileHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusProfileHandoff = useRef(false);
  const focusAfterRunDialog = useRef(false);
  useEffect(() => {
    if (payrollTab !== "profiles" || !focusProfileHandoff.current) return;
    focusProfileHandoff.current = false;
    // Wait for the previous tab panel and any dialog focus restoration to finish.
    const focusFrame = requestAnimationFrame(() => profileHeadingRef.current?.focus());
    return () => cancelAnimationFrame(focusFrame);
  }, [payrollTab]);

  const openEmployeePaySetup = () => {
    focusAfterRunDialog.current = newRunOpen;
    focusProfileHandoff.current = !newRunOpen;
    setNewRunOpen(false);
    setProfileSearch("");
    setProfilePage(1);
    setPayrollTab("profiles");
  };

  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const runHeadingRef = useRef<HTMLHeadingElement>(null);
  const runHistoryHeadingRef = useRef<HTMLHeadingElement>(null);
  const runTriggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreRunFocus = useRef(false);
  const selectedRunId = selectedRun?.id;
  useEffect(() => {
    if (payrollTab !== "runs") return;
    if (selectedRunId) {
      runHeadingRef.current?.focus();
    } else if (restoreRunFocus.current) {
      const trigger = runTriggerRef.current;
      (trigger?.isConnected ? trigger : runHistoryHeadingRef.current)?.focus();
      restoreRunFocus.current = false;
      runTriggerRef.current = null;
    }
  }, [payrollTab, selectedRunId]);
  const [runItems, setRunItems] = useState<PayrollItem[]>([]);
  const [runPayslips, setRunPayslips] = useState<Payslip[]>([]);
  const [runLoading, setRunLoading] = useState(false);
  const runRequest = useRef(0);
  const [runError, setRunError] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeePage, setEmployeePage] = useState(1);
  const [newRunOpen, setNewRunOpen] = useState(false);
  const now = new Date();
  const [runMonth, setRunMonth] = useState(now.getMonth() + 1);
  const [runYear, setRunYear] = useState(now.getFullYear());
  const [overtimeEnabled, setOvertimeEnabled] = useState(false);
  const [overtimeMultiplier, setOvertimeMultiplier] = useState("1.5");
  const [creatingRun, setCreatingRun] = useState(false);
  const [adjustItem, setAdjustItem] = useState<PayrollItem | null>(null);
  const [markPaidItem, setMarkPaidItem] = useState<PayrollItem | null>(null);
  const [payMethod, setPayMethod] = useState(PAYMENT_METHODS[0]);
  const [payReference, setPayReference] = useState("");
  const [markAllPaidOpen, setMarkAllPaidOpen] = useState(false);
  const [allPayMethod, setAllPayMethod] = useState(PAYMENT_METHODS[0]);
  const [finaliseOpen, setFinaliseOpen] = useState(false);
  const [deleteDraftOpen, setDeleteDraftOpen] = useState(false);
  const [runBusy, setRunBusy] = useState(false);
  const paymentActionLock = useRef(false);

  // Advances
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [advMemberId, setAdvMemberId] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advReason, setAdvReason] = useState("");
  const [advDate, setAdvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [advSaving, setAdvSaving] = useState(false);
  const [recoveryTarget, setRecoveryTarget] = useState<Advance | null>(null);
  const [recoveryAmount, setRecoveryAmount] = useState("");
  const [cancelAdvanceTarget, setCancelAdvanceTarget] = useState<Advance | null>(null);

  const teamMembers = useMemo(() => {
    const ids = payrollRosterIds(directoryMembers.filter(member => !member.inviteId)
      .map(member => ({ ...member, user_id: member.id, workspace_id: workspaceId })), workspaceId ?? "", isDemo);
    return directoryMembers.filter(member => !member.inviteId && ids.has(member.id));
  }, [directoryMembers, isDemo, workspaceId]);
  const memberIds = useMemo(() => new Set(teamMembers.map(member => member.id)), [teamMembers]);
  const profileByUser = useMemo(() => new Map(profiles.map((p) => [p.user_id, p])), [profiles]);
  const matchingProfiles = useMemo(() => {
    const query = profileSearch.trim().toLocaleLowerCase();
    if (!query) return teamMembers;
    return teamMembers.filter((member) => {
      const profile = profileByUser.get(member.id);
      return [member.name, member.email, profile?.user_name, profile?.user_email]
        .some((value) => value?.toLocaleLowerCase().includes(query));
    });
  }, [profileSearch, teamMembers, profileByUser]);
  const profilePageCount = Math.max(1, Math.ceil(matchingProfiles.length / PAYROLL_PAGE_SIZE));
  const currentProfilePage = Math.min(profilePage, profilePageCount);
  const profileOffset = (currentProfilePage - 1) * PAYROLL_PAGE_SIZE;
  const visibleProfiles = matchingProfiles.slice(profileOffset, profileOffset + PAYROLL_PAGE_SIZE);


  const fetchAll = useCallback(async () => {
    if (!workspaceId || !myId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const signedInId = backendMode === "firebase" ? await getHostedPayrollAccountId() : myId;
      if (signedInId !== myId) {
        throw new Error("Hosted payroll needs your verified workspace account. Demo accounts cannot open salary records.");
      }
      const mine = await db.payroll.payslips.listMine(workspaceId, signedInId);
      setMyPayslips((mine ?? []) as Payslip[]);
      if (isAdmin) {
        const [profileData, runData, advanceData] = await Promise.all([
          db.payroll.profiles.list(workspaceId),
          db.payroll.runs.list(workspaceId),
          db.payroll.advances.list(workspaceId),
        ]);
        setProfiles((profileData ?? []) as PayProfile[]);
        setRuns((runData ?? []) as PayrollRun[]);
        setAdvances((advanceData ?? []) as Advance[]);
      }
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load payroll: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, myId, isAdmin]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const fetchRunDetail = useCallback(async (run: PayrollRun) => {
    const request = ++runRequest.current;
    setRunLoading(true);
    setRunError(null);
    try {
      const [items, slips] = await Promise.all([
        db.payroll.runs.items(run.id),
        db.payroll.payslips.listForRun(run.id),
      ]);
      if (request !== runRequest.current) return;
      setRunItems((items ?? []) as PayrollItem[]);
      setRunPayslips((slips ?? []) as Payslip[]);
    } catch (err) {
      if (request === runRequest.current) setRunError(errMessage(err));
    } finally {
      if (request === runRequest.current) setRunLoading(false);
    }
  }, []);

  const openRun = (run: PayrollRun, trigger?: HTMLButtonElement) => {
    runTriggerRef.current = trigger ?? null;
    setPayrollTab("runs");
    setSelectedRun(run);
    setRunItems([]);
    setRunPayslips([]);
    setPaymentFilter("all");
    setEmployeeSearch("");
    setEmployeePage(1);
    fetchRunDetail(run);
  };

  const refreshRun = useCallback(async () => {
    if (!workspaceId) return;
    const runData = (await db.payroll.runs.list(workspaceId)) as PayrollRun[] | null;
    const list = runData ?? [];
    setRuns(list);
    if (selectedRun) {
      const fresh = list.find((r) => r.id === selectedRun.id);
      if (fresh) {
        setSelectedRun(fresh);
        await fetchRunDetail(fresh);
      }
    }
  }, [workspaceId, selectedRun, fetchRunDetail]);

  const draftPeriod = monthPeriod(runYear, runMonth);
  const eligibleProfiles = profiles.filter(profile => memberIds.has(profile.user_id) && profile.status === "active" &&
    (!profile.joining_date || profile.joining_date <= draftPeriod.end) &&
    (!profile.effective_from || profile.effective_from <= draftPeriod.end));
  const existingDraftPeriod = runs.find(run => run.period_start === draftPeriod.start);
  const duplicateProfiles = new Set(eligibleProfiles.map(profile => profile.user_id)).size !== eligibleProfiles.length;
  const mixedCurrencies = new Set(eligibleProfiles.map(profile => profile.currency)).size > 1;
  const draftIssue = existingDraftPeriod ? `A run for ${draftPeriod.label} already exists.`
    : !eligibleProfiles.length ? "No eligible pay profiles for this month. Set up an active pay profile first."
    : duplicateProfiles ? "An employee has duplicate pay profiles. Review Pay Profiles before continuing."
    : mixedCurrencies ? "This run contains more than one currency. Review Pay Profiles before continuing."
    : null;

  const latestClosedRun = runs.reduce<PayrollRun | undefined>((latest, run) =>
    run.status !== "draft" && (!latest || run.period_end > latest.period_end) ? run : latest, undefined);

  const openMonthlyDraft = () => {
    setRunMonth(now.getMonth() + 1);
    setRunYear(now.getFullYear());
    setOvertimeEnabled(false);
    setOvertimeMultiplier("1.5");
    setNewRunOpen(true);
  };

  // ── Run actions ──────────────────────────────────────────────────────────
  const createRun = async () => {
    if (!workspaceId || !myId || draftIssue || creatingRun) return;
    const multiplier = Number(overtimeMultiplier);
    if (overtimeEnabled && (overtimeMultiplier === "" || !Number.isFinite(multiplier) || multiplier <= 0)) {
      toast.error("Enter a valid overtime multiplier.");
      return;
    }
    setCreatingRun(true);
    try {
      const period = monthPeriod(runYear, runMonth);
      const created = (await db.payroll.runs.createDraft({
        workspaceId,
        organizationId,
        periodStart: period.start,
        periodEnd: period.end,
        overtimeEnabled,
        overtimeMultiplier: overtimeEnabled ? multiplier : 1.5,
        createdBy: myId,
        createdByName: userProfile?.name,
      })) as PayrollRun | undefined;
      toast.success("Payroll run created as draft");
      setNewRunOpen(false);
      await fetchAll();
      if (created?.id) openRun(created);
    } catch (err) {
      toast.error("Could not create the payroll run: " + errMessage(err));
    } finally {
      setCreatingRun(false);
    }
  };

  const finaliseRun = async () => {
    if (!selectedRun || !myId) return;
    setRunBusy(true);
    try {
      await db.payroll.runs.finalise(selectedRun.id, { by: myId, byName: userProfile?.name });
      toast.success("Run finalised — payslips generated");
      setFinaliseOpen(false);
      await Promise.all([refreshRun(), fetchAll()]);
    } catch (err) {
      toast.error("Could not finalise the run: " + errMessage(err));
    } finally {
      setRunBusy(false);
    }
  };

  const deleteDraft = async () => {
    if (!selectedRun) return;
    setRunBusy(true);
    try {
      await db.payroll.runs.removeDraft(selectedRun.id);
      toast.success("Draft run deleted");
      setDeleteDraftOpen(false);
      setSelectedRun(null);
      await fetchAll();
    } catch (err) {
      toast.error("Could not delete the draft: " + errMessage(err));
    } finally {
      setRunBusy(false);
    }
  };

  const submitMarkPaid = async () => {
    if (!markPaidItem || !myId || paymentActionLock.current) return;
    const state = employeePayments.get(markPaidItem.id);
    if (state?.status !== "unpaid" && !state?.canFinish) return;
    paymentActionLock.current = true;
    setRunBusy(true);
    try {
      await db.payroll.runs.markItemPaid(markPaidItem.id, {
        method: state.canFinish ? undefined : payMethod,
        reference: state.canFinish ? undefined : payReference.trim() || undefined,
        by: myId,
        byName: userProfile?.name,
      });
      toast.success(`Payment record saved for ${markPaidItem.user_name ?? "employee"}`);
      setMarkPaidItem(null);
      setPayReference("");
      await Promise.all([refreshRun(), fetchAll()]);
    } catch (err) {
      toast.error("Could not confirm the payment record: " + errMessage(err));
      setMarkPaidItem(null);
      await Promise.allSettled([refreshRun(), fetchAll()]);
    } finally {
      paymentActionLock.current = false;
      setRunBusy(false);
    }
  };

  const submitMarkAllPaid = async () => {
    if (!selectedRun || !myId || !canRecordBatch || paymentActionLock.current) return;
    paymentActionLock.current = true;
    setRunBusy(true);
    try {
      await db.payroll.runs.markAllPaid(selectedRun.id, {
        method: allPayMethod,
        by: myId,
        byName: userProfile?.name,
      });
      toast.success(needsPaymentSync ? "Payment record reconciled" : "All items marked paid");
      setMarkAllPaidOpen(false);
      await Promise.all([refreshRun(), fetchAll()]);
    } catch (err) {
      toast.error("Could not record every payment: " + errMessage(err));
      setMarkAllPaidOpen(false);
      await Promise.allSettled([refreshRun(), fetchAll()]);
    } finally {
      paymentActionLock.current = false;
      setRunBusy(false);
    }
  };

  const exportCsv = async (run: PayrollRun) => {
    try {
      const csv = await db.payroll.runs.exportCsv(run.id);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payroll-${run.period_label}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error("Could not export CSV: " + errMessage(err));
    }
  };

  // ── Advance actions ──────────────────────────────────────────────────────
  const createAdvance = async () => {
    if (!workspaceId) return;
    const amount = Number(advAmount);
    if (!advMemberId) {
      toast.error("Pick a team member.");
      return;
    }
    if (advAmount === "" || Number.isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid advance amount.");
      return;
    }
    setAdvSaving(true);
    try {
      await db.payroll.advances.create({
        workspace_id: workspaceId,
        user_id: advMemberId,
        amount,
        currency: profileByUser.get(advMemberId)?.currency || "PKR",
        reason: advReason.trim() || undefined,
        requested_at: advDate || new Date().toISOString().slice(0, 10),
      });
      toast.success("Advance recorded");
      setAdvanceOpen(false);
      setAdvAmount("");
      setAdvReason("");
      await fetchAll();
    } catch (err) {
      toast.error("Could not record the advance: " + errMessage(err));
    } finally {
      setAdvSaving(false);
    }
  };

  const submitRecovery = async () => {
    if (!recoveryTarget) return;
    const amount = Number(recoveryAmount);
    if (recoveryAmount === "" || Number.isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid recovery amount.");
      return;
    }
    setAdvSaving(true);
    try {
      await db.payroll.advances.recordRecovery(recoveryTarget.id, amount);
      toast.success("Recovery recorded");
      setRecoveryTarget(null);
      setRecoveryAmount("");
      await fetchAll();
    } catch (err) {
      toast.error("Could not record the recovery: " + errMessage(err));
    } finally {
      setAdvSaving(false);
    }
  };

  const cancelAdvance = async () => {
    if (!cancelAdvanceTarget) return;
    try {
      await db.payroll.advances.cancel(cancelAdvanceTarget.id);
      toast.success("Advance cancelled");
      await fetchAll();
    } catch (err) {
      toast.error("Could not cancel the advance: " + errMessage(err));
    } finally {
      setCancelAdvanceTarget(null);
    }
  };

  // ── Derived run totals (live from items when loaded) ─────────────────────
  const runTotals = useMemo(() => {
    if (!selectedRun) return null;
    if (runItems.length === 0) {
      return {
        gross: selectedRun.total_gross,
        deductions: selectedRun.total_deductions,
        net: selectedRun.total_net,
        headcount: selectedRun.headcount,
      };
    }
    return {
      gross: runItems.reduce((s, i) => s + i.gross, 0),
      deductions: runItems.reduce((s, i) => s + i.total_deductions, 0),
      net: runItems.reduce((s, i) => s + i.net, 0),
      headcount: runItems.length,
    };
  }, [selectedRun, runItems]);

  const employeePayments = useMemo(() => {
    const byItem = new Map<string, Payslip[]>();
    for (const slip of runPayslips) {
      const matches = byItem.get(slip.payroll_item_id) ?? [];
      matches.push(slip);
      byItem.set(slip.payroll_item_id, matches);
    }
    return new Map(runItems.map(item => {
      const matches = byItem.get(item.id) ?? [];
      const slip = matches.length === 1 && matches[0].user_id === item.user_id &&
        matches[0].workspace_id === item.workspace_id && matches[0].payroll_run_id === item.payroll_run_id
        ? matches[0] : undefined;
      const status = item.status === "paid" && slip?.status === "paid" ? "paid"
        : item.status === "pending" && slip?.status === "issued" ? "unpaid" : "review";
      const canFinish = item.status === "paid" && slip?.status === "issued" && selectedRun?.status !== "draft";
      return [item.id, { slip, status, canFinish }] as const;
    }));
  }, [runItems, runPayslips, selectedRun?.status]);
  const payments = [...employeePayments.values()];
  const paidCount = payments.filter(payment => payment.status === "paid").length;
  const pendingCount = payments.filter(payment => payment.status === "unpaid").length;
  const reviewCount = payments.length - paidCount - pendingCount;
  const visibleEmployees = runItems.filter((item) =>
    (paymentFilter === "all" || employeePayments.get(item.id)?.status === paymentFilter) &&
    (item.user_name ?? "Employee").toLocaleLowerCase().includes(employeeSearch.trim().toLocaleLowerCase())
  );
  const pageCount = Math.max(1, Math.ceil(visibleEmployees.length / PAYROLL_PAGE_SIZE));
  const currentPage = Math.min(employeePage, pageCount);
  const pageStart = (currentPage - 1) * PAYROLL_PAGE_SIZE;
  const pageEmployees = visibleEmployees.slice(pageStart, pageStart + PAYROLL_PAGE_SIZE);
  const canRecordBatch = selectedRun?.status === "finalised" && !runLoading && !runError && !!payments.length &&
    payments.every(payment => payment.status !== "review" || payment.canFinish);
  const needsPaymentSync = canRecordBatch && pendingCount === 0;
  const openEmployeePayment = (item: PayrollItem) => {
    setPayMethod(PAYMENT_METHODS[0]);
    setPayReference("");
    setMarkPaidItem(item);
  };
  const finishingEmployeePayment = !!markPaidItem && employeePayments.get(markPaidItem.id)?.canFinish;
  const draftReviewIssue = selectedRun?.status === "draft" && !runLoading && !runError
    ? !runItems.length || runItems.length !== selectedRun.headcount
      ? "This draft is missing employee records. Check Pay Profiles and recreate the draft."
      : runItems.some(item => !Number.isFinite(item.net) || item.net < 0)
        ? "Review employees with a negative or invalid net salary before finalising."
        : null
    : null;

  const linkedSlip = linkedSlipId && searchParams.get("workspace") === workspaceId
    ? myPayslips.find((slip) => slip.id === linkedSlipId && slip.workspace_id === workspaceId &&
        slip.user_id === myId && slip.status === "paid")
    : undefined;
  const unavailableLink = !loading && linkedSlipId && !linkedSlip;
  useEffect(() => {
    if (linkedSlipId) setPayrollTab("mine");
  }, [linkedSlipId]);
  const dismissPayslip = () => {
    setViewPayslip(null);
    if (linkedSlipId) setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("workspace");
      next.delete("slip");
      return next;
    }, { replace: true });
  };

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load payroll</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading payroll data. Your data hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchAll}>Retry</Button>
      </div>
    );
  }

  const header = (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Payroll</h1>
      {unavailableLink && <p role="status" className="mt-2 text-sm text-muted-foreground">This payslip is not available to this account.</p>}
      <p className="text-muted-foreground mt-1">
        {isAdmin
          ? "Pay profiles, monthly runs, advances and payslips."
          : "Your payslips — only you can see these."}
      </p>
    </div>
  );

  const loadingSkeleton = (
    <div className="space-y-6">
      <Card className="p-5 space-y-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </Card>
    </div>
  );

  // ── Non-admin: My Payslips only ────────────────────────────────────────────
  if (!isAdmin) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto">
        {header}
        {loading ? loadingSkeleton : <MyPayslips payslips={myPayslips} onView={setViewPayslip} />}
        <PayslipDialog payslip={viewPayslip ?? linkedSlip ?? null} onClose={dismissPayslip} workspaceName={workspaceName} />
      </div>
    );
  }

  // ── Admin ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {header}
      {isDemo && <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Demo only. Use fictional salary data and sample references. No money is transferred.
      </p>}

      {loading ? (
        loadingSkeleton
      ) : (
        <Tabs value={payrollTab} onValueChange={setPayrollTab} className="space-y-4">
          <TabsList className="h-auto flex-wrap gap-1">
            <TabsTrigger value="profiles">Pay Profiles</TabsTrigger>
            <TabsTrigger value="templates">Salary Templates</TabsTrigger>
            <TabsTrigger value="runs">Payroll Runs</TabsTrigger>
            <TabsTrigger value="advances">Advances</TabsTrigger>
            <TabsTrigger value="mine">My Payslips</TabsTrigger>
          </TabsList>

          {/* ── Pay Profiles ─────────────────────────────────────────── */}
          <TabsContent value="templates"><PayrollTemplateLibrary workspaceId={workspaceId} workspaceName={activeWorkspace?.name || "FlowSync"} members={teamMembers.filter(m => !m.inviteId && !profiles.some(p => p.user_id === m.id))} onAssign={(template, member) => { setSalaryTemplate(template); setProfileTarget({ member, profile: null }); }} /></TabsContent>
          <TabsContent value="profiles" className="space-y-4">
            <Card className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <h2 ref={profileHeadingRef} tabIndex={-1} className="text-sm font-semibold text-foreground">Employee pay setup</h2>
                <p className="mt-1 text-sm text-muted-foreground">Choose Set up next to an active teammate. {isDemo ? "For someone new, use Add employee in Team Directory. No login is needed for payroll." : "For someone new, start in Team Directory."}</p>
              </div>
              <Button asChild variant="outline" size="sm"><Link to="/settings?tab=team">Open Team Directory</Link></Button>
            </Card>

            {teamMembers.length === 0 ? (
              <Card className="p-8 text-center text-muted-foreground">No team members in this workspace yet.</Card>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Input ref={profileSearchInput} className="w-full sm:max-w-xs" aria-label="Find an employee" placeholder="Search by name or email"
                    value={profileSearch} onChange={(event) => { setProfileSearch(event.target.value); setProfilePage(1); }} />
                  {profileSearch && <Button variant="ghost" size="sm" aria-label="Clear employee search" onClick={() => {
                    setProfileSearch(""); setProfilePage(1); profileSearchInput.current?.focus();
                  }}>Clear</Button>}
                </div>
                {matchingProfiles.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">No employees match your search.</Card>
                ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 justify-between">
                    <p className="text-sm text-muted-foreground" role="status">
                      Showing {profileOffset + 1}–{profileOffset + visibleProfiles.length} of {matchingProfiles.length} {matchingProfiles.length === 1 ? "employee" : "employees"}
                    </p>
                    {profilePageCount > 1 && <nav aria-label="Pay profile pages" className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" aria-label="Previous profile page" disabled={currentProfilePage === 1}
                        onClick={() => setProfilePage(currentProfilePage - 1)}>Previous</Button>
                      <Button variant="outline" size="sm" aria-label="Next profile page" disabled={currentProfilePage === profilePageCount}
                        onClick={() => setProfilePage(currentProfilePage + 1)}>Next</Button>
                    </nav>}
                  </div>
                  <div className="space-y-2">
                    {visibleProfiles.map((m) => {
                      const profile = profileByUser.get(m.id);
                      return (
                        <motion.div
                          key={m.id}
                          initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={spring}
                          className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-border/50 bg-card"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm text-foreground">{profile?.user_name ?? m.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{profile?.user_email ?? m.email}</p>
                          </div>
                          {profile ? (
                            <>
                              <span className="text-sm tabular-nums text-foreground">
                                {formatMoney(profile.basic_salary, profile.currency)}
                                <span className="text-muted-foreground"> / month</span>
                              </span>
                              <PayrollStatusChip status={profile.status} />
                            </>
                          ) : (
                            <span className="text-sm text-muted-foreground">Not set</span>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setProfileTarget({
                                member: { id: m.id, name: m.name, email: m.email },
                                profile: profile ?? null,
                              })
                            }
                          >
                            <Pencil className="w-3.5 h-3.5 mr-1.5" />
                            {profile ? "Edit" : "Set up"}
                          </Button>
                        </motion.div>
                      );
                    })}
                  </div>
                </>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Salary details are visible to workspace admins only.
            </p>
          </TabsContent>

          {/* ── Payroll Runs ─────────────────────────────────────────── */}
          <TabsContent value="runs" className="space-y-4">
            <div hidden={!!selectedRun}>
              <PayrollRunHistory runs={runs} onCreate={openMonthlyDraft} onOpen={openRun} headingRef={runHistoryHeadingRef} />
            </div>
            {selectedRun && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="ghost" size="sm" onClick={() => { ++runRequest.current; restoreRunFocus.current = true; setSelectedRun(null); }} disabled={runBusy}>
                    ← All runs
                  </Button>
                  <h2 ref={runHeadingRef} tabIndex={-1} className="scroll-m-4 text-lg font-semibold text-foreground focus:outline-none">{selectedRun.period_label}</h2>
                  <PayrollStatusChip status={selectedRun.status} />
                  <span className="text-sm text-muted-foreground">
                    {selectedRun.working_days} working days
                  </span>
                  <div className="flex-1" />
                  {selectedRun.status !== "draft" && (
                    <Button size="sm" variant="outline" onClick={() => exportCsv(selectedRun)}>
                      <Download className="w-4 h-4 mr-2" /> Export CSV
                    </Button>
                  )}
                  {selectedRun.status === "draft" && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeleteDraftOpen(true)}
                      >
                        <Trash2 className="w-4 h-4 mr-2" /> Delete draft
                      </Button>
                      <Button size="sm" onClick={() => setFinaliseOpen(true)} disabled={runLoading || !!runError || !!draftReviewIssue || runBusy}>
                        <Check className="w-4 h-4 mr-2" /> Finalise
                      </Button>
                    </>
                  )}
                  {canRecordBatch && (
                    <Button size="sm" onClick={() => setMarkAllPaidOpen(true)} disabled={runBusy}>
                      <Banknote className="w-4 h-4 mr-2" /> {needsPaymentSync ? "Finish payment record" : "Mark all paid"}
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">The employee list was saved when this run was created. New or edited pay profiles apply only to future drafts.</p>
                  <Button variant="outline" size="sm" onClick={openEmployeePaySetup} disabled={runBusy}>Set up employee pay</Button>
                </div>

                {draftReviewIssue && <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm">{draftReviewIssue}</p>}
                {selectedRun.status !== "draft" && !runLoading && !runError && reviewCount > 0 && (
                  <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm">
                    Some payment records need review. If a saved payment has an issued payslip, finish its record without recording a second payment.
                  </p>
                )}
                {runTotals && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: "Headcount", value: String(runTotals.headcount) },
                      { label: "Total gross", value: formatMoney(runTotals.gross, selectedRun.currency) },
                      { label: "Total deductions", value: formatMoney(runTotals.deductions, selectedRun.currency) },
                      { label: "Total net", value: formatMoney(runTotals.net, selectedRun.currency) },
                    ].map((stat) => (
                      <Card key={stat.label} className="p-4">
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                        <p className="text-lg font-semibold tabular-nums text-foreground mt-1">{stat.value}</p>
                      </Card>
                    ))}
                  </div>
                )}

                {selectedRun.status !== "draft" && !runLoading && !runError && (
                  <Card className="space-y-4 p-4">
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                      <h3 className="text-sm font-semibold">Employee payments</h3>
                      <p className="text-sm" role="status"><strong>{paidCount}</strong> paid · <strong>{pendingCount}</strong> not yet paid{reviewCount > 0 && <> · <strong>{reviewCount}</strong> needs review</>}</p>
                      <p className="text-xs text-muted-foreground">{isDemo ? "Demo records only. No money is transferred." : "Record salary payments made outside FlowSync. No money is transferred here."}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
                      <Input aria-label="Find employee in this run" placeholder="Find employee in this run" value={employeeSearch}
                        onChange={(e) => { setEmployeeSearch(e.target.value); setEmployeePage(1); }} />
                      <Select value={paymentFilter} onValueChange={(value) => { setPaymentFilter(value); setEmployeePage(1); }}>
                        <SelectTrigger aria-label="Filter payment status"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All payment statuses</SelectItem>
                          <SelectItem value="unpaid">Not yet paid</SelectItem>
                          <SelectItem value="paid">Paid</SelectItem>
                          <SelectItem value="review">Needs review</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </Card>
                )}

                {runLoading ? (
                  <Card className="p-5 space-y-3">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </Card>
                ) : runError ? (
                  <Card className="space-y-3 p-4">
                    <p role="alert" className="text-sm text-destructive">Could not load this run: {runError}</p>
                    <Button variant="outline" size="sm" onClick={() => fetchRunDetail(selectedRun)}>Retry</Button>
                  </Card>
                ) : runItems.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">
                    No items in this run. Items are created from active pay profiles when the draft is made.
                  </Card>
                ) : pageEmployees.length === 0 ? (
                  <Card className="p-6 text-center text-sm text-muted-foreground">
                    No employees match the current filters.
                  </Card>
                ) : selectedRun.status !== "draft" ? (
                  <Card className="overflow-hidden">
                    <table aria-label="Employee payment records" className="w-full table-fixed text-sm">
                      <thead className="border-b border-border text-left text-xs text-muted-foreground">
                        <tr>
                          <th scope="col" className="w-[64%] px-3 py-3 sm:w-[42%] sm:px-4">Employee / payment status</th>
                          <th scope="col" className="px-3 py-3 text-right sm:px-4">Net salary</th>
                          <th scope="col" className="hidden w-[32%] px-4 py-3 text-right sm:table-cell">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageEmployees.map(item => {
                          const payment = employeePayments.get(item.id)!;
                          const name = item.user_name ?? "Employee";
                          const action = payment.canFinish ? "Finish payment record"
                            : payment.status === "unpaid" && selectedRun.status === "finalised" ? "Record payment" : null;
                          const actions = (
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                              {action && <Button variant={payment.canFinish ? "outline" : "default"} size="sm"
                                className="h-auto min-h-8 whitespace-normal py-1"
                                aria-label={`${action} for ${name}`} disabled={runBusy}
                                onClick={() => openEmployeePayment(item)}>{action}</Button>}
                              {payment.slip && <Button size="icon" variant="ghost"
                                className="h-8 w-8" aria-label={`View payslip for ${name}`}
                                onClick={() => setViewPayslip(payment.slip!)}><Eye className="h-4 w-4" /></Button>}
                            </div>
                          );
                          return (
                            <tr key={item.id} className="border-b border-border/50 align-top last:border-0">
                              <th scope="row" className="space-y-1 px-3 py-3 text-left font-normal sm:px-4">
                                <p className="break-words font-semibold text-foreground">{name}</p>
                                {payment.status === "paid" ? <PayrollStatusChip status="paid" />
                                  : <Badge variant="outline" className={payment.status === "review" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}>
                                      {payment.status === "review" ? "Needs review" : "Not yet paid"}
                                    </Badge>}
                                {payment.status === "paid" && payment.slip && <>
                                  <p className="text-xs text-muted-foreground">{[item.payment_method, item.paid_at ? formatPayrollDate(item.paid_at) : null].filter(Boolean).join(" · ")}</p>
                                  <p className="text-xs text-muted-foreground">{payslipEmailStatus(payment.slip)}</p>
                                </>}
                                {payment.status === "review" && <p className="text-xs text-muted-foreground">
                                  {payment.canFinish ? "Payment is recorded. The payslip still needs updating." : "Confirm the matching item and payslip before recording payment."}
                                </p>}
                                <details className="text-xs text-muted-foreground">
                                  <summary className="cursor-pointer">Pay breakdown</summary>
                                  <dl className="mt-1 space-y-0.5">
                                    {[["Basic", item.basic_salary], ["Earnings", item.earnings_total], [`Unpaid leave deduction (${formatHours(item.unpaid_leave_days)}d)`, item.unpaid_leave_deduction], [`Overtime (${formatHours(item.overtime_hours)}h)`, item.overtime_pay], ["Gross", item.gross], ["Deductions", item.total_deductions]].map(([label, amount]) => (
                                      <div key={label} className="flex flex-wrap justify-between gap-x-2"><dt>{label}</dt><dd>{formatMoney(Number(amount), item.currency)}</dd></div>
                                    ))}
                                  </dl>
                                </details>
                                <div className="pt-1 sm:hidden">{actions}</div>
                              </th>
                              <td className="break-words px-3 py-3 text-right font-semibold tabular-nums sm:px-4">{formatMoney(item.net, item.currency)}</td>
                              <td className="hidden px-4 py-3 sm:table-cell">{actions}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                ) : (
                  <Card className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="px-4 py-3 font-medium">Employee</th>
                          <th className="px-4 py-3 font-medium text-right">Basic</th>
                          <th className="px-4 py-3 font-medium text-right">Earnings</th>
                          <th className="px-4 py-3 font-medium text-right">Unpaid leave</th>
                          <th className="px-4 py-3 font-medium text-right">Overtime</th>
                          <th className="px-4 py-3 font-medium text-right">Gross</th>
                          <th className="px-4 py-3 font-medium text-right">Deductions</th>
                          <th className="px-4 py-3 font-medium text-right">Net</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageEmployees.map((item) => {
                          return (
                            <tr key={item.id} className="border-b border-border/50 last:border-0">
                              <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                                {item.user_name ?? "Employee"}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(item.basic_salary, item.currency)}</td>
                              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(item.earnings_total, item.currency)}</td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {item.unpaid_leave_days > 0
                                  ? `${formatHours(item.unpaid_leave_days)}d · −${formatMoney(item.unpaid_leave_deduction, item.currency)}`
                                  : "—"}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {item.overtime_hours > 0
                                  ? `${formatHours(item.overtime_hours)}h · ${formatMoney(item.overtime_pay, item.currency)}`
                                  : "—"}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(item.gross, item.currency)}</td>
                              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(item.total_deductions, item.currency)}</td>
                              <td className="px-4 py-3 text-right tabular-nums font-semibold text-foreground">{formatMoney(item.net, item.currency)}</td>
                              <td className="px-4 py-3"><PayrollStatusChip status="draft" /></td>
                              <td className="px-4 py-3 text-right">
                                <Button size="sm" variant="outline" onClick={() => setAdjustItem(item)}>Adjust</Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                )}

                {!runLoading && !runError && pageCount > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>Showing {pageStart + 1}–{Math.min(pageStart + PAYROLL_PAGE_SIZE, visibleEmployees.length)} of {visibleEmployees.length}</span>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setEmployeePage(currentPage - 1)}>Previous</Button>
                      <Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setEmployeePage(currentPage + 1)}>Next</Button>
                    </div>
                  </div>
                )}

                {selectedRun.status_history?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                      <History className="w-4 h-4" /> History
                    </h3>
                    <div className="space-y-2">
                      {selectedRun.status_history.map((h, i) => (
                        <div
                          key={i}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-sm"
                        >
                          <PayrollStatusChip status={h.status} />
                          <span className="text-foreground">{h.by_name ?? "Someone"}</span>
                          <span className="text-muted-foreground">{formatPayrollDate(h.at)}</span>
                          {h.note && <span className="text-muted-foreground">— {h.note}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── Advances ─────────────────────────────────────────────── */}
          <TabsContent value="advances" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Advances</h2>
              <Button size="sm" onClick={() => setAdvanceOpen(true)}>
                <Plus className="w-4 h-4 mr-2" /> Record advance
              </Button>
            </div>
            {advances.length === 0 ? (
              <Card className="p-8 text-center text-muted-foreground">No advances recorded yet.</Card>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium text-right">Amount</th>
                      <th className="px-4 py-3 font-medium text-right">Recovered</th>
                      <th className="px-4 py-3 font-medium text-right">Outstanding</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.map((adv) => (
                      <tr key={adv.id} className="border-b border-border/50 last:border-0">
                        <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                          {adv.user_name ?? teamMembers.find((m) => m.id === adv.user_id)?.name ?? "Employee"}
                          {adv.reason && <span className="block text-xs font-normal text-muted-foreground">{adv.reason}</span>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMoney(adv.amount, adv.currency)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMoney(adv.recovered_amount, adv.currency)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-foreground">{formatMoney(adv.outstanding ?? adv.amount - adv.recovered_amount, adv.currency)}</td>
                        <td className="px-4 py-3">
                          <PayrollStatusChip status={adv.status} />
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatPayrollDate(adv.requested_at)}</td>
                        <td className="px-4 py-3">
                          {adv.status === "recorded" && (
                            <div className="flex items-center justify-end gap-1">
                              <Button size="sm" variant="outline" onClick={() => setRecoveryTarget(adv)}>
                                Record recovery
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setCancelAdvanceTarget(adv)}
                              >
                                Cancel
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </TabsContent>

          {/* ── My Payslips ──────────────────────────────────────────── */}
          <TabsContent value="mine" className="space-y-4">
            <MyPayslips payslips={myPayslips} onView={setViewPayslip} />
          </TabsContent>
        </Tabs>
      )}

      {/* ── Dialogs ──────────────────────────────────────────────────── */}
      {profileTarget && (
        <PayProfileDialog
          template={salaryTemplate}
          open={!!profileTarget}
          onOpenChange={(o) => { if (!o) { setProfileTarget(null); setSalaryTemplate(null); } }}
          workspaceId={workspaceId ?? ""}
          member={profileTarget.member}
          profile={profileTarget.profile}
          copySources={profiles.filter((p) => p.user_id !== profileTarget.member.id)}
          onSaved={fetchAll}
        />
      )}

      <PayslipDialog payslip={viewPayslip ?? linkedSlip ?? null} onClose={dismissPayslip} workspaceName={workspaceName} />

      {/* New run */}
      <Dialog open={newRunOpen} onOpenChange={setNewRunOpen}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" onCloseAutoFocus={(event) => {
          if (!focusAfterRunDialog.current) return;
          focusAfterRunDialog.current = false;
          event.preventDefault();
          profileHeadingRef.current?.focus();
        }}>
          <DialogHeader>
            <DialogTitle>New payroll run</DialogTitle>
            <DialogDescription>
              A draft is assembled from active pay profiles, approved unpaid leave and — when enabled — overtime.
            </DialogDescription>
          </DialogHeader>
          <section aria-label="Add an employee" className="space-y-2 rounded-lg border border-border p-3">
            <h3 className="text-sm font-semibold text-foreground">Need to add an employee?</h3>
            <p className="text-xs text-muted-foreground">Set up pay for an active teammate, or invite someone new in Team Directory first. This won’t add them to an existing payroll run.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={openEmployeePaySetup} disabled={creatingRun}>Set up employee pay</Button>
              {creatingRun ? (
                <Button variant="ghost" size="sm" disabled>Open Team Directory</Button>
              ) : (
                <Button asChild variant="ghost" size="sm"><Link to="/settings?tab=team">Open Team Directory</Link></Button>
              )}
            </div>
          </section>
          <div className="grid gap-4 py-2">
            {latestClosedRun && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Use overtime settings from {latestClosedRun.period_label}. Pay and hours use the new month’s records.</p>
                <Button variant="outline" size="sm" onClick={() => {
                  setOvertimeEnabled(latestClosedRun.overtime_enabled);
                  setOvertimeMultiplier(String(latestClosedRun.overtime_multiplier));
                }}>Use last run’s settings</Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="payroll-run-month">Month</Label>
                <Select value={String(runMonth)} onValueChange={(v) => setRunMonth(Number(v))}>
                  <SelectTrigger id="payroll-run-month">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTH_NAMES.map((name, i) => (
                      <SelectItem key={name} value={String(i + 1)}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="payroll-run-year">Year</Label>
                <Select value={String(runYear)} onValueChange={(v) => setRunYear(Number(v))}>
                  <SelectTrigger id="payroll-run-year">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
              <Label htmlFor="run-overtime" className="cursor-pointer">
                Include overtime
              </Label>
              <Switch id="run-overtime" checked={overtimeEnabled} onCheckedChange={setOvertimeEnabled} />
            </div>
            {overtimeEnabled && (
              <div className="grid gap-2">
                <Label htmlFor="payroll-overtime-multiplier">Overtime multiplier</Label>
                <Input
                  id="payroll-overtime-multiplier"
                  type="number"
                  min="0"
                  step="0.1"
                  value={overtimeMultiplier}
                  onChange={(e) => setOvertimeMultiplier(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Overtime = tracked hours beyond 8 × working days in the period, from Time Tracker entries.
                </p>
              </div>
            )}
          </div>
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <span>{draftIssue ?? `${eligibleProfiles.length} eligible employee${eligibleProfiles.length === 1 ? "" : "s"} · ${eligibleProfiles[0].currency}`}</span>
            {existingDraftPeriod ? <Button variant="outline" size="sm" onClick={() => {
              setNewRunOpen(false);
              openRun(existingDraftPeriod);
            }}>Open existing run</Button> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewRunOpen(false)} disabled={creatingRun}>
              Cancel
            </Button>
            <Button onClick={createRun} disabled={creatingRun || !!draftIssue}>
              {creatingRun ? "Creating…" : "Create draft run"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Adjust one-off lines */}
      {adjustItem && selectedRun && (
        <AdjustItemDialog
          item={adjustItem}
          onClose={() => setAdjustItem(null)}
          onSaved={async () => {
            setAdjustItem(null);
            await refreshRun();
          }}
        />
      )}

      {/* Mark item paid */}
      <Dialog open={!!markPaidItem} onOpenChange={(o) => { if (!o && !runBusy) setMarkPaidItem(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{finishingEmployeePayment ? "Finish payment record" : "Record employee payment"}</DialogTitle>
            <DialogDescription>
              {markPaidItem?.user_name ?? "Employee"} · Net{" "}
              {markPaidItem ? formatMoney(markPaidItem.net, markPaidItem.currency) : ""}. {finishingEmployeePayment ? "This updates the payslip using the existing payment details." : "Record the payment only after it has been made."} This does not transfer money.
              {isDemo && " Demo data only."}
            </DialogDescription>
          </DialogHeader>
          {!finishingEmployeePayment && <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="employee-pay-method">Payment method</Label>
              <Select value={payMethod} onValueChange={setPayMethod}>
                <SelectTrigger id="employee-pay-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="payroll-payment-reference">Reference (optional)</Label>
              <Input
                id="payroll-payment-reference"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder={isDemo ? "e.g. SAMPLE-01" : "e.g. transaction reference"}
                maxLength={100}
              />
            </div>
          </div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarkPaidItem(null)} disabled={runBusy}>
              Cancel
            </Button>
            <Button onClick={submitMarkPaid} disabled={runBusy}>
              {runBusy ? "Saving…" : finishingEmployeePayment ? "Finish payment record" : "Save payment record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mark all paid */}
      <Dialog open={markAllPaidOpen} onOpenChange={setMarkAllPaidOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{needsPaymentSync ? "Finish payment record" : "Mark all paid"}</DialogTitle>
            <DialogDescription>
              {needsPaymentSync
                ? "Sync payslips with their existing payment records and close the run. This does not record new payments or transfer money."
                : `Record ${pendingCount} outstanding ${pendingCount === 1 ? "payment" : "payments"} for ${selectedRun?.period_label} with this method. This does not transfer money.`}
            </DialogDescription>
          </DialogHeader>
          {!needsPaymentSync && <div className="grid gap-2 py-2">
            <Label htmlFor="payroll-all-payment-method">Payment method</Label>
            <Select value={allPayMethod} onValueChange={setAllPayMethod}>
              <SelectTrigger id="payroll-all-payment-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarkAllPaidOpen(false)} disabled={runBusy}>
              Cancel
            </Button>
            <Button onClick={submitMarkAllPaid} disabled={runBusy}>
              {runBusy ? "Saving…" : needsPaymentSync ? "Finish payment record" : "Mark all paid"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Finalise confirm */}
      <AlertDialog open={finaliseOpen} onOpenChange={setFinaliseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finalise {selectedRun?.period_label}?</AlertDialogTitle>
            <AlertDialogDescription>
              This locks the run and generates a payslip for every employee in it. A finalised run cannot be edited
              afterwards — corrections go into the next run as adjustments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={runBusy}>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={finaliseRun} disabled={runBusy}>
              Finalise run
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete draft confirm */}
      <AlertDialog open={deleteDraftOpen} onOpenChange={setDeleteDraftOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete draft for {selectedRun?.period_label}?</AlertDialogTitle>
            <AlertDialogDescription>
              The draft run and its items will be removed. Finalised runs can never be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={runBusy}>Keep draft</AlertDialogCancel>
            <AlertDialogAction onClick={deleteDraft} disabled={runBusy}>
              Delete draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Record advance */}
      <Dialog open={advanceOpen} onOpenChange={setAdvanceOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record advance</DialogTitle>
            <DialogDescription>Record an advance already paid to the employee and recovered from later payroll runs.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="advance-member">Team member</Label>
              <Select value={advMemberId} onValueChange={setAdvMemberId}>
                <SelectTrigger id="advance-member">
                  <SelectValue placeholder="Pick a member" />
                </SelectTrigger>
                <SelectContent>
                  {teamMembers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="advance-amount">Amount</Label>
                <Input
                  id="advance-amount"
                  type="number"
                  min="0"
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  placeholder="e.g. 20000"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="advance-date">Date</Label>
                <Input id="advance-date" type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="advance-reason">Reason (optional)</Label>
              <Input id="advance-reason" value={advReason} onChange={(e) => setAdvReason(e.target.value)} placeholder="Why is this advance given?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdvanceOpen(false)} disabled={advSaving}>
              Cancel
            </Button>
            <Button onClick={createAdvance} disabled={advSaving}>
              {advSaving ? "Saving…" : "Record advance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record recovery */}
      <Dialog open={!!recoveryTarget} onOpenChange={(o) => !o && setRecoveryTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record recovery</DialogTitle>
            <DialogDescription>
              {recoveryTarget?.user_name ?? "Employee"} · Outstanding{" "}
              {recoveryTarget
                ? formatMoney(recoveryTarget.outstanding ?? recoveryTarget.amount - recoveryTarget.recovered_amount, recoveryTarget.currency)
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            <Label htmlFor="advance-recovery-amount">Recovered amount</Label>
            <Input
              id="advance-recovery-amount"
              type="number"
              min="0"
              value={recoveryAmount}
              onChange={(e) => setRecoveryAmount(e.target.value)}
              placeholder="e.g. 5000"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecoveryTarget(null)} disabled={advSaving}>
              Cancel
            </Button>
            <Button onClick={submitRecovery} disabled={advSaving}>
              {advSaving ? "Saving…" : "Record recovery"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel advance confirm */}
      <AlertDialog open={!!cancelAdvanceTarget} onOpenChange={(o) => !o && setCancelAdvanceTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this advance?</AlertDialogTitle>
            <AlertDialogDescription>
              The advance for {cancelAdvanceTarget?.user_name ?? "this employee"} (
              {cancelAdvanceTarget ? formatMoney(cancelAdvanceTarget.amount, cancelAdvanceTarget.currency) : ""})
              will be marked cancelled. Recorded recoveries stay in the ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep advance</AlertDialogCancel>
            <AlertDialogAction onClick={cancelAdvance}>Cancel advance</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Payslip dialog (shared) ──────────────────────────────────────────────────

function PayslipDialog({
  payslip,
  onClose,
  workspaceName,
}: {
  payslip: Payslip | null;
  onClose: () => void;
  workspaceName?: string;
}) {
  return (
    <Dialog open={!!payslip} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl print:border-none print:shadow-none">
        <DialogHeader className="print:hidden">
          <DialogTitle>Payslip</DialogTitle>
          <DialogDescription>{payslip?.period_label}</DialogDescription>
        </DialogHeader>
        {payslip && <PayslipView payslip={payslip} workspaceName={workspaceName ?? payslip.workspace_name} />}
        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="w-4 h-4 mr-2" /> Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── One-off adjustment editor (draft runs only) ──────────────────────────────

interface DraftOneOff {
  name: string;
  kind: "earning" | "deduction";
  amount: string;
}

function AdjustItemDialog({
  item,
  onClose,
  onSaved,
}: {
  item: PayrollItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [oneOffs, setOneOffs] = useState<DraftOneOff[]>(() => [
    ...(item.earnings ?? [])
      .filter((l) => l.source === "one_off")
      .map((l) => ({ name: l.name, kind: "earning" as const, amount: String(l.amount) })),
    ...(item.deductions ?? [])
      .filter((l) => l.source === "one_off")
      .map((l) => ({ name: l.name, kind: "deduction" as const, amount: String(l.amount) })),
  ]);
  const [saving, setSaving] = useState(false);

  const structureEarnings = (item.earnings ?? []).filter((l) => l.source !== "one_off");
  const structureDeductions = (item.deductions ?? []).filter((l) => l.source !== "one_off");

  const save = async () => {
    for (const o of oneOffs) {
      if (!o.name.trim() || o.amount === "" || Number.isNaN(Number(o.amount))) {
        toast.error("Every one-off line needs a name and an amount.");
        return;
      }
    }
    const toLine = (o: DraftOneOff): PayrollItemLine => ({
      name: o.name.trim(),
      kind: o.kind,
      type: "fixed",
      amount: Number(o.amount),
      computed_amount: Number(o.amount),
      source: "one_off",
    });
    setSaving(true);
    try {
      await db.payroll.runs.updateItemLines(item.id, {
        earnings: [...structureEarnings, ...oneOffs.filter((o) => o.kind === "earning").map(toLine)],
        deductions: [...structureDeductions, ...oneOffs.filter((o) => o.kind === "deduction").map(toLine)],
      });
      toast.success("Adjustments saved — totals recalculated");
      onSaved();
    } catch (err) {
      toast.error("Could not save adjustments: " + errMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const renderStructure = (title: string, lines: PayrollItemLine[]) => (
    <div>
      <h3 className="text-sm font-semibold text-foreground mb-1.5">{title} (from salary structure)</h3>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : (
        <div className="space-y-1">
          {lines.map((l, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-x-2 text-sm rounded-lg bg-secondary/50 px-3 py-1.5">
              <span className="min-w-0 break-words text-foreground">{l.name}</span>
              <span className="tabular-nums text-foreground">{formatMoney(l.computed_amount, item.currency)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adjust — {item.user_name ?? "Employee"}</DialogTitle>
          <DialogDescription>
            One-off additions and deductions for this run only. Salary-structure lines are read-only here.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 py-2">
          {renderStructure("Earnings", structureEarnings)}
          {renderStructure("Deductions", structureDeductions)}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">One-off lines</h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOneOffs((p) => [...p, { name: "", kind: "earning", amount: "" }])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Earning
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOneOffs((p) => [...p, { name: "", kind: "deduction", amount: "" }])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Deduction
                </Button>
              </div>
            </div>
            {oneOffs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one-off lines — add a bonus, arrears or a penalty.</p>
            ) : (
              oneOffs.map((o, idx) => (
                <div key={idx} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-[minmax(0,1fr)_5rem_6rem_2.25rem]">
                  <Input
                    className="col-span-3 min-w-0 sm:col-span-1"
                    value={o.name}
                    onChange={(e) =>
                      setOneOffs((p) => p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                    }
                    placeholder={o.kind === "earning" ? "e.g. Performance bonus" : "e.g. Advance recovery"}
                    aria-label="One-off line name"
                  />
                  <span
                    className={`text-xs font-medium px-2 py-1 rounded-full text-center ${
                      o.kind === "earning"
                        ? "bg-primary/10 text-primary"
                        : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {o.kind === "earning" ? "Earning" : "Deduction"}
                  </span>
                  <Input
                    className="min-w-0"
                    type="number"
                    min="0"
                    value={o.amount}
                    onChange={(e) =>
                      setOneOffs((p) => p.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))
                    }
                    placeholder="0"
                    aria-label="One-off line amount"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setOneOffs((p) => p.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${o.name || "line"}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save adjustments"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


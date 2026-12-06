import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { AlertTriangle, CalendarOff, Check, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { toast } from "sonner";
import type { LeaveBalanceSummary, LeaveRequest, LeaveType } from "@/lib/database.types";
import LeaveBalanceCard from "@/components/leave/LeaveBalanceCard";
import LeaveRequestRow from "@/components/leave/LeaveRequestRow";
import ApplyLeaveDialog from "@/components/leave/ApplyLeaveDialog";
import { LEAVE_COLORS, LEAVE_COLOR_KEYS, errMessage, type ReminderColorKey } from "@/components/leave/leaveUtils";
import { canActOnLeaveRequest, leaveApprovalText } from "@/components/leave/leaveApprovalFlow";
import { linkedLeaveRequest, parseLeaveRequestHandoff } from "@/lib/leaveRequestHandoff";
import { resolveReminderColorKey } from "@/components/reminders/reminderUtils";

const ADMIN_ROLES = ["Super Admin", "Owner", "Admin"];
const APPROVER_ROLES = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead"];
const TEAM_ROLES = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead"];

interface BalanceAdjustment {
  id: string;
  leave_type_id: string;
  type_name?: string | null;
  year: number;
  adjustment_days: number;
  note?: string | null;
  created_at?: string | null;
}

export default function Leave() {
  const workspace = useWorkspace();
  const viewKey = JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole]);
  return <LeaveWorkspace key={viewKey} {...workspace} />;
}

function LeaveWorkspace({ activeWorkspace, userProfile, userRole, teamMembers }: ReturnType<typeof useWorkspace>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const myId = userProfile?.id;
  const workspaceId = activeWorkspace?.id;
  const isAdmin = ADMIN_ROLES.includes(userRole);
  const canApproveRole = APPROVER_ROLES.includes(userRole);
  const canSeeTeam = TEAM_ROLES.includes(userRole);

  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1];

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [myBalances, setMyBalances] = useState<LeaveBalanceSummary[]>([]);
  const [myRequests, setMyRequests] = useState<LeaveRequest[]>([]);
  const [allRequests, setAllRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const [applyOpen, setApplyOpen] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Decision dialog
  const [decision, setDecision] = useState<{ request: LeaveRequest; action: "approved" | "rejected" } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [deciding, setDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  // Team tab
  const [teamMemberFilter, setTeamMemberFilter] = useState("all");
  const [teamStatusFilter, setTeamStatusFilter] = useState("all");
  const [teamTypeFilter, setTeamTypeFilter] = useState("all");
  const [balanceMemberId, setBalanceMemberId] = useState("");
  const [memberBalances, setMemberBalances] = useState<LeaveBalanceSummary[]>([]);
  const [memberBalancesLoading, setMemberBalancesLoading] = useState(false);

  // Policies tab
  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [editingType, setEditingType] = useState<LeaveType | null>(null);
  const [typeForm, setTypeForm] = useState({
    name: "",
    noCap: false,
    entitlement: "",
    paid: true,
    requiresAttachment: false,
    carryOver: "",
    colorKey: "primary" as ReminderColorKey,
    isActive: true,
  });
  const [typeSaving, setTypeSaving] = useState(false);
  const [deleteTypeTarget, setDeleteTypeTarget] = useState<LeaveType | null>(null);

  const [adjMemberId, setAdjMemberId] = useState("");
  const [adjTypeId, setAdjTypeId] = useState("");
  const [adjYear, setAdjYear] = useState(currentYear);
  const [adjDays, setAdjDays] = useState("");
  const [adjNote, setAdjNote] = useState("");
  const [adjSaving, setAdjSaving] = useState(false);
  const [adjList, setAdjList] = useState<BalanceAdjustment[]>([]);

  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const colorOf = useCallback(
    (typeId: string) => typeById.get(typeId)?.color ?? null,
    [typeById]
  );

  const fetchAll = useCallback(async () => {
    if (!workspaceId || !myId) return;
    setLoading(true);
    setLoadError(null);
    setQueueNotice(null);
    try {
      if (isAdmin) {
        // Idempotent: seeds the default leave types as real rows.
        await db.leaveTypes.ensureDefaults(workspaceId, myId);
      }
      const [typeData, balanceData, myReqData] = await Promise.all([
        db.leaveTypes.list(workspaceId),
        db.leaveBalances.forUser(workspaceId, myId, year),
        db.leaveRequests.list(workspaceId, { userId: myId }),
      ]);
      setTypes((typeData ?? []) as LeaveType[]);
      setMyBalances((balanceData ?? []) as LeaveBalanceSummary[]);
      setMyRequests((myReqData ?? []) as LeaveRequest[]);

      // Reading your assigned queue does not require access to the whole
      // workspace’s private requests. Team/owner visibility is separate.
      setAllRequests([]);
      if (isAdmin) {
        try {
          setAllRequests(await db.leaveRequests.list(workspaceId));
          return;
        } catch {
          setQueueNotice("The workspace-wide queue is unavailable. You can still review requests assigned to you if they load below.");
        }
      }
      const [assigned, approved] = await Promise.allSettled([
        db.leaveRequests.list(workspaceId, { approverId: myId }),
        canSeeTeam && !isAdmin
          ? db.leaveRequests.list(workspaceId, { status: "approved" })
          : Promise.resolve([]),
      ]);
      const rows = new Map<string, LeaveRequest>();
      if (approved.status === "fulfilled") {
        for (const request of approved.value) {
          rows.set(request.id, request.user_id === myId || request.approver_id === myId ? request : {
            ...request, reason: null, decision_note: null, attachment_name: null, attachment_path: null,
          });
        }
      }
      if (assigned.status === "fulfilled") {
        for (const request of assigned.value) rows.set(request.id, request);
      }
      if (assigned.status === "rejected" || approved.status === "rejected") {
        setQueueNotice("Some requests could not be loaded. Your own requests are still available in My Leave.");
      }
      setAllRequests([...rows.values()]);
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load leave: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, myId, year, isAdmin, canSeeTeam]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ── Approvals derivation ──────────────────────────────────────────────
  const pendingForMe = useMemo(
    () =>
      allRequests.filter((request) => canActOnLeaveRequest(request, myId, isAdmin)),
    [allRequests, myId, isAdmin]
  );
  const canSeeApprovals = canApproveRole || allRequests.some((r) => r.approver_id === myId && r.user_id !== myId);
  const tab = searchParams.get("tab");
  const activeTab = tab === "approvals" && canSeeApprovals ? "approvals"
    : tab === "team" && canSeeTeam ? "team"
    : tab === "policies" && isAdmin ? "policies" : "my";
  const selectTab = (nextTab: string) => setSearchParams((previous) => {
    const next = new URLSearchParams(previous);
    if (nextTab === "my") next.delete("tab");
    else next.set("tab", nextTab);
    return next;
  });
  const hasExactRequest = searchParams.has("request");
  const requestTarget = hasExactRequest ? parseLeaveRequestHandoff(`/leave?${searchParams.toString()}`) : null;
  const focusedRequest = linkedLeaveRequest(requestTarget, {
    workspaceId, actorId: myId, canReview: canSeeApprovals, isAdmin,
  }, myRequests, allRequests);
  const decisionLink = requestTarget?.tab === "approvals";
  const canDecideFocused = Boolean(decisionLink && focusedRequest && canActOnLeaveRequest(focusedRequest, myId, isAdmin));
  const linkedHeading = useRef<HTMLHeadingElement>(null);
  const requestLinkQuery = hasExactRequest ? searchParams.toString() : "";
  useEffect(() => {
    if (requestLinkQuery && !loading && !loadError) linkedHeading.current?.focus();
  }, [requestLinkQuery, loading, loadError]);
  const exitRequest = () => {
    setSearchParams(focusedRequest && decisionLink ? { tab: "approvals" } : {});
  };
  const recentlyDecided = useMemo(
    () =>
      allRequests
        .filter((r) => r.user_id !== myId && r.status !== "pending" && r.status !== "cancelled")
        .filter((r) => isAdmin || r.decided_by === myId)
        .sort((a, b) => (b.decided_at ?? "").localeCompare(a.decided_at ?? ""))
        .slice(0, 10),
    [allRequests, isAdmin, myId]
  );

  // ── Team balances / adjustments ───────────────────────────────────────
  useEffect(() => {
    if (!workspaceId || !balanceMemberId) {
      setMemberBalances([]);
      return;
    }
    let cancelled = false;
    setMemberBalancesLoading(true);
    db.leaveBalances
      .forUser(workspaceId, balanceMemberId, year)
      .then((data) => {
        if (!cancelled) setMemberBalances((data ?? []) as LeaveBalanceSummary[]);
      })
      .catch((err) => {
        if (!cancelled) toast.error("Failed to load balances: " + errMessage(err));
      })
      .finally(() => {
        if (!cancelled) setMemberBalancesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, balanceMemberId, year]);

  const fetchAdjustments = useCallback(async () => {
    if (!workspaceId || !adjMemberId) {
      setAdjList([]);
      return;
    }
    try {
      const data = await db.leaveBalances.adjustments(workspaceId, adjMemberId, adjYear);
      setAdjList((data ?? []) as BalanceAdjustment[]);
    } catch (err) {
      toast.error("Failed to load adjustments: " + errMessage(err));
    }
  }, [workspaceId, adjMemberId, adjYear]);

  useEffect(() => {
    fetchAdjustments();
  }, [fetchAdjustments]);

  // ── Actions ───────────────────────────────────────────────────────────
  const refreshRequestBalances = async (requestUserId: string) => {
    if (!workspaceId || !myId) return;
    const refresh: Promise<unknown>[] = [];
    if (requestUserId === myId) {
      refresh.push(db.leaveBalances.forUser(workspaceId, myId, year)
        .then((data) => setMyBalances((data ?? []) as LeaveBalanceSummary[])));
    }
    if (requestUserId === balanceMemberId) {
      refresh.push(db.leaveBalances.forUser(workspaceId, balanceMemberId, year)
        .then((data) => setMemberBalances((data ?? []) as LeaveBalanceSummary[])));
    }
    const results = await Promise.allSettled(refresh);
    if (results.some((result) => result.status === "rejected")) {
      toast.warning("Leave request updated, but the balance could not refresh. Reload to see the latest balance.");
    }
  };

  const handleCancel = async (req: LeaveRequest) => {
    if (!myId) return;
    setCancellingId(req.id);
    try {
      await db.leaveRequests.cancel(req.id, myId);
      setMyRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: "cancelled" as const } : r)));
      setAllRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: "cancelled" as const } : r)));
      await refreshRequestBalances(req.user_id);
      toast.success("Leave request cancelled");
    } catch (err) {
      toast.error("Could not cancel the request: " + errMessage(err));
    } finally {
      setCancellingId(null);
    }
  };

  const openDecision = (request: LeaveRequest, action: "approved" | "rejected") => {
    if (!canActOnLeaveRequest(request, myId, isAdmin)) return;
    setDecision({ request, action });
    setDecisionNote("");
    setDecisionError(null);
  };

  const submitDecision = async () => {
    if (!decision || !myId || !canActOnLeaveRequest(decision.request, myId, isAdmin)) return;
    if (decision.action === "rejected" && !decisionNote.trim()) {
      setDecisionError("A comment is required when rejecting a request.");
      return;
    }
    setDeciding(true);
    setDecisionError(null);
    try {
      await db.leaveRequests.decide(decision.request.id, decision.action, {
        note: decisionNote.trim() || undefined,
        decidedBy: myId,
      });
      const decidedAt = new Date().toISOString();
      const patch = (r: LeaveRequest): LeaveRequest =>
        r.id === decision.request.id
          ? {
              ...r,
              status: decision.action,
              decision_note: decisionNote.trim() || undefined,
              decided_by: myId,
              decided_at: decidedAt,
              approver_name: userProfile?.name,
            }
          : r;
      setAllRequests((prev) => prev.map(patch));
      setMyRequests((prev) => prev.map(patch));
      toast.success(decision.action === "approved" ? "Leave approved" : "Leave rejected");
      setDecision(null);
      await refreshRequestBalances(decision.request.user_id);
    } catch (err) {
      setDecisionError(errMessage(err));
    } finally {
      setDeciding(false);
    }
  };

  const openTypeDialog = (type?: LeaveType) => {
    if (type) {
      setEditingType(type);
      setTypeForm({
        name: type.name,
        noCap: type.entitlement_days === null || type.entitlement_days === undefined,
        entitlement: type.entitlement_days != null ? String(type.entitlement_days) : "",
        paid: type.paid,
        requiresAttachment: !!type.requires_attachment,
        carryOver: type.carry_over_days != null ? String(type.carry_over_days) : "",
        colorKey: resolveReminderColorKey(type.color),
        isActive: type.is_active !== false,
      });
    } else {
      setEditingType(null);
      setTypeForm({
        name: "",
        noCap: false,
        entitlement: "",
        paid: true,
        requiresAttachment: false,
        carryOver: "",
        colorKey: "primary",
        isActive: true,
      });
    }
    setTypeDialogOpen(true);
  };

  const saveType = async () => {
    if (!workspaceId) return;
    if (!typeForm.name.trim()) {
      toast.error("Leave type name is required");
      return;
    }
    if (!typeForm.noCap && (typeForm.entitlement === "" || Number.isNaN(Number(typeForm.entitlement)))) {
      toast.error("Enter entitlement days, or switch on 'No cap'.");
      return;
    }
    setTypeSaving(true);
    try {
      const payload = {
        workspace_id: workspaceId,
        name: typeForm.name.trim(),
        entitlement_days: typeForm.noCap ? null : Number(typeForm.entitlement),
        paid: typeForm.paid,
        requires_attachment: typeForm.requiresAttachment,
        carry_over_days: typeForm.carryOver === "" ? 0 : Number(typeForm.carryOver),
        color: typeForm.colorKey,
        is_active: typeForm.isActive,
      };
      if (editingType) {
        await db.leaveTypes.update(editingType.id, payload as any);
        setTypes((prev) => prev.map((t) => (t.id === editingType.id ? { ...t, ...payload } : t)));
        toast.success("Leave type updated");
      } else {
        const created = (await db.leaveTypes.create(payload as any)) as LeaveType | undefined;
        if (created?.id) setTypes((prev) => [...prev, created]);
        else await fetchAll();
        toast.success("Leave type created");
      }
      setTypeDialogOpen(false);
    } catch (err) {
      toast.error("Could not save the leave type: " + errMessage(err));
    } finally {
      setTypeSaving(false);
    }
  };

  const deleteType = async () => {
    if (!deleteTypeTarget) return;
    try {
      await db.leaveTypes.delete(deleteTypeTarget.id);
      setTypes((prev) => prev.filter((t) => t.id !== deleteTypeTarget.id));
      toast.success("Leave type deleted");
    } catch (err) {
      toast.error("Could not delete the leave type: " + errMessage(err));
    } finally {
      setDeleteTypeTarget(null);
    }
  };

  const submitAdjustment = async () => {
    if (!workspaceId || !myId) return;
    if (!adjMemberId || !adjTypeId) {
      toast.error("Pick a member and a leave type.");
      return;
    }
    const days = Number(adjDays);
    if (adjDays === "" || Number.isNaN(days) || days === 0) {
      toast.error("Enter a non-zero adjustment (use a negative number to deduct days).");
      return;
    }
    setAdjSaving(true);
    try {
      await db.leaveBalances.adjust(workspaceId, adjMemberId, adjTypeId, adjYear, days, adjNote.trim(), myId);
      toast.success("Balance adjustment saved");
      setAdjDays("");
      setAdjNote("");
      await fetchAdjustments();
      if (adjMemberId === myId) await fetchAll();
    } catch (err) {
      toast.error("Could not save the adjustment: " + errMessage(err));
    } finally {
      setAdjSaving(false);
    }
  };

  // ── Team tab derived list ─────────────────────────────────────────────
  const teamRequests = useMemo(
    () =>
      allRequests.filter((r) => {
        if (teamMemberFilter !== "all" && r.user_id !== teamMemberFilter) return false;
        if (teamStatusFilter !== "all" && r.status !== teamStatusFilter) return false;
        if (teamTypeFilter !== "all" && r.leave_type_id !== teamTypeFilter) return false;
        return true;
      }),
    [allRequests, teamMemberFilter, teamStatusFilter, teamTypeFilter]
  );

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load leave</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading leave data. Your data hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchAll}>Retry</Button>
      </div>
    );
  }

  const noTypes = !loading && types.length === 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Leave</h1>
          <p className="text-muted-foreground mt-1">Your balances, requests and approvals in one place.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger aria-label="Leave balance year" className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => setApplyOpen(true)} disabled={loading || noTypes}>
            <CalendarOff className="w-4 h-4 mr-2" /> Apply for leave
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <Card key={i} className="p-5 space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-20" />
                <Skeleton className="h-3 w-full" />
              </Card>
            ))}
          </div>
          <Card className="p-5 space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </Card>
        </div>
      ) : hasExactRequest ? (
        <section aria-labelledby="linked-leave-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="linked-leave-heading" tabIndex={-1} ref={linkedHeading} className="text-lg font-semibold text-foreground">
              {focusedRequest ? (decisionLink ? (canDecideFocused ? "Leave request to review" : "Leave review details") : "Your leave request") : "Leave request unavailable"}
            </h2>
            <Button type="button" variant="outline" size="sm" onClick={exitRequest}>
              {focusedRequest && decisionLink ? "Back to approvals" : "Back to leave"}
            </Button>
          </div>
          {focusedRequest ? (
            <LeaveRequestRow
              request={focusedRequest}
              colorKey={colorOf(focusedRequest.leave_type_id)}
              showRequester={decisionLink}
              approvalText={leaveApprovalText(focusedRequest, decisionLink ? myId : undefined)}
              onCancel={decisionLink ? undefined : () => handleCancel(focusedRequest)}
              cancelling={cancellingId === focusedRequest.id}
              onApprove={canDecideFocused ? () => openDecision(focusedRequest, "approved") : undefined}
              onReject={canDecideFocused ? () => openDecision(focusedRequest, "rejected") : undefined}
            />
          ) : (
            <Card className="p-6 text-sm text-muted-foreground">This link doesn’t open for your account in the current workspace.</Card>
          )}
        </section>
      ) : noTypes && !isAdmin ? (
        <Card className="p-12 text-center">
          <CalendarOff className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Leave types have not been set up yet — ask a workspace admin.</p>
        </Card>
      ) : (
        <Tabs value={activeTab} onValueChange={selectTab} className="space-y-4">
          <TabsList className="h-auto max-w-full flex-wrap gap-0.5">
            <TabsTrigger value="my">My Leave</TabsTrigger>
            {canSeeApprovals && (
              <TabsTrigger value="approvals">
                Approvals
                {pendingForMe.length > 0 && (
                  <span className="ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold">
                    {pendingForMe.length}
                  </span>
                )}
              </TabsTrigger>
            )}
            {canSeeTeam && <TabsTrigger value="team">Team</TabsTrigger>}
            {isAdmin && <TabsTrigger value="policies">Policies</TabsTrigger>}
          </TabsList>

          {queueNotice && (canApproveRole || canSeeTeam || activeTab === "approvals") && (
            <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground" role="status">{queueNotice}</p>
          )}

          {/* ── My Leave ─────────────────────────────────────────────── */}
          <TabsContent value="my" className="space-y-6">
            {tab === "approvals" && !canSeeApprovals && (
              <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">You don’t have any assigned reviews. Track your own requests under My Leave.</p>
            )}
            {pendingForMe.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => selectTab("approvals")}>
                Review {pendingForMe.length} pending {pendingForMe.length === 1 ? "request" : "requests"}
              </Button>
            )}
            {myBalances.length === 0 ? (
              <Card className="p-8 text-center text-muted-foreground">
                No leave balances for {year} yet.
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {myBalances.map((b) => (
                  <LeaveBalanceCard key={b.leave_type_id} summary={b} colorKey={colorOf(b.leave_type_id)} />
                ))}
              </div>
            )}

            <div>
              <h2 className="text-lg font-semibold text-foreground mb-3">My requests</h2>
              {myRequests.length === 0 ? (
                <Card className="p-8 text-center text-muted-foreground">
                  You haven&apos;t requested any leave yet. Use “Apply for leave” to submit your first request.
                </Card>
              ) : (
                <div className="space-y-2">
                  {myRequests.map((r) => (
                    <LeaveRequestRow
                      key={r.id}
                      request={r}
                      colorKey={colorOf(r.leave_type_id)}
                      approvalText={leaveApprovalText(r)}
                      onCancel={() => handleCancel(r)}
                      cancelling={cancellingId === r.id}
                    />
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          {/* ── Approvals ────────────────────────────────────────────── */}
          {canSeeApprovals && (
            <TabsContent value="approvals" className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Waiting for your decision</h2>
                <p className="mb-3 mt-1 text-sm text-muted-foreground">
                  {isAdmin
                    ? "Review your assigned requests or help with a colleague’s pending request as a workspace admin. You can’t approve your own leave."
                    : "Only requests assigned to you can be approved or rejected here."}
                </p>
                {pendingForMe.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">
                    No leave requests waiting for you.
                  </Card>
                ) : (
                  <div className="space-y-2">
                    {pendingForMe.map((r) => (
                      <LeaveRequestRow
                        key={r.id}
                        request={r}
                        colorKey={colorOf(r.leave_type_id)}
                        showRequester
                        approvalText={leaveApprovalText(r, myId)}
                        onApprove={() => openDecision(r, "approved")}
                        onReject={() => openDecision(r, "rejected")}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h2 className="text-lg font-semibold text-foreground mb-3">Recently decided</h2>
                {recentlyDecided.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">Nothing decided yet.</Card>
                ) : (
                  <div className="space-y-2">
                    {recentlyDecided.map((r) => (
                      <LeaveRequestRow key={r.id} request={r} colorKey={colorOf(r.leave_type_id)} showRequester />
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          )}

          {/* ── Team ─────────────────────────────────────────────────── */}
          {canSeeTeam && (
            <TabsContent value="team" className="space-y-6">
              {!isAdmin && <p className="text-sm text-muted-foreground">See approved team leave and requests assigned to you. Other members’ balances are managed by workspace admins.</p>}
              <Card className="p-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="grid gap-2">
                    <Label>Member</Label>
                    <Select value={teamMemberFilter} onValueChange={setTeamMemberFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="All members" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All members</SelectItem>
                        {teamMembers.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Status</Label>
                    <Select value={teamStatusFilter} onValueChange={setTeamStatusFilter}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="rejected">Rejected</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Leave type</Label>
                    <Select value={teamTypeFilter} onValueChange={setTeamTypeFilter}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All types</SelectItem>
                        {types.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </Card>

              {teamRequests.length === 0 ? (
                <Card className="p-8 text-center text-muted-foreground">No requests match these filters.</Card>
              ) : (
                <div className="space-y-2">
                  {teamRequests.map((r) => (
                    <LeaveRequestRow key={r.id} request={r} colorKey={colorOf(r.leave_type_id)} showRequester />
                  ))}
                </div>
              )}

              {isAdmin && <div>
                <h2 className="text-lg font-semibold text-foreground mb-3">Member balances</h2>
                <div className="max-w-xs mb-4">
                  <Select value={balanceMemberId} onValueChange={setBalanceMemberId}>
                    <SelectTrigger>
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
                {balanceMemberId &&
                  (memberBalancesLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {[0, 1].map((i) => (
                        <Card key={i} className="p-5 space-y-3">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-10 w-20" />
                        </Card>
                      ))}
                    </div>
                  ) : memberBalances.length === 0 ? (
                    <Card className="p-8 text-center text-muted-foreground">
                      No balances for this member in {year}.
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {memberBalances.map((b) => (
                        <LeaveBalanceCard key={b.leave_type_id} summary={b} colorKey={colorOf(b.leave_type_id)} />
                      ))}
                    </div>
                  ))}
              </div>}
            </TabsContent>
          )}

          {/* ── Policies ─────────────────────────────────────────────── */}
          {isAdmin && (
            <TabsContent value="policies" className="space-y-6">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-semibold text-foreground">Leave types</h2>
                  <Button size="sm" onClick={() => openTypeDialog()}>
                    <Plus className="w-4 h-4 mr-2" /> New leave type
                  </Button>
                </div>
                {types.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">
                    No leave types yet. Create the first one to let the team apply for leave.
                  </Card>
                ) : (
                  <div className="space-y-2">
                    {types.map((t) => {
                      const colors = LEAVE_COLORS[resolveReminderColorKey(t.color)];
                      return (
                        <div
                          key={t.id}
                          className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-border/50 bg-card"
                        >
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colors.swatch}`} aria-hidden />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm text-foreground">
                              {t.name}
                              {t.is_active === false && (
                                <span className="text-muted-foreground font-normal"> · Inactive</span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {t.entitlement_days == null ? "No cap" : `${t.entitlement_days} days`} ·{" "}
                              {t.paid ? "Paid" : "Unpaid"}
                              {t.carry_over_days ? ` · Carries over ${t.carry_over_days} days` : ""}
                              {t.requires_attachment ? " · Attachment required" : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button size="sm" variant="outline" onClick={() => openTypeDialog(t)}>
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleteTypeTarget(t)}
                              aria-label={`Delete ${t.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-lg font-semibold text-foreground mb-3">Balance adjustments</h2>
                <Card className="p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="grid gap-2">
                      <Label>Member</Label>
                      <Select value={adjMemberId} onValueChange={setAdjMemberId}>
                        <SelectTrigger>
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
                    <div className="grid gap-2">
                      <Label>Leave type</Label>
                      <Select value={adjTypeId} onValueChange={setAdjTypeId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Pick a type" />
                        </SelectTrigger>
                        <SelectContent>
                          {types.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label>Year</Label>
                      <Select value={String(adjYear)} onValueChange={(v) => setAdjYear(Number(v))}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {yearOptions.map((y) => (
                            <SelectItem key={y} value={String(y)}>
                              {y}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label>Adjustment days</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={adjDays}
                        onChange={(e) => setAdjDays(e.target.value)}
                        placeholder="e.g. 2 or -1"
                      />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Note (audit trail)</Label>
                    <Input
                      value={adjNote}
                      onChange={(e) => setAdjNote(e.target.value)}
                      placeholder="Why is this balance being adjusted?"
                    />
                  </div>
                  <Button onClick={submitAdjustment} disabled={adjSaving}>
                    {adjSaving ? "Saving…" : "Save adjustment"}
                  </Button>

                  {adjMemberId && (
                    <div className="border-t border-border/50 pt-4">
                      <h3 className="text-sm font-semibold text-foreground mb-2">
                        Adjustments for {teamMembers.find((m) => m.id === adjMemberId)?.name ?? "member"} · {adjYear}
                      </h3>
                      {adjList.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No adjustments recorded for this member.</p>
                      ) : (
                        <div className="space-y-2">
                          {adjList.map((a) => (
                            <div
                              key={a.id}
                              className="flex items-center justify-between gap-3 text-sm rounded-lg border border-border/50 px-3 py-2"
                            >
                              <span className="text-foreground">
                                {a.type_name ?? typeById.get(a.leave_type_id)?.name ?? "Leave"}
                                {a.note && <span className="text-muted-foreground"> — {a.note}</span>}
                              </span>
                              <span className={`font-medium tabular-nums ${a.adjustment_days < 0 ? "text-destructive" : "text-foreground"}`}>
                                {a.adjustment_days > 0 ? "+" : ""}
                                {a.adjustment_days} days
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </div>
            </TabsContent>
          )}
        </Tabs>
      )}

      <ApplyLeaveDialog
        open={applyOpen}
        onOpenChange={setApplyOpen}
        types={types}
        workspaceId={workspaceId ?? ""}
        userId={myId ?? ""}
        isAdmin={isAdmin}
        onCreated={fetchAll}
      />

      {/* Decision dialog */}
      <Dialog open={!!decision} onOpenChange={(o) => !o && setDecision(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{decision?.action === "approved" ? "Approve leave" : "Reject leave"}</DialogTitle>
            <DialogDescription>
              {decision?.request.user_name ? `${decision.request.user_name} · ` : ""}
              {decision?.request.type_name} · {decision?.request.days_count}{" "}
              {decision?.request.days_count === 1 ? "day" : "days"}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="grid gap-2">
              <Label htmlFor="leave-decision-note">
                Comment {decision?.action === "rejected" ? <span className="text-destructive">(required)</span> : "(optional)"}
              </Label>
              <Textarea
                id="leave-decision-note"
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={
                  decision?.action === "rejected" ? "Explain why this request can't be approved…" : "Add a note for the requester…"
                }
                className="h-20"
              />
            </div>
            {decisionError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-sm text-destructive">{decisionError}</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecision(null)} disabled={deciding}>
              Cancel
            </Button>
            <Button
              variant={decision?.action === "rejected" ? "destructive" : "default"}
              onClick={submitDecision}
              disabled={deciding}
            >
              <Check className="w-4 h-4 mr-2" />
              {deciding ? "Saving…" : decision?.action === "approved" ? "Approve" : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave type create/edit dialog */}
      <Dialog open={typeDialogOpen} onOpenChange={setTypeDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingType ? "Edit leave type" : "New leave type"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label>Name</Label>
              <Input
                value={typeForm.name}
                onChange={(e) => setTypeForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Annual Leave"
              />
            </div>
            <div className="grid grid-cols-2 gap-4 items-end">
              <div className="grid gap-2">
                <Label>Entitlement days / year</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  value={typeForm.entitlement}
                  disabled={typeForm.noCap}
                  onChange={(e) => setTypeForm((f) => ({ ...f, entitlement: e.target.value }))}
                  placeholder="25"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="lt-nocap" className="cursor-pointer">No cap</Label>
                <Switch
                  id="lt-nocap"
                  checked={typeForm.noCap}
                  onCheckedChange={(v) => setTypeForm((f) => ({ ...f, noCap: v }))}
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Carry-over days</Label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={typeForm.carryOver}
                onChange={(e) => setTypeForm((f) => ({ ...f, carryOver: e.target.value }))}
                placeholder="0"
              />
            </div>
            <div className="grid gap-2">
              <Label>Colour</Label>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Leave type colour">
                {LEAVE_COLOR_KEYS.map((key) => {
                  const selected = typeForm.colorKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      title={LEAVE_COLORS[key].label}
                      aria-label={LEAVE_COLORS[key].label}
                      onClick={() => setTypeForm((f) => ({ ...f, colorKey: key }))}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${LEAVE_COLORS[key].swatch} ${
                        selected ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : "opacity-70 hover:opacity-100"
                      }`}
                    >
                      {selected && <Check className="w-4 h-4 text-primary-foreground" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="lt-paid" className="cursor-pointer">Paid</Label>
                <Switch
                  id="lt-paid"
                  checked={typeForm.paid}
                  onCheckedChange={(v) => setTypeForm((f) => ({ ...f, paid: v }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="lt-attach" className="cursor-pointer">Attachment required</Label>
                <Switch
                  id="lt-attach"
                  checked={typeForm.requiresAttachment}
                  onCheckedChange={(v) => setTypeForm((f) => ({ ...f, requiresAttachment: v }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="lt-active" className="cursor-pointer">Active</Label>
                <Switch
                  id="lt-active"
                  checked={typeForm.isActive}
                  onCheckedChange={(v) => setTypeForm((f) => ({ ...f, isActive: v }))}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTypeDialogOpen(false)} disabled={typeSaving}>
              Cancel
            </Button>
            <Button onClick={saveType} disabled={typeSaving}>
              {typeSaving ? "Saving…" : editingType ? "Save changes" : "Create leave type"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete leave type confirm */}
      <AlertDialog open={!!deleteTypeTarget} onOpenChange={(o) => !o && setDeleteTypeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTypeTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the leave type from policies. Existing leave requests made under this type are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep type</AlertDialogCancel>
            <AlertDialogAction onClick={deleteType}>Delete type</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

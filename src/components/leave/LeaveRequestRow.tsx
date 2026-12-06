import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { CalendarDays, Check, Paperclip, X } from "lucide-react";
import type { LeaveRequest } from "@/lib/database.types";
import {
  canCancelLeave,
  formatLeaveDate,
  formatLeaveRange,
  isHalfDay,
  leaveColorClasses,
  leaveStatusBadgeVariant,
  LEAVE_STATUS_LABEL,
  localTodayKey,
} from "./leaveUtils";

interface LeaveRequestRowProps {
  request: LeaveRequest;
  /** Token colour key from the matching LeaveType (enriched rows don't carry it). */
  colorKey?: string | null;
  /** Show the requester's name (approvals / team views). */
  showRequester?: boolean;
  /** Plain-language explanation of the stored routing, when relevant to this view. */
  approvalText?: string | null;
  /** Show Cancel (owner view). Rendered only when the request is cancellable. */
  onCancel?: () => void;
  cancelling?: boolean;
  /** Approver actions (pending queue). */
  onApprove?: () => void;
  onReject?: () => void;
}

export default function LeaveRequestRow({
  request,
  colorKey,
  showRequester = false,
  approvalText,
  onCancel,
  cancelling = false,
  onApprove,
  onReject,
}: LeaveRequestRowProps) {
  const reduceMotion = useReducedMotion();
  const colors = leaveColorClasses(colorKey);
  const half = isHalfDay(request);
  const cancellable = onCancel && canCancelLeave(request, localTodayKey());

  return (
    <motion.div
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.2 }}
      className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-border/50 bg-card"
    >
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colors.swatch}`} aria-hidden />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-sm text-foreground">{request.type_name || "Leave"}</span>
          <Badge variant={leaveStatusBadgeVariant(request.status)} className="text-[10px] uppercase font-semibold">
            {LEAVE_STATUS_LABEL[request.status]}
          </Badge>
          {half && (
            <Badge variant="outline" className="text-[10px] uppercase font-semibold">Half day</Badge>
          )}
          {request.attachment_name && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Paperclip className="w-3 h-3" /> {request.attachment_name}
            </span>
          )}
        </div>
        {showRequester && request.user_name && (
          <p className="text-sm text-foreground mt-0.5">{request.user_name}</p>
        )}
        <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 shrink-0" />
          {formatLeaveRange(request.start_date, request.end_date)}
          <span aria-hidden>·</span>
          {request.days_count} {request.days_count === 1 ? "day" : "days"}
          {request.created_at && (
            <>
              <span aria-hidden>·</span>
              Requested {new Date(request.created_at).toLocaleDateString([], { day: "numeric", month: "short" })}
            </>
          )}
        </p>
        {approvalText && <p className="mt-1.5 text-xs font-medium text-foreground">{approvalText}</p>}
        {request.reason && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{request.reason}</p>}
        {request.status !== "pending" && request.decision_note && (
          <p className="text-xs text-muted-foreground mt-1">
            {request.approver_name && request.decided_by === request.approver_id ? `${request.approver_name}: ` : "Decision note: "}
            <span className="text-foreground">{request.decision_note}</span>
            {request.decided_at && <> · {formatLeaveDate(request.decided_at.slice(0, 10))}</>}
          </p>
        )}
      </div>

      {(cancellable || onApprove || onReject) && (
        <div className="flex items-center gap-2 shrink-0">
          {onApprove && (
            <Button size="sm" onClick={onApprove}>
              <Check className="w-4 h-4 mr-1" /> Approve
            </Button>
          )}
          {onReject && (
            <Button size="sm" variant="outline" onClick={onReject}>
              <X className="w-4 h-4 mr-1" /> Reject
            </Button>
          )}
          {cancellable && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline" disabled={cancelling}>
                  {cancelling ? "Cancelling…" : "Cancel request"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Cancel this leave request?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {request.type_name || "Leave"} from {formatLeaveRange(request.start_date, request.end_date)} will be
                    cancelled. Any pending days are released back to your balance.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep request</AlertDialogCancel>
                  <AlertDialogAction onClick={onCancel}>Cancel request</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
    </motion.div>
  );
}

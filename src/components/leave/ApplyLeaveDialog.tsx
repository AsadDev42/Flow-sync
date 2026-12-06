import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, Paperclip, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { uploadFile } from "@/lib/storage";
import { uniqueFileName, workspaceFilePath } from "@/lib/storagePaths";
import { leaveApprovalDestination } from "./leaveApprovalFlow";
import type { LeaveType } from "@/lib/database.types";
import { errMessage, previewDaysCount } from "./leaveUtils";

interface ApplyLeaveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  types: LeaveType[];
  workspaceId: string;
  userId: string;
  /** Admin-capable users get the insufficient-balance override action. */
  isAdmin: boolean;
  onCreated: () => void;
}

export default function ApplyLeaveDialog({
  open,
  onOpenChange,
  types,
  workspaceId,
  userId,
  isAdmin,
  onCreated,
}: ApplyLeaveDialogProps) {
  const activeTypes = useMemo(() => types.filter((t) => t.is_active !== false), [types]);
  const [typeId, setTypeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [halfStart, setHalfStart] = useState(false);
  const [halfEnd, setHalfEnd] = useState(false);
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedType = activeTypes.find((t) => t.id === typeId);
  const sameDay = !!startDate && startDate === endDate;
  const daysPreview = previewDaysCount(startDate, endDate, halfStart, sameDay ? halfStart : halfEnd);
  const attachmentRequired = !!selectedType?.requires_attachment;
  const isInsufficientError = !!error && /insufficient/i.test(error);

  const reset = () => {
    setTypeId("");
    setStartDate("");
    setEndDate("");
    setHalfStart(false);
    setHalfEnd(false);
    setReason("");
    setFile(null);
    setError(null);
  };

  const submit = async (allowInsufficient: boolean) => {
    if (!typeId) {
      setError("Choose a leave type.");
      return;
    }
    if (!startDate || !endDate) {
      setError("Start and end dates are required.");
      return;
    }
    if (endDate < startDate) {
      setError("End date must be on or after the start date.");
      return;
    }
    if (attachmentRequired && !file) {
      setError(`An attachment is required for ${selectedType?.name ?? "this leave type"}.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      let attachment_name: string | undefined;
      let attachment_path: string | undefined;
      if (file) {
        const path = workspaceFilePath(workspaceId, `leave-${userId}-${uniqueFileName(file.name)}`);
        const uploaded = await uploadFile(path, file, { upsert: true, contentType: file.type || undefined });
        attachment_path = uploaded.path;
        attachment_name = file.name;
      }
      const saved = await db.leaveRequests.create(
        {
          workspace_id: workspaceId,
          user_id: userId,
          leave_type_id: typeId,
          start_date: startDate,
          end_date: endDate,
          half_day_start: halfStart,
          half_day_end: sameDay ? false : halfEnd,
          reason: reason.trim() || undefined,
          attachment_name,
          attachment_path,
        } as any,
        { allowInsufficient }
      );
      const destination = leaveApprovalDestination(saved);
      if (destination === "unassigned") {
        toast.warning("Request saved without a separate reviewer", { description: "Ask a workspace admin to review it. The request is still pending." });
      } else {
        toast.success("Leave request submitted", {
          description: destination === "named" ? `Assigned to ${saved.approver_name} for review.` : "Check My Leave for the saved request and review status.",
        });
      }
      reset();
      onOpenChange(false);
      onCreated();
    } catch (err) {
      // Overlap / insufficient balance / invalid dates are real repo errors —
      // surface the message verbatim inside the dialog.
      setError(errMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Apply for leave</DialogTitle>
          <DialogDescription>Review your dates, then submit. My Leave will show who was assigned and the current decision.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="leave-apply-type">Leave type</Label>
            <Select value={typeId} onValueChange={setTypeId}>
              <SelectTrigger id="leave-apply-type">
                <SelectValue placeholder="Select a leave type" />
              </SelectTrigger>
              <SelectContent>
                {activeTypes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.paid ? "" : " (unpaid)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="leave-apply-start">Start date</Label>
              <Input id="leave-apply-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="leave-apply-end">End date</Label>
              <Input id="leave-apply-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          {sameDay ? (
            <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
              <Label htmlFor="leave-half-single" className="cursor-pointer">Half day</Label>
              <Switch id="leave-half-single" checked={halfStart} onCheckedChange={setHalfStart} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="leave-half-start" className="cursor-pointer">Half day (start)</Label>
                <Switch id="leave-half-start" checked={halfStart} onCheckedChange={setHalfStart} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5">
                <Label htmlFor="leave-half-end" className="cursor-pointer">Half day (end)</Label>
                <Switch id="leave-half-end" checked={halfEnd} onCheckedChange={setHalfEnd} />
              </div>
            </div>
          )}

          {daysPreview !== null && (
            <p className="text-sm text-muted-foreground">
              Total: <span className="font-medium text-foreground">{daysPreview}</span>{" "}
              {daysPreview === 1 ? "day" : "days"}
            </p>
          )}

          <div className="grid gap-2">
            <Label>Reason</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Anything your approver should know (optional)"
              className="h-20"
            />
          </div>

          <div className="grid gap-2">
            <Label>
              Attachment {attachmentRequired ? <span className="text-destructive">(required for this type)</span> : "(optional)"}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="cursor-pointer"
              />
              {file && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                  <Paperclip className="w-3.5 h-3.5" /> {file.name}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5">
              <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
              <p className="text-sm text-destructive flex-1">{error}</p>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          {isAdmin && isInsufficientError && (
            <Button variant="secondary" onClick={() => submit(true)} disabled={submitting}>
              <ShieldAlert className="w-4 h-4 mr-2" />
              {submitting ? "Submitting…" : "Submit anyway (admin override)"}
            </Button>
          )}
          <Button onClick={() => submit(false)} disabled={submitting}>
            {submitting ? "Submitting…" : "Submit request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

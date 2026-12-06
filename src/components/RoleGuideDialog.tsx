import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { UserRole } from "@/contexts/WorkspaceContext";

const GUIDE: Record<UserRole, { heading: string; description: string; steps: string[] }> = {
  "Super Admin": {
    heading: "Company operations",
    description: "Start with workspace oversight, review queues and operating settings. In this demo this is a sample workspace role, not production platform access.",
    steps: ["Open Team to review membership and roles.", "Open Leave to check assigned requests and escalation.", "Open Payroll to prepare a sample run, check it, and generate payslips."],
  },
  Owner: {
    heading: "Workspace ownership",
    description: "Manage the workspace and its operations without mixing ownership controls with daily task work.",
    steps: ["Open Team to manage workspace access.", "Review pending approvals when assigned.", "Use Billing and Integrations for setup and availability."],
  },
  Admin: {
    heading: "Team administration",
    description: "Start with team access and operations, then return to assigned work.",
    steps: ["Open Team to review members and invites.", "Check Leave for decisions that need you.", "Use Payroll to review draft runs and sample payslips."],
  },
  Manager: {
    heading: "Team delivery",
    description: "Start with the work your team needs help moving forward.",
    steps: ["Open Projects to check delivery.", "Open the Tasks review queue to respond to hand-offs.", "Open Leave to decide assigned requests and Reports to review tracked time."],
  },
  "Team Lead": {
    heading: "Delivery coordination",
    description: "Keep work moving without making workspace-level settings the first thing you see.",
    steps: ["Open Projects or the Task Board.", "Leave feedback or send work back from the review queue.", "Act on leave only when the request is assigned to you."],
  },
  Member: {
    heading: "Your work",
    description: "Start with your assigned work, conversations and next actions.",
    steps: ["Open Tasks → Assigned to me and start your next task.", "Attach work, post a hand-off note and send the task to review.", "Use Time Tracker for your time and Leave to submit and follow requests."],
  },
  Client: {
    heading: "Shared collaboration",
    description: "Start with the work and conversations shared with you.",
    steps: ["Open a shared project or task board.", "Use Messages to ask the team for an update.", "Use Files and Calendar for shared material and scheduled work."],
  },
};

export default function RoleGuideDialog({ role, onPreviewRole, onStopPreview, compact = false }: { role: UserRole; compact?: boolean; onPreviewRole?: (role: UserRole) => void; onStopPreview?: () => void }) {
  const guide = GUIDE[role] ?? GUIDE.Member;
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" aria-label={compact ? "Workspace guide" : undefined} title={compact ? "Workspace guide" : undefined} className={`w-full gap-2 text-muted-foreground ${compact ? "px-0" : "justify-start"}`}>
          <CircleHelp aria-hidden className="h-4 w-4" /> {!compact && "Workspace guide"}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] overflow-y-auto"
        onKeyDownCapture={(event) => {
          // The phone navigation sheet is also a dialog. Close the inner
          // guide directly when the keyboard is inside it.
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{guide.heading}</DialogTitle>
          <DialogDescription>{guide.description}</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed">
          {guide.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        {onPreviewRole && (
          <div className="space-y-2 rounded-xl border border-border p-3">
            <label htmlFor="demo-preview-role" className="block text-sm font-semibold">Preview a demo role</label>
            <select id="demo-preview-role" value={role} onChange={(event) => onPreviewRole(event.target.value as UserRole)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
              {Object.keys(GUIDE).map((name) => <option key={name}>{name}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">See what this role can do in this tab. It does not change your account.</p>
            {onStopPreview && <Button type="button" variant="outline" size="sm" onClick={onStopPreview}>Stop role preview</Button>}
          </div>
        )}
        <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Feature visibility in the demo is guidance, not production access control. Use sample data only.
        </p>
      </DialogContent>
    </Dialog>
  );
}

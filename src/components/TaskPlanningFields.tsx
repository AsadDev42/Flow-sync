import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveTaskPlanning } from "@/lib/backend";
import { formatTaskEstimate, taskDate } from "@/lib/taskPlanning";

export type TaskPlanningValues = { planned_start_date: string | null; estimate_minutes: number | null };

type Props = {
  target: { workspaceId: string; projectId: string; taskId: string };
  startDate: unknown;
  estimateMinutes: unknown;
  editable: boolean;
  onSaved: (patch: TaskPlanningValues) => void;
};

export function TaskPlanningFields({ target, startDate, estimateMinutes, editable, onSaved }: Props) {
  const savedStart = taskDate(startDate) || "";
  const savedEstimate = typeof estimateMinutes === "number" && estimateMinutes > 0 ? String(estimateMinutes) : "";
  const [start, setStart] = useState(savedStart);
  const [estimate, setEstimate] = useState(savedEstimate);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => { setStart(savedStart); setEstimate(savedEstimate); }, [savedStart, savedEstimate]);
  const dirty = start !== savedStart || estimate !== savedEstimate;

  const save = () => {
    try {
      const patch = saveTaskPlanning(target, start || null, estimate.trim());
      setStart(patch.planned_start_date ?? "");
      setEstimate(patch.estimate_minutes === null ? "" : String(patch.estimate_minutes));
      onSaved(patch);
      setFeedback({ text: "Planning saved." });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Could not save planning. Try again.", error: true });
    }
  };

  return (
    <section aria-label="Task planning" className="mt-4 rounded-xl border border-border bg-muted/25 px-3 py-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <CalendarClock aria-hidden className="size-4 text-muted-foreground" /> Planning
      </h3>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">Saved in this demo browser. Not synced to a hosted workspace.</p>
      {editable ? (
        <form onSubmit={(event) => { event.preventDefault(); if (dirty) save(); }}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <label htmlFor="task-planning-start" className="text-xs font-medium text-foreground">Start date</label>
              <Input type="date" id="task-planning-start" value={start}
                onChange={(event) => { setStart(event.target.value); setFeedback(null); }} className="min-h-10 min-w-0" />
            </div>
            <div className="min-w-0 space-y-1">
              <label htmlFor="task-planning-estimate" className="text-xs font-medium text-foreground">Time estimate (minutes)</label>
              <Input id="task-planning-estimate" inputMode="numeric" placeholder="e.g. 90" maxLength={9}
                value={estimate} onChange={(event) => { setEstimate(event.target.value); setFeedback(null); }} className="min-h-10" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={!dirty} className="min-h-10">Save planning</Button>
            {feedback && <span role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{feedback.text}</span>}
          </div>
        </form>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Start date</dt><dd>{savedStart || "Not set"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Time estimate</dt><dd>{savedEstimate ? formatTaskEstimate(Number(savedEstimate)) : "Not set"}</dd></div>
        </dl>
      )}
    </section>
  );
}

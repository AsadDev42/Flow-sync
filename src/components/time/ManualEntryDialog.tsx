import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Project, Task, TimeEntry } from "@/lib/database.types";
import { localDateKey } from "@/lib/time";

const NONE = "none";

export interface ManualEntryData {
  start_time: string;
  end_time: string;
  description: string | null;
  task_id: string | null;
  project_id: string | null;
}

interface ManualEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entry?: TimeEntry | null;
  initialDate: string;
  initialTaskId?: string;
  initialProjectId?: string;
  tasks: Task[];
  projects: Project[];
  onSave: (data: ManualEntryData) => void | Promise<void>;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function localTimeValue(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function ManualEntryDialog({ open, onOpenChange, entry, initialDate, initialTaskId, initialProjectId, tasks, projects, onSave }: ManualEntryDialogProps) {
  const isEdit = !!entry;
  const [date, setDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [description, setDescription] = useState("");
  const [taskId, setTaskId] = useState(NONE);
  const [projectId, setProjectId] = useState(NONE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (entry) {
      const start = new Date(entry.start_time);
      setDate(localDateKey(start));
      const end = entry.end_time ? new Date(entry.end_time) : new Date(start.getTime() + 3600000);
      setEndDate(localDateKey(end));
      setStartTime(localTimeValue(entry.start_time));
      setEndTime(localTimeValue(end.toISOString()));
      setDescription(entry.description ?? "");
      setTaskId(entry.task_id ?? NONE);
      setProjectId(entry.project_id ?? NONE);
    } else {
      const now = new Date();
      const today = localDateKey(now);
      const previousHour = new Date(now.getTime() - 3600000);
      setDate(initialDate === today ? localDateKey(previousHour) : initialDate);
      setEndDate(initialDate);
      setStartTime(initialDate === today ? localTimeValue(previousHour.toISOString()) : "09:00");
      setEndTime(initialDate === today ? localTimeValue(now.toISOString()) : "10:00");
      setDescription("");
      setTaskId(initialTaskId ?? NONE);
      setProjectId(initialProjectId ?? NONE);
    }
  }, [open, entry, initialDate, initialTaskId, initialProjectId]);

  const handleSave = async () => {
    if (!date || !endDate || !startTime || !endTime) {
      setError("Start and end dates and times are required.");
      return;
    }
    const start = new Date(`${date}T${startTime}`);
    const end = new Date(`${endDate}T${endTime}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setError("Please enter valid times.");
      return;
    }
    if (end.getTime() <= start.getTime()) {
      setError("End date and time must be after the start.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({
        start_time: entry && new Date(entry.start_time).setMilliseconds(0) === start.getTime()
          ? entry.start_time : start.toISOString(),
        end_time: entry?.end_time && new Date(entry.end_time).setMilliseconds(0) === end.getTime()
          ? entry.end_time : end.toISOString(),
        description: description.trim() || null,
        task_id: taskId === NONE ? null : taskId,
        project_id: projectId === NONE ? null : projectId,
      });
    } catch {
      setError("Could not save the entry. Your changes are still here; try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!saving) onOpenChange(nextOpen); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit time entry" : "Add manual entry"}</DialogTitle>
          <DialogDescription>Dates and times use this device’s time zone.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="manual-date">Start date</Label>
              <Input id="manual-date" type="date" value={date} onChange={(e) => {
                if (endDate === date) setEndDate(e.target.value);
                setDate(e.target.value);
              }} />
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="manual-start">Start time</Label>
              <Input id="manual-start" type="time" step={1} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="manual-end-date">End date</Label>
              <Input id="manual-end-date" type="date" min={date || undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="manual-end">End time</Label>
              <Input id="manual-end" type="time" step={1} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="manual-description">Description</Label>
            <Input
              id="manual-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What did you work on?"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="manual-task">Task (optional)</Label>
              <Select value={taskId} onValueChange={setTaskId}>
                <SelectTrigger id="manual-task"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  {tasks.map((task) => (
                    <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="manual-project">Project (optional)</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="manual-project"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving…" : isEdit ? "Save changes" : "Add entry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

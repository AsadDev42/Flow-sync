import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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
  tasks: Task[];
  projects: Project[];
  onSave: (data: ManualEntryData) => void | Promise<void>;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function localTimeValue(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ManualEntryDialog({ open, onOpenChange, entry, tasks, projects, onSave }: ManualEntryDialogProps) {
  const isEdit = !!entry;
  const [date, setDate] = useState("");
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
      setStartTime(localTimeValue(entry.start_time));
      setEndTime(entry.end_time ? localTimeValue(entry.end_time) : localTimeValue(new Date(start.getTime() + 3600000).toISOString()));
      setDescription(entry.description ?? "");
      setTaskId(entry.task_id ?? NONE);
      setProjectId(entry.project_id ?? NONE);
    } else {
      const now = new Date();
      setDate(localDateKey(now));
      setStartTime(`${pad(now.getHours())}:00`);
      setEndTime(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
      setDescription("");
      setTaskId(NONE);
      setProjectId(NONE);
    }
  }, [open, entry]);

  const handleSave = async () => {
    if (!date || !startTime || !endTime) {
      setError("Date, start time and end time are all required.");
      return;
    }
    const start = new Date(`${date}T${startTime}:00`);
    const end = new Date(`${date}T${endTime}:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setError("Please enter valid times.");
      return;
    }
    if (end.getTime() <= start.getTime()) {
      setError("End time must be after start time.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        description: description.trim() || null,
        task_id: taskId === NONE ? null : taskId,
        project_id: projectId === NONE ? null : projectId,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit time entry" : "Add manual entry"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="manual-date">Date</Label>
            <Input id="manual-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="manual-start">Start time</Label>
              <Input id="manual-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="manual-end">End time</Label>
              <Input id="manual-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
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
              <Label>Task (optional)</Label>
              <Select value={taskId} onValueChange={setTaskId}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  {tasks.map((task) => (
                    <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Project (optional)</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving…" : isEdit ? "Save changes" : "Add entry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

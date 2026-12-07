import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Play, Pause, Square } from "lucide-react";
import type { Project, Task, TimeEntry } from "@/lib/database.types";
import { entryElapsedSeconds, formatHMS } from "@/lib/time";

const NONE = "none";

export interface TimerStartOptions {
  description?: string;
  task_id?: string;
  project_id?: string;
}

interface TimerPanelProps {
  entry: TimeEntry | null;
  initialTaskId?: string;
  initialProjectId?: string;
  tasks: Task[];
  projects: Project[];
  onStart: (opts: TimerStartOptions) => void | Promise<void>;
  onPause: () => void | Promise<void>;
  onResume: () => void | Promise<void>;
  onStop: () => void | Promise<void>;
  busy?: boolean;
}

export default function TimerPanel({ entry, initialTaskId, initialProjectId, tasks, projects, onStart, onPause, onResume, onStop, busy = false }: TimerPanelProps) {
  const reduceMotion = useReducedMotion();
  const [description, setDescription] = useState("");
  const [taskId, setTaskId] = useState(initialTaskId ?? NONE);
  const [projectId, setProjectId] = useState(initialProjectId ?? NONE);
  const [now, setNow] = useState(() => new Date());

  // The tick only drives `now`; elapsed is always derived from the entry
  // via entryElapsedSeconds — never a local counter that can drift.
  useEffect(() => {
    if (!entry) return;
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, [entry]);

  const handleStart = async () => {
    await onStart({
      description: description.trim() || undefined,
      task_id: taskId === NONE ? undefined : taskId,
      project_id: projectId === NONE ? undefined : projectId,
    });
    setDescription("");
    setTaskId(initialTaskId ?? NONE);
    setProjectId(initialProjectId ?? NONE);
  };

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.24 }}
    >
      <Card className="p-6">
        {!entry ? (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Start tracking</h2>
              <p className="text-sm text-muted-foreground mt-1">Start a timer for what you are working on right now.</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
              <div className="grid gap-2">
                <Label htmlFor="timer-description">Description</Label>
                <Input
                  id="timer-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What are you working on?"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="timer-task">Task (optional)</Label>
                <Select value={taskId} onValueChange={setTaskId}>
                  <SelectTrigger id="timer-task"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {tasks.map((task) => (
                      <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="timer-project">Project (optional)</Label>
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger id="timer-project"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleStart} disabled={busy}>
                <Play className="w-4 h-4 mr-2" /> Start
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {entry.paused_at ? (
                  <Badge variant="secondary">Paused</Badge>
                ) : (
                  <Badge variant="default">Running</Badge>
                )}
                {entry.entry_type === "manual" && <Badge variant="outline">Manual</Badge>}
              </div>
              <p className="text-4xl font-bold tracking-tight text-foreground tabular-nums">
                {formatHMS(entryElapsedSeconds(entry, now))}
              </p>
              <p className="text-sm text-muted-foreground">
                Started at {new Date(entry.start_time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </p>
              {(entry.description || entry.task_title || entry.project_name) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {entry.description && <span className="text-sm font-medium text-foreground">{entry.description}</span>}
                  {entry.task_title && <Badge variant="secondary">{entry.task_title}</Badge>}
                  {entry.project_name && <Badge variant="outline">{entry.project_name}</Badge>}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {entry.paused_at ? (
                <Button variant="outline" onClick={onResume} disabled={busy}>
                  <Play className="w-4 h-4 mr-2" /> Resume
                </Button>
              ) : (
                <Button variant="outline" onClick={onPause} disabled={busy}>
                  <Pause className="w-4 h-4 mr-2" /> Pause
                </Button>
              )}
              <Button variant="destructive" onClick={onStop} disabled={busy}>
                <Square className="w-4 h-4 mr-2" /> Stop
              </Button>
            </div>
          </div>
        )}
      </Card>
    </motion.div>
  );
}

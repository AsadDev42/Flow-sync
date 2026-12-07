import { Link, useSearchParams } from "react-router-dom";
import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Clock, Pencil, Plus, Sunrise, Sunset } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { taskAccess, visibleTaskScope } from "@/lib/taskAccess";
import { backendMode } from "@/lib/backend";
import { toast } from "sonner";
import type { DailyLog, Project, Task, TimeEntry } from "@/lib/database.types";
import {
  localDateKey,
  editedEntryDuration,
  dayRange,
  weekRange,
  monthRange,
  filterEntriesByRange,
  sumEntriesSeconds,
  formatHM,
} from "@/lib/time";
import TimerPanel, { type TimerStartOptions } from "@/components/time/TimerPanel";
import TimeEntryRow from "@/components/time/TimeEntryRow";
import ManualEntryDialog, { type ManualEntryData } from "@/components/time/ManualEntryDialog";

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}

interface LogFormProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  submitted: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSubmit: () => void;
  submitting: boolean;
  submitLabel: string;
  readView: React.ReactNode;
  children: React.ReactNode;
}

function LogCard({ title, subtitle, icon, submitted, editing, onEdit, onCancelEdit, onSubmit, submitting, submitLabel, readView, children }: LogFormProps) {
  const showReadView = submitted && !editing;
  return (
    <Card className="p-6 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">{icon}</div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {showReadView && (
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil className="w-4 h-4 mr-2" /> Edit
          </Button>
        )}
      </div>
      {showReadView ? (
        <div className="space-y-4">{readView}</div>
      ) : (
        <>
          <div className="space-y-4">{children}</div>
          <div className="flex items-center gap-2 pt-1">
            <Button onClick={onSubmit} disabled={submitting}>{submitting ? "Saving…" : submitLabel}</Button>
            {editing && (
              <Button variant="outline" onClick={onCancelEdit} disabled={submitting}>Cancel</Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function ReadField({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground whitespace-pre-wrap mt-1">{value?.trim() ? value : "—"}</p>
    </div>
  );
}

export default function TimeTracker() {
  const workspace = useWorkspace();
  return <TimeTrackerWorkspace key={JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole])} {...workspace} />;
}

function TimeTrackerWorkspace({ activeWorkspace, userProfile, userRole, rolePermissions }: ReturnType<typeof useWorkspace>) {
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [dailyLog, setDailyLog] = useState<DailyLog | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [timerBusy, setTimerBusy] = useState(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);

  const [sodForm, setSodForm] = useState({ goals: "", priorities: "", blockers: "" });
  const [sodEditing, setSodEditing] = useState(false);
  const [sodSubmitting, setSodSubmitting] = useState(false);
  const [eodForm, setEodForm] = useState({ completed: "", pending: "", challenges: "" });
  const [eodEditing, setEodEditing] = useState(false);
  const [eodSubmitting, setEodSubmitting] = useState(false);

  const todayKey = localDateKey(new Date());
  const [params, setParams] = useSearchParams();
  const entryDate = params.get("date") || todayKey;
  const requestedWeek = params.get("week");
  const returnWeek = requestedWeek && /^\d{4}-\d{2}-\d{2}$/.test(requestedWeek) ? requestedWeek : null;
  const timesheetPath = returnWeek ? `/timesheets?${new URLSearchParams({ week: returnWeek })}` : "/timesheets";
  const entriesHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!loading && returnWeek) entriesHeading.current?.focus();
  }, [loading, returnWeek]);
  const setEntryDate = (date: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!date || date === todayKey) next.delete("date");
      else next.set("date", date);
      return next;
    }, { replace: true });
  };
  const viewAll = taskAccess(userRole, rolePermissions[userRole]).viewAll;
  const runningEntry = entries.find((e) => !e.end_time) ?? null;
  const requestedTask = params.get("task");
  const linkedTask = requestedTask && userRole !== "Client" ? tasks.find((task) => task.id === requestedTask) : undefined;
  const linkedProject = linkedTask?.project_id ? projects.find((project) => project.id === linkedTask.project_id) : undefined;
  const taskContext = linkedTask && (!linkedTask.project_id || linkedProject) ? linkedTask : undefined;
  const clearTaskContext = () => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.delete("task");
    return next;
  }, { replace: true });

  const fetchAll = useCallback(async () => {
    if (!activeWorkspace || !userProfile?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [entryData, logData, taskData, projectData] = await Promise.all([
        db.timeEntries.list(activeWorkspace.id, userProfile.id),
        db.dailyLogs.get(activeWorkspace.id, userProfile.id, localDateKey(new Date())),
        db.tasks.listWorkspaceTasks(activeWorkspace.id),
        db.projects.list(activeWorkspace.id),
      ]);
      setEntries((entryData ?? []) as TimeEntry[]);
      const log = (logData ?? null) as DailyLog | null;
      setDailyLog(log);
      if (log) {
        setSodForm({
          goals: log.sod_goals ?? "",
          priorities: log.sod_priorities ?? "",
          blockers: log.sod_blockers ?? "",
        });
        setEodForm({
          completed: log.eod_completed ?? "",
          pending: log.eod_pending ?? "",
          challenges: log.eod_challenges ?? "",
        });
      }
      const scope = visibleTaskScope(projectData ?? [], taskData ?? [], [], userProfile.id, viewAll);
      setTasks(scope.tasks);
      setProjects(scope.projects);
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load time tracker: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, userProfile?.id, viewAll]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const refreshEntries = useCallback(async () => {
    if (!activeWorkspace || !userProfile?.id) return;
    const data = await db.timeEntries.list(activeWorkspace.id, userProfile.id);
    setEntries((data ?? []) as TimeEntry[]);
  }, [activeWorkspace, userProfile?.id]);

  // ── Timer actions ────────────────────────────────────────────────────────
  const handleStart = async (opts: TimerStartOptions) => {
    if (!activeWorkspace || !userProfile?.id) return;
    setTimerBusy(true);
    try {
      const existing = await db.timeEntries.getRunning(activeWorkspace.id, userProfile.id);
      if (existing) {
        await refreshEntries();
        toast.info("A timer is already active. Stop it before starting a new one.");
        return;
      }
      await db.timeEntries.start(activeWorkspace.id, userProfile.id, opts);
      await refreshEntries();
      toast.success("Timer started");
    } catch (err) {
      toast.error("Could not start the timer: " + errMessage(err));
    } finally {
      setTimerBusy(false);
    }
  };

  const handlePause = async () => {
    if (!runningEntry) return;
    setTimerBusy(true);
    try {
      const updated = (await db.timeEntries.pause(runningEntry.id)) as TimeEntry;
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)));
      toast.success("Timer paused");
    } catch (err) {
      toast.error("Could not pause the timer: " + errMessage(err));
    } finally {
      setTimerBusy(false);
    }
  };

  const handleResume = async () => {
    if (!runningEntry) return;
    setTimerBusy(true);
    try {
      const updated = (await db.timeEntries.resume(runningEntry.id)) as TimeEntry;
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)));
      toast.success("Timer resumed");
    } catch (err) {
      toast.error("Could not resume the timer: " + errMessage(err));
    } finally {
      setTimerBusy(false);
    }
  };

  const handleStop = async () => {
    if (!runningEntry) return;
    setTimerBusy(true);
    try {
      const updated = (await db.timeEntries.stop(runningEntry.id)) as TimeEntry;
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)));
      toast.success("Timer stopped");
    } catch (err) {
      toast.error("Could not stop the timer: " + errMessage(err));
    } finally {
      setTimerBusy(false);
    }
  };

  // ── Manual entries ───────────────────────────────────────────────────────
  const handleManualSave = async (data: ManualEntryData) => {
    if (!activeWorkspace || !userProfile?.id) return;
    try {
      if (editingEntry) {
        const patch = { ...data, duration_seconds: editedEntryDuration(editingEntry, data) };
        const updated = await db.timeEntries.update(editingEntry.id, patch);
        const labels = {
          task_title: tasks.find((task) => task.id === data.task_id)?.title ?? null,
          project_name: projects.find((project) => project.id === data.project_id)?.name ?? null,
        };
        setEntries((prev) =>
          prev.map((e) => (e.id === editingEntry.id ? { ...e, ...patch, ...(updated ?? {}), ...labels } : e))
        );
        toast.success("Time entry updated");
      } else {
        const created = (await db.timeEntries.create({
          workspace_id: activeWorkspace.id,
          user_id: userProfile.id,
          ...data,
          entry_type: "manual",
        })) as TimeEntry | undefined;
        if (created) {
          setEntries((prev) => [{
            ...created,
            task_title: tasks.find((task) => task.id === data.task_id)?.title ?? null,
            project_name: projects.find((project) => project.id === data.project_id)?.name ?? null,
          }, ...prev]);
        } else {
          await refreshEntries();
        }
        toast.success("Manual entry added");
      }
      setEntryDate(localDateKey(new Date(data.start_time)));
      setManualOpen(false);
      setEditingEntry(null);
    } catch (err) {
      toast.error("Could not save the entry: " + errMessage(err));
      throw err;
    }
  };

  const handleDeleteEntry = async (entry: TimeEntry) => {
    try {
      await db.timeEntries.delete(entry.id);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      toast.success("Time entry deleted");
    } catch (err) {
      toast.error("Could not delete the entry: " + errMessage(err));
    }
  };

  // ── Daily logs ───────────────────────────────────────────────────────────
  const handleSubmitSod = async () => {
    if (!sodForm.goals.trim() || !sodForm.priorities.trim()) {
      toast.error("Goals and priorities are required for your start-of-day log.");
      return;
    }
    if (!activeWorkspace || !userProfile?.id) return;
    setSodSubmitting(true);
    try {
      const saved = (await db.dailyLogs.submitSod(activeWorkspace.id, userProfile.id, todayKey, {
        goals: sodForm.goals.trim(),
        priorities: sodForm.priorities.trim(),
        blockers: sodForm.blockers.trim(),
      })) as DailyLog | undefined;
      setDailyLog((prev) => ({
        ...(prev ?? { id: saved?.id ?? "", workspace_id: activeWorkspace.id, user_id: userProfile.id, date: todayKey }),
        ...(saved ?? {}),
        sod_goals: sodForm.goals.trim(),
        sod_priorities: sodForm.priorities.trim(),
        sod_blockers: sodForm.blockers.trim(),
        sod_submitted_at: saved?.sod_submitted_at ?? new Date().toISOString(),
      }));
      setSodEditing(false);
      toast.success("Start-of-day log submitted");
    } catch (err) {
      toast.error("Could not submit your start-of-day log: " + errMessage(err));
    } finally {
      setSodSubmitting(false);
    }
  };

  const handleSubmitEod = async () => {
    if (!eodForm.completed.trim()) {
      toast.error("Completed work is required for your end-of-day log.");
      return;
    }
    if (!activeWorkspace || !userProfile?.id) return;
    setEodSubmitting(true);
    try {
      let stoppedTimer = false;
      if (runningEntry) {
        const stopped = (await db.timeEntries.stop(runningEntry.id)) as TimeEntry;
        setEntries((prev) => prev.map((e) => (e.id === stopped.id ? { ...e, ...stopped } : e)));
        stoppedTimer = true;
      }
      const saved = (await db.dailyLogs.submitEod(activeWorkspace.id, userProfile.id, todayKey, {
        completed: eodForm.completed.trim(),
        pending: eodForm.pending.trim(),
        challenges: eodForm.challenges.trim(),
      })) as DailyLog | undefined;
      setDailyLog((prev) => ({
        ...(prev ?? { id: saved?.id ?? "", workspace_id: activeWorkspace.id, user_id: userProfile.id, date: todayKey }),
        ...(saved ?? {}),
        eod_completed: eodForm.completed.trim(),
        eod_pending: eodForm.pending.trim(),
        eod_challenges: eodForm.challenges.trim(),
        eod_submitted_at: saved?.eod_submitted_at ?? new Date().toISOString(),
      }));
      setEodEditing(false);
      toast.success(
        stoppedTimer
          ? "End-of-day log submitted — your running timer was stopped."
          : "End-of-day log submitted"
      );
    } catch (err) {
      toast.error("Could not submit your end-of-day log: " + errMessage(err));
    } finally {
      setEodSubmitting(false);
    }
  };

  // ── Derived stats ────────────────────────────────────────────────────────
  const nowDate = new Date();
  const todayRange = dayRange(nowDate);
  const week = weekRange(nowDate);
  const month = monthRange(nowDate);
  const stats = [
    { label: "Today", seconds: sumEntriesSeconds(filterEntriesByRange(entries, todayRange.from, todayRange.to)) },
    { label: "This Week", seconds: sumEntriesSeconds(filterEntriesByRange(entries, week.from, week.to)) },
    { label: "This Month", seconds: sumEntriesSeconds(filterEntriesByRange(entries, month.from, month.to)) },
  ];
  const displayedEntries = entries
    .filter((entry) => localDateKey(new Date(entry.start_time)) === entryDate)
    .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load your time tracker</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading your time entries. Your data hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchAll}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Time Tracker</h1>
          <p className="text-muted-foreground mt-1">Track your work, log your day, and see where your time goes.</p>
        </div>
        {activeWorkspace && userProfile?.id && (
          <div className="flex flex-wrap gap-2">
            {backendMode === "local" && <Button asChild variant="outline"><Link to={timesheetPath}>{returnWeek ? "Back to selected week" : "Weekly timesheets"}</Link></Button>}
            <Button asChild variant="outline"><Link to="/reports?view=today-log">View today’s report</Link></Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <Card key={i} className="p-6 space-y-3">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-8 w-28" />
              </Card>
            ))}
          </div>
          <Card className="p-6 space-y-4">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-10 w-full" />
          </Card>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[0, 1].map((i) => (
              <Card key={i} className="p-6 space-y-4">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {stats.map((stat) => (
              <Card key={stat.label} className="p-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-4 h-4" />
                  {stat.label}
                </div>
                <p className="text-3xl font-bold tracking-tight text-foreground mt-2 tabular-nums">{formatHM(stat.seconds)}</p>
              </Card>
            ))}
          </div>

          {requestedTask && (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 space-y-1">
                <p className="break-words font-medium">
                  {taskContext ? `Tracking time for ${taskContext.title}` : "This task is unavailable in this workspace."}
                </p>
                <p className="text-sm text-muted-foreground">
                  {!taskContext ? "Choose another task or continue without linking one."
                    : runningEntry && runningEntry.task_id !== taskContext.id
                      ? "Your existing timer is unchanged. Stop it before starting a timer for this task, or add a manual entry."
                      : "Time is only recorded when you start the timer or save a manual entry."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {taskContext && <Button asChild variant="outline" size="sm">
                  <Link to={`/tasks?${new URLSearchParams({ task: taskContext.id })}`}>Back to task</Link>
                </Button>}
                <Button variant="ghost" size="sm" onClick={clearTaskContext}>Clear task link</Button>
              </div>
            </Card>
          )}
          <TimerPanel
            key={taskContext?.id ?? "unlinked"}
            entry={runningEntry}
            initialTaskId={taskContext?.id}
            initialProjectId={taskContext ? linkedProject?.id : undefined}
            tasks={tasks}
            projects={projects}
            onStart={handleStart}
            onPause={handlePause}
            onResume={handleResume}
            onStop={handleStop}
            busy={timerBusy}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <LogCard
              title="Start of Day"
              subtitle="Plan your day before you start."
              icon={<Sunrise className="w-5 h-5" />}
              submitted={!!dailyLog?.sod_submitted_at}
              editing={sodEditing}
              onEdit={() => setSodEditing(true)}
              onCancelEdit={() => setSodEditing(false)}
              onSubmit={handleSubmitSod}
              submitting={sodSubmitting}
              submitLabel="Submit start-of-day log"
              readView={
                <>
                  <ReadField label="Goals" value={dailyLog?.sod_goals} />
                  <ReadField label="Priorities" value={dailyLog?.sod_priorities} />
                  <ReadField label="Blockers" value={dailyLog?.sod_blockers} />
                </>
              }
            >
              <div className="grid gap-2">
                <Label htmlFor="sod-goals">Goals *</Label>
                <Textarea
                  id="sod-goals"
                  value={sodForm.goals}
                  onChange={(e) => setSodForm((f) => ({ ...f, goals: e.target.value }))}
                  placeholder="What do you want to achieve today?"
                  className="h-20"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sod-priorities">Priorities *</Label>
                <Textarea
                  id="sod-priorities"
                  value={sodForm.priorities}
                  onChange={(e) => setSodForm((f) => ({ ...f, priorities: e.target.value }))}
                  placeholder="What matters most today?"
                  className="h-20"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sod-blockers">Blockers</Label>
                <Textarea
                  id="sod-blockers"
                  value={sodForm.blockers}
                  onChange={(e) => setSodForm((f) => ({ ...f, blockers: e.target.value }))}
                  placeholder="Anything in your way? (optional)"
                  className="h-20"
                />
              </div>
            </LogCard>

            <LogCard
              title="End of Day"
              subtitle="Wrap up and note what's left."
              icon={<Sunset className="w-5 h-5" />}
              submitted={!!dailyLog?.eod_submitted_at}
              editing={eodEditing}
              onEdit={() => setEodEditing(true)}
              onCancelEdit={() => setEodEditing(false)}
              onSubmit={handleSubmitEod}
              submitting={eodSubmitting}
              submitLabel="Submit end-of-day log"
              readView={
                <>
                  <ReadField label="Completed" value={dailyLog?.eod_completed} />
                  <ReadField label="Pending" value={dailyLog?.eod_pending} />
                  <ReadField label="Challenges" value={dailyLog?.eod_challenges} />
                </>
              }
            >
              <div className="grid gap-2">
                <Label htmlFor="eod-completed">Completed *</Label>
                <Textarea
                  id="eod-completed"
                  value={eodForm.completed}
                  onChange={(e) => setEodForm((f) => ({ ...f, completed: e.target.value }))}
                  placeholder="What did you finish today?"
                  className="h-20"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="eod-pending">Pending</Label>
                <Textarea
                  id="eod-pending"
                  value={eodForm.pending}
                  onChange={(e) => setEodForm((f) => ({ ...f, pending: e.target.value }))}
                  placeholder="What's still open? (optional)"
                  className="h-20"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="eod-challenges">Challenges</Label>
                <Textarea
                  id="eod-challenges"
                  value={eodForm.challenges}
                  onChange={(e) => setEodForm((f) => ({ ...f, challenges: e.target.value }))}
                  placeholder="What made today hard? (optional)"
                  className="h-20"
                />
              </div>
            </LogCard>
          </div>

          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 ref={entriesHeading} tabIndex={-1} className="text-lg font-semibold text-foreground">{entryDate === todayKey ? "Today's entries" : "Past entries"}</h2>
                <p className="text-sm text-muted-foreground mt-1">Entries are listed on the day they started, newest first.</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { setEditingEntry(null); setManualOpen(true); }}
              >
                <Plus className="w-4 h-4 mr-2" /> Add manual entry
              </Button>
            </div>
            <div className="mb-4 flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor="time-entry-date">Entry date</Label>
                <Input id="time-entry-date" className="w-auto" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
              </div>
              {entryDate !== todayKey && <Button variant="ghost" size="sm" onClick={() => setEntryDate(todayKey)}>Back to today</Button>}
            </div>
            {displayedEntries.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                {entryDate === todayKey ? "No time entries yet today. Start the timer above or add a manual entry." : "No entries on this date."}
              </div>
            ) : (
              <div className="space-y-2">
                {displayedEntries.map((entry) => (
                  <TimeEntryRow
                    key={entry.id}
                    entry={entry}
                    onEdit={() => { setEditingEntry(entry); setManualOpen(true); }}
                    onDelete={() => handleDeleteEntry(entry)}
                  />
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <ManualEntryDialog
        open={manualOpen}
        onOpenChange={(open) => {
          setManualOpen(open);
          if (!open) setEditingEntry(null);
        }}
        entry={editingEntry}
        initialDate={entryDate}
        initialTaskId={taskContext?.id}
        initialProjectId={taskContext ? linkedProject?.id : undefined}
        tasks={tasks}
        projects={projects}
        onSave={handleManualSave}
      />
    </div>
  );
}

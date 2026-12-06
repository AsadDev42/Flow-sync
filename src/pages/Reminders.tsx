import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BellRing, BellOff, Plus, Check, AlertTriangle, Search, CalendarDays, ArrowLeft } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { toast } from "sonner";
import ReminderCard from "@/components/reminders/ReminderCard";
import {
  REMINDER_COLORS,
  REMINDER_COLOR_KEYS,
  resolveReminderColorKey,
  reminderBucket,
  type Reminder,
  type ReminderColorKey,
  type ReminderBucket,
} from "@/components/reminders/reminderUtils";

const CATEGORIES = ["Personal", "Subscription", "Payment", "Meeting", "Follow-up", "Business"];
const SCHEDULE_TYPES = ["At exact time", "1 Hour Before", "1 Day Before", "1 Week Before"] as const;

type TabValue = ReminderBucket | "all";
type NotifPermission = NotificationPermission | "unsupported";

function buildSchedulePayloads(types: string[], dueDate: string, dueTime: string) {
  return types.map((type) => {
    const notifyAt = new Date(`${dueDate}T${dueTime || "09:00"}:00`);
    if (type === "1 Hour Before") notifyAt.setHours(notifyAt.getHours() - 1);
    if (type === "1 Day Before") notifyAt.setDate(notifyAt.getDate() - 1);
    if (type === "1 Week Before") notifyAt.setDate(notifyAt.getDate() - 7);
    return { schedule_type: type, notify_at: notifyAt.toISOString() };
  });
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}

export default function Reminders() {
  const { activeWorkspace, userProfile } = useWorkspace();
  return <ReminderWorkspace key={`${activeWorkspace?.id ?? ""}:${userProfile?.id ?? ""}`} />;
}

function ReminderWorkspace() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const linkedReminderId = params.get("reminder");
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Personal");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [colorKey, setColorKey] = useState<ReminderColorKey>("primary");
  const [repeatType, setRepeatType] = useState("None");
  const [schedules, setSchedules] = useState<string[]>(["At exact time"]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [activeTab, setActiveTab] = useState<TabValue>("upcoming");

  const [notifPermission, setNotifPermission] = useState<NotifPermission>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );

  const fetchReminders = useCallback(async () => {
    if (!activeWorkspace || !userProfile?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = (await db.reminders.list(activeWorkspace.id, userProfile.id)) as Reminder[];
      const now = Date.now();

      // Lazy status flip: a snooze whose snoozed_until has passed belongs
      // back in Upcoming/Overdue. The bucket logic already treats it that
      // way at render time; persist the flip so the stored status catches up.
      const expiredSnoozes = data.filter(
        (r) => r.status === "Snoozed" && r.snoozed_until && new Date(r.snoozed_until).getTime() <= now
      );
      if (expiredSnoozes.length > 0) {
        const results = await Promise.allSettled(
          expiredSnoozes.map((r) => db.reminders.update(r.id, { status: "Upcoming", snoozed_until: null }))
        );
        const failed = results.filter((res) => res.status === "rejected").length;
        if (failed > 0) {
          toast.error(`Could not restore ${failed} expired snoozed reminder${failed > 1 ? "s" : ""} — please retry.`);
        }
        const flippedIds = new Set(
          expiredSnoozes.filter((_, i) => results[i].status === "fulfilled").map((r) => r.id)
        );
        setReminders(
          data.map((r) => (flippedIds.has(r.id) ? { ...r, status: "Upcoming" as const, snoozed_until: null } : r))
        );
      } else {
        setReminders(data);
      }
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load reminders: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, userProfile?.id]);

  useEffect(() => {
    fetchReminders();
  }, [fetchReminders]);

  const enableNotifications = async () => {
    if (!("Notification" in window)) {
      setNotifPermission("unsupported");
      toast.error("This browser does not support notifications.");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === "granted") {
        toast.success("Browser notifications enabled");
      } else if (result === "denied") {
        toast.error("Notifications are blocked — enable them in your browser's site settings.");
      }
    } catch (err) {
      toast.error("Could not request notification permission: " + errMessage(err));
    }
  };

  const handleSave = async () => {
    if (!title.trim() || !dueDate) {
      toast.error("Title and Due Date are required");
      return;
    }
    if (!activeWorkspace || !userProfile?.id) return;

    setSaving(true);
    try {
      const existing = editingId ? reminders.find((r) => r.id === editingId) : undefined;
      const payload: Record<string, any> = {
        workspace_id: activeWorkspace.id,
        user_id: userProfile.id,
        title: title.trim(),
        description,
        category,
        due_date: dueDate,
        due_time: dueTime ? `${dueTime}:00` : null,
        priority,
        color: colorKey,
        repeat_type: repeatType,
        status: existing?.status ?? "Upcoming",
        // Preserve links/notes the form doesn't edit.
        notes: existing?.notes ?? null,
        project_id: existing?.project_id ?? null,
        task_id: existing?.task_id ?? null,
        client_id: existing?.client_id ?? null,
      };
      const schedulePayloads = buildSchedulePayloads(schedules, dueDate, dueTime);

      if (editingId) {
        // Passing the schedules array replaces the existing set (repo
        // contract); a failure here throws and is surfaced — no silent
        // schedule-write failures.
        const updated = await db.reminders.update(editingId, payload, schedulePayloads);
        setReminders((prev) =>
          prev.map((r) =>
            r.id === editingId
              ? { ...r, ...payload, ...((updated as Reminder) ?? {}), schedules: ((updated as Reminder)?.schedules ?? schedulePayloads) as Reminder["schedules"] }
              : r
          )
        );
        toast.success("Reminder updated");
      } else {
        const created = (await db.reminders.create(payload, schedulePayloads)) as Reminder | undefined;
        if (!created?.id) throw new Error("The saved reminder could not be loaded.");
        setReminders((prev) => [...prev, created]);
        setParams({ reminder: created.id });
        toast.success("Reminder created");
      }
      setIsDialogOpen(false);
      resetForm();
    } catch (err) {
      toast.error("Error saving reminder: " + errMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (id: string) => {
    try {
      // The repo advances recurring reminders and returns the next
      // occurrence; merge both into local state (no full refetch).
      const result: any = await db.reminders.complete(id);
      setReminders((prev) => {
        let next = prev.map((r) =>
          r.id === id ? ((result?.completed as Reminder) ?? { ...r, status: "Completed" as const }) : r
        );
        if (result?.next) {
          const occurrence = result.next as Reminder;
          next = next.some((r) => r.id === occurrence.id)
            ? next.map((r) => (r.id === occurrence.id ? occurrence : r))
            : [...next, occurrence];
        }
        return next;
      });
      if (result?.next) {
        toast.success(
          `Reminder completed. Next occurrence created for ${new Date(`${result.next.due_date}T${(result.next.due_time || "09:00:00").slice(0, 8)}`).toLocaleDateString()}`
        );
      } else {
        toast.success("Reminder completed");
      }
    } catch (err) {
      toast.error("Error completing reminder: " + errMessage(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await db.reminders.delete(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      if (linkedReminderId === id) setParams({}, { replace: true });
      toast.success("Reminder deleted");
    } catch (err) {
      toast.error("Error deleting reminder: " + errMessage(err));
    }
  };

  const handleSnooze = async (id: string, hours: number) => {
    try {
      const untilISO = new Date(Date.now() + hours * 3600000).toISOString();
      await db.reminders.snooze(id, untilISO);
      setReminders((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: "Snoozed" as const, snoozed_until: untilISO } : r))
      );
      toast.success("Reminder snoozed");
    } catch (err) {
      toast.error("Error snoozing reminder: " + errMessage(err));
    }
  };

  const handleDuplicate = async (reminder: Reminder) => {
    try {
      const payload: Record<string, any> = {
        workspace_id: reminder.workspace_id,
        user_id: reminder.user_id,
        title: `${reminder.title} (Copy)`,
        description: reminder.description ?? null,
        category: reminder.category ?? "Personal",
        due_date: reminder.due_date,
        due_time: reminder.due_time ?? null,
        priority: reminder.priority ?? "Medium",
        color: reminder.color ?? "primary",
        notes: reminder.notes ?? null,
        project_id: reminder.project_id ?? null,
        task_id: reminder.task_id ?? null,
        client_id: reminder.client_id ?? null,
        status: reminder.status,
        repeat_type: reminder.repeat_type ?? "None",
        snoozed_until: reminder.snoozed_until ?? null,
      };
      const schedulePayloads = (reminder.schedules ?? []).map((s) => ({
        schedule_type: s.schedule_type,
        notify_at: s.notify_at,
      }));
      const created = (await db.reminders.create(payload, schedulePayloads)) as Reminder | undefined;
      if (!created?.id) throw new Error("The copied reminder could not be loaded.");
      setReminders((prev) => [...prev, created]);
      setParams({ reminder: created.id });
      toast.success("Reminder duplicated");
    } catch (err) {
      toast.error("Error duplicating reminder: " + errMessage(err));
    }
  };

  const openEdit = (reminder: Reminder) => {
    setEditingId(reminder.id);
    setTitle(reminder.title);
    setDescription(reminder.description || "");
    setCategory(reminder.category || "Personal");
    setDueDate(reminder.due_date || "");
    setDueTime(reminder.due_time ? reminder.due_time.slice(0, 5) : "");
    setPriority(reminder.priority || "Medium");
    setColorKey(resolveReminderColorKey(reminder.color));
    setRepeatType(reminder.repeat_type || "None");
    setSchedules(
      reminder.schedules && reminder.schedules.length > 0
        ? reminder.schedules.map((s) => s.schedule_type)
        : []
    );
    setIsDialogOpen(true);
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setCategory("Personal");
    setDueDate("");
    setDueTime("");
    setPriority("Medium");
    setColorKey("primary");
    setRepeatType("None");
    setSchedules(["At exact time"]);
  };

  const toggleSchedule = (type: string) => {
    setSchedules((prev) => (prev.includes(type) ? prev.filter((s) => s !== type) : [...prev, type]));
  };

  const now = new Date();
  const linkedReminder = reminders.find((item) => item.id === linkedReminderId);
  const filteredReminders = reminders.filter((r) => {
    const matchesSearch =
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.description ? r.description.toLowerCase().includes(searchQuery.toLowerCase()) : false);
    const matchesCategory = filterCategory === "All" || r.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  const byBucket = (bucket: TabValue) =>
    bucket === "all" ? filteredReminders : filteredReminders.filter((r) => reminderBucket(r, now) === bucket);

  const counts: Record<TabValue, number> = {
    upcoming: byBucket("upcoming").length,
    overdue: byBucket("overdue").length,
    snoozed: byBucket("snoozed").length,
    completed: byBucket("completed").length,
    all: filteredReminders.length,
  };

  const sortForTab = (list: Reminder[]) =>
    [...list].sort((a, b) => {
      const da = new Date(`${a.due_date}T${(a.due_time || "09:00:00").slice(0, 8)}`).getTime();
      const dbTime = new Date(`${b.due_date}T${(b.due_time || "09:00:00").slice(0, 8)}`).getTime();
      return da - dbTime;
    });

  const renderReminder = (item: Reminder) => (
    <ReminderCard
      key={item.id}
      reminder={item}
      onComplete={() => handleComplete(item.id)}
      onEdit={() => openEdit(item)}
      onDelete={() => handleDelete(item.id)}
      onSnooze={(hours) => handleSnooze(item.id, hours)}
      onDuplicate={() => handleDuplicate(item)}
    />
  );

  const renderGrid = (bucket: TabValue, emptyMessage: string) => {
    const list = sortForTab(byBucket(bucket));
    return list.length === 0 ? (
      <div className="rounded-2xl border border-dashed bg-card px-4 py-10 text-center">
        <BellRing aria-hidden className="mx-auto mb-3 h-5 w-5 text-muted-foreground" />
        <p className="font-semibold">{searchQuery || filterCategory !== "All" ? "No matches" : emptyMessage}</p>
        {(searchQuery || filterCategory !== "All") ? (
          <Button variant="ghost" className="mt-2" onClick={() => { setSearchQuery(""); setFilterCategory("All"); }}>Clear filters</Button>
        ) : bucket === "upcoming" ? (
          <Button variant="outline" className="mt-3" onClick={() => { resetForm(); setIsDialogOpen(true); }}>Create a reminder</Button>
        ) : null}
      </div>
    ) : (
      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{list.map(renderReminder)}</div>
    );
  };

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load reminders</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading your reminders. Your data hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchReminders}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reminders</h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">Set a due date for follow-ups, renewals, and anything you need to remember.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/calendar"><CalendarDays aria-hidden className="mr-2 h-4 w-4" /> Calendar</Link></Button>
          <Button onClick={() => { resetForm(); setIsDialogOpen(true); }}>
            <Plus aria-hidden className="mr-2 h-4 w-4" /> New Reminder
          </Button>
        </div>
      </div>

      {notifPermission === "default" && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-card p-4 rounded-xl border border-border/50">
          <BellRing className="w-5 h-5 text-primary shrink-0" />
          <p className="text-sm text-muted-foreground flex-1">
            Reminders can alert you while FlowSync is open. Enable browser notifications to see them outside the active tab.
          </p>
          <Button size="sm" onClick={enableNotifications}>Enable browser notifications</Button>
        </div>
      )}
      {notifPermission === "denied" && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-card p-4 rounded-xl border border-destructive/30">
          <BellOff className="w-5 h-5 text-destructive shrink-0" />
          <p className="text-sm text-muted-foreground flex-1">
            Browser notifications are blocked for this site. To enable them, allow notifications in your
            browser&apos;s site settings, then reload this page.
          </p>
          <Button size="sm" variant="outline" onClick={enableNotifications}>Enable browser notifications</Button>
        </div>
      )}
      {notifPermission === "unsupported" && (
        <div className="flex items-center gap-3 bg-card p-4 rounded-xl border border-border/50">
          <BellOff className="w-5 h-5 text-muted-foreground shrink-0" />
          <p className="text-sm text-muted-foreground">
            This browser does not support notifications, so reminders can only alert you inside the app.
          </p>
        </div>
      )}

      {linkedReminderId && !loading ? (
        <section className="max-w-xl space-y-3" aria-label="Linked reminder">
          <Button asChild variant="ghost" size="sm"><Link to="/reminders"><ArrowLeft aria-hidden className="mr-2 h-4 w-4" /> All reminders</Link></Button>
          {linkedReminder ? renderReminder(linkedReminder) : <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">This reminder is unavailable in the current workspace. It may have been deleted or belong to another workspace.</p>}
        </section>
      ) : <>
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-card p-3 rounded-2xl border border-border/50">
        <div className="relative w-full sm:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input aria-label="Search reminders" placeholder="Search reminders..." className="pl-9" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
        </div>
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger aria-label="Filter reminders by category" className="w-full sm:w-48">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Categories</SelectItem>
            {CATEGORIES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)} className="flex-1 flex flex-col">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
            <TabsTrigger className="min-h-10" value="upcoming">
              Upcoming
              {counts.upcoming > 0 && <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-xs">{counts.upcoming}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="overdue" className="min-h-10 text-destructive data-[state=active]:text-destructive">
              Overdue
              {counts.overdue > 0 && (
                <Badge variant="destructive" className="ml-2 px-1.5 py-0 text-xs">{counts.overdue}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger className="min-h-10" value="snoozed">
              Snoozed
              {counts.snoozed > 0 && <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-xs">{counts.snoozed}</Badge>}
            </TabsTrigger>
            <TabsTrigger className="min-h-10" value="completed">
              Completed
              {counts.completed > 0 && <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-xs">{counts.completed}</Badge>}
            </TabsTrigger>
            <TabsTrigger className="min-h-10" value="all">
              All
              {counts.all > 0 && <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-xs">{counts.all}</Badge>}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upcoming" className="flex-1 mt-4">
            {renderGrid("upcoming", "No upcoming reminders.")}
          </TabsContent>
          <TabsContent value="overdue" className="flex-1 mt-4">
            {renderGrid("overdue", "Nothing overdue. You're all caught up.")}
          </TabsContent>
          <TabsContent value="snoozed" className="flex-1 mt-4">
            {renderGrid("snoozed", "No snoozed reminders.")}
          </TabsContent>
          <TabsContent value="completed" className="flex-1 mt-4">
            {renderGrid("completed", "No completed reminders.")}
          </TabsContent>
          <TabsContent value="all" className="flex-1 mt-4">
            {renderGrid("all", "No reminders yet.")}
          </TabsContent>
        </Tabs>
      )}
      </>}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Reminder" : "Create Reminder"}</DialogTitle>
            <DialogDescription>Set a date, then choose whether to get an alert before it’s due.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="reminder-title">Title</Label>
              <Input id="reminder-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cancel Adobe Subscription" />
            </div>
            <div className="grid gap-3 min-[380px]:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="reminder-date">Due Date</Label>
                <Input id="reminder-date" className="min-w-0" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="reminder-time">Due Time (Optional)</Label>
                <Input id="reminder-time" className="min-w-0" type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-3 min-[380px]:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="reminder-category">Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="reminder-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Personal">Personal</SelectItem>
                    <SelectItem value="Subscription">Subscription</SelectItem>
                    <SelectItem value="Payment">Payment</SelectItem>
                    <SelectItem value="Meeting">Meeting</SelectItem>
                    <SelectItem value="Follow-up">Follow-up</SelectItem>
                    <SelectItem value="Business">Business</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="reminder-priority">Priority</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger id="reminder-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Colour</Label>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Reminder colour">
                {REMINDER_COLOR_KEYS.map((key) => {
                  const selected = colorKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      title={REMINDER_COLORS[key].label}
                      aria-label={REMINDER_COLORS[key].label}
                      onClick={() => setColorKey(key)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${REMINDER_COLORS[key].swatch} ${selected ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : "opacity-70 hover:opacity-100"}`}
                    >
                      {selected && <Check className="w-4 h-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-2">
              <p className="text-sm font-medium" id="reminder-alerts">When to notify</p>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="reminder-alerts">
                {SCHEDULE_TYPES.map((type) => (
                  <Button
                    key={type}
                    type="button"
                    size="sm"
                    variant={schedules.includes(type) ? "secondary" : "outline"}
                    aria-pressed={schedules.includes(type)}
                    onClick={() => toggleSchedule(type)}
                  >
                    {schedules.includes(type) && <Check aria-hidden className="mr-1 h-3.5 w-3.5" />}
                    {type}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="reminder-repeat">Repeat</Label>
              <Select value={repeatType} onValueChange={setRepeatType}>
                <SelectTrigger id="reminder-repeat"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="None">Notify Once</SelectItem>
                  <SelectItem value="Daily">Repeat Daily</SelectItem>
                  <SelectItem value="Weekly">Repeat Weekly</SelectItem>
                  <SelectItem value="Monthly">Repeat Monthly</SelectItem>
                  <SelectItem value="Yearly">Repeat Yearly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="reminder-description">Description / Notes</Label>
              <Textarea id="reminder-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add any extra details here..." className="h-20" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !title.trim() || !dueDate}>{saving ? "Saving…" : "Save Reminder"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

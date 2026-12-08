import { flowSyncMarkUrl } from "@/lib/flowSyncBrand";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Video, Clock, MoreHorizontal, Link as LinkIcon, FileText, Trash2, Edit2, X, Bell, BellOff, BellRing, Repeat, Sparkles, ArrowRight, CalendarOff } from "lucide-react";
import { toast } from "sonner";
import { format, addDays, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isSameMonth, isSameDay, addMonths, subMonths, addWeeks, subWeeks } from "date-fns";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import { effectiveStatus } from "@/lib/integrations";
import type { IntegrationRecord } from "@/lib/database.types";
import { calendarEventStart, calendarReminderDelay } from "@/lib/calendarTime";
import { occurrenceStarts } from "@/lib/recurrence";
import { copyToClipboard } from "@/lib/utils";
import { parseCalendarLinkDate, reminderPath } from "@/components/reminders/reminderLinks";

type EventType = "Meeting" | "Event" | "Deadline" | "Milestone" | "Task" | "Reminder";
type ReminderOffset = "5m" | "15m" | "30m" | "1h" | "none";
type RepeatFreq = "none" | "daily" | "weekly" | "monthly";

interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  /** Start of the (base) event. For an opened occurrence this is the occurrence start. */
  date: Date;
  endDate?: Date;
  time: string;
  /** Closest duration option label, derived from end_time − start_time. */
  duration: string;
  /** Real duration in minutes, derived from end_time − start_time. */
  durationMinutes: number;
  type: EventType;
  /** 'event' = a calendar_events row; 'reminder' = a reminders row (different API). */
  source: "event" | "reminder";
  link?: string;
  participants?: string[];
  participantDetails?: any[];
  /** Persisted reminder_offset ('5m' | '15m' | '30m' | '1h' | 'none'). */
  reminder?: ReminderOffset;
  status?: "Upcoming" | "In Progress" | "Completed" | "Cancelled" | string;
  project_id?: string;
  channel_id?: string;
  is_recurring?: boolean;
  recurrence?: { freq: "daily" | "weekly" | "monthly" } | null;
  /** Form-friendly mirror of recurrence. */
  repeat?: RepeatFreq;
}

interface Occurrence {
  event: CalendarEvent;
  date: Date;
  key: string;
}

/**
 * Approved leave request (db.leaveRequests contract). Leave is rendered as
 * read-only all-day "Out of office" entries in a SEPARATE model from events —
 * leave rows are never calendar_events, so no event mutation path (edit /
 * delete / duplicate / complete) can ever touch them.
 */
interface LeaveRequest {
  id: string;
  workspace_id: string;
  user_id: string;
  leave_type_id: string;
  start_date: string; // 'YYYY-MM-DD'
  end_date: string; // 'YYYY-MM-DD'
  half_day_start?: boolean | null;
  half_day_end?: boolean | null;
  days_count: number;
  reason?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approver_id?: string | null;
  decision_note?: string | null;
  type_name?: string;
  user_name?: string;
}

/** Equivalent of leaveCoversDate from src/lib/leave.ts (inlined). */
function leaveCoversDate(request: LeaveRequest, dateKey: string): boolean {
  return request.status === 'approved' && request.start_date <= dateKey && dateKey <= request.end_date;
}

function leaveFirstName(request: LeaveRequest): string {
  return (request.user_name || 'Team member').trim().split(/\s+/)[0];
}

function leaveChipLabel(request: LeaveRequest): string {
  return `${leaveFirstName(request)} · ${request.type_name || 'Leave'}`;
}

function isHalfDayOn(request: LeaveRequest, dateKey: string): boolean {
  return (dateKey === request.start_date && !!request.half_day_start) ||
    (dateKey === request.end_date && !!request.half_day_end);
}

function formatLeaveDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  return Number.isNaN(d.getTime()) ? dateKey : format(d, 'MMM d, yyyy');
}

// Reminder offset in milliseconds ('none' intentionally absent)
const REMINDER_OFFSETS: Record<string, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
};

const DURATION_OPTIONS: { value: string; minutes: number }[] = [
  { value: "15m", minutes: 15 },
  { value: "30m", minutes: 30 },
  { value: "45m", minutes: 45 },
  { value: "1h", minutes: 60 },
  { value: "2h", minutes: 120 },
  { value: "All Day", minutes: 24 * 60 },
];

function durationToMinutes(duration?: string): number {
  const opt = DURATION_OPTIONS.find(o => o.value === duration);
  return opt ? opt.minutes : 30;
}

/** Map a real minute count to the closest duration option label. */
function minutesToDurationLabel(minutes: number): string {
  let best = DURATION_OPTIONS[1];
  let bestDiff = Infinity;
  for (const opt of DURATION_OPTIONS) {
    const diff = Math.abs(opt.minutes - minutes);
    if (diff < bestDiff) { bestDiff = diff; best = opt; }
  }
  return best.value;
}

/** Derive duration from a row's real start/end — never a hardcoded value. */
function deriveDuration(start: Date, end?: Date | null): { label: string; minutes: number } {
  if (!end) return { label: "30m", minutes: 30 };
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return { label: "30m", minutes: 30 };
  return { label: minutesToDurationLabel(minutes), minutes };
}

function normalizeReminderOffset(value: any): ReminderOffset {
  if (value === "None") return "none";
  if (value === "5m" || value === "15m" || value === "30m" || value === "1h" || value === "none") return value;
  return "15m"; // default only when the stored value is absent/unknown
}

/** Map a calendar_events row (as returned by db.calendar) to the page model. */
function mapDbEvent(e: any, prev?: CalendarEvent): CalendarEvent {
  const start = new Date(e.start_time);
  const end = e.end_time ? new Date(e.end_time) : undefined;
  const { label, minutes } = deriveDuration(start, end);
  const participants = e.calendar_event_participants
    ? e.calendar_event_participants.map((p: any) => p.user_id)
    : (prev?.participants ?? []);
  return {
    id: e.id,
    title: e.title,
    description: e.description || '',
    date: start,
    endDate: end,
    time: format(start, 'HH:mm'),
    duration: label,
    durationMinutes: minutes,
    type: e.type || 'Meeting',
    source: 'event',
    link: e.meeting_link || '',
    participants,
    participantDetails: e.calendar_event_participants ?? prev?.participantDetails ?? [],
    reminder: normalizeReminderOffset(e.reminder_offset),
    status: e.status || 'Upcoming',
    project_id: e.project_id ?? undefined,
    channel_id: e.channel_id ?? undefined,
    is_recurring: !!e.is_recurring,
    recurrence: e.recurrence ?? null,
    repeat: (e.recurrence?.freq as RepeatFreq) || 'none',
  };
}

/** Map a reminders row (as returned by db.reminders.list) to the page model. */
function mapReminder(r: any): CalendarEvent {
  const date = new Date(`${r.due_date}T${r.due_time || '00:00:00'}`);
  return {
    id: r.id,
    title: r.title,
    description: r.description || '',
    date,
    time: r.due_time ? String(r.due_time).substring(0, 5) : 'All Day',
    duration: '',
    durationMinutes: 0,
    type: 'Reminder',
    source: 'reminder',
    link: '',
    participants: [],
    participantDetails: [],
    reminder: 'none',
    status: r.status,
    project_id: r.project_id ?? undefined,
    channel_id: undefined,
    is_recurring: false,
    recurrence: null,
    repeat: 'none',
  };
}

// Shared motion preset — same spring as Payroll/Billing/Index (M3 motion tokens).
const spring = { type: "spring" as const, stiffness: 320, damping: 28, duration: 0.24 };

const emptyEventForm = (): Partial<CalendarEvent> => ({
  title: "", description: "", link: "", date: new Date(), time: "10:00",
  duration: "30m", durationMinutes: 30, type: "Meeting", source: "event",
  participants: [], reminder: "15m", repeat: "none", status: "Upcoming",
});

export default function Calendar() {
  const { activeWorkspace, userProfile } = useWorkspace();
  return <CalendarWorkspace key={`${activeWorkspace?.id ?? ""}:${userProfile?.id ?? ""}`} />;
}

function CalendarWorkspace() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("view");
  const view = requestedView === "Week" || requestedView === "Day" || requestedView === "Agenda"
    ? requestedView : "Month";
  const requestedDay = params.get('date');
  const requestedReminder = params.get('reminder');
  const requestedEvent = params.get('event');
  const reduceMotion = useReducedMotion();
  const { activeWorkspace, teamMembers, userProfile, userRole } = useWorkspace();
  const [currentDate, setCurrentDate] = useState(() => parseCalendarLinkDate(requestedDay) ?? new Date());

  const [notifPermission, setNotifPermission] = useState<NotificationPermission>('default');

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  // Approved leave for the workspace — separate read-only model, never mixed
  // into `events` (see LeaveRequest note above).
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);
  const [isLeaveDetailsOpen, setIsLeaveDetailsOpen] = useState(false);
  const [projects, setProjects] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [eventToDelete, setEventToDelete] = useState<CalendarEvent | null>(null);
  const [googleCalendarRecord, setGoogleCalendarRecord] = useState<IntegrationRecord | null>(null);

  // Map of eventId -> timeout ids for pending reminders

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const eventOpener = useRef<HTMLElement | null>(null);
  const viewTrigger = useRef<HTMLButtonElement | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [newEvent, setNewEvent] = useState<Partial<CalendarEvent>>(emptyEventForm());

  const openedCalendarLink = useRef<string | null>(null);
  useEffect(() => {
    openedCalendarLink.current = null;
    setIsDetailsOpen(false);
    const date = parseCalendarLinkDate(requestedDay);
    if (date) {
      setCurrentDate(date);

    }
  }, [requestedDay, requestedReminder, requestedEvent]);

  useEffect(() => {
    const id = requestedReminder || requestedEvent;
    const source = requestedReminder ? 'reminder' : 'event';
    const key = `${source}:${id}`;
    if (!id || openedCalendarLink.current === key) return;
    const linked = events.find(event => event.source === source && event.id === id);
    if (!linked) return;
    openedCalendarLink.current = key;
    eventOpener.current = null;
    setCurrentDate(linked.date);
    setSelectedEvent(linked);
    setIsDetailsOpen(true);
  }, [events, requestedReminder, requestedEvent]);

  useEffect(() => {
    const fetchEvents = async () => {
      if (!activeWorkspace?.id) return;
      try {
        const [data, projData, chanData, remindersData, leaveData] = await Promise.all([
          db.calendar.list(activeWorkspace.id),
          db.projects.list(activeWorkspace.id).catch(() => []),
          db.channels.list(activeWorkspace.id).catch(() => []),
          userProfile?.id
            ? db.reminders.list(activeWorkspace.id, userProfile.id).catch(() => [])
            : Promise.resolve([] as any[]),
          // Failure-isolated like reminders: a leave-load failure must not
          // break the calendar — log it and continue with no leave entries.
          db.leaveRequests.list(activeWorkspace.id, { status: 'approved' }).catch((err: any) => {
            console.error("Error fetching approved leave for calendar:", err);
            return [] as any[];
          }),
        ]);
        if (projData) setProjects(projData);
        if (chanData) setChannels(chanData);
        setLeaveRequests((leaveData as any[]) as LeaveRequest[]);

        const eventsList = (data as any[]).map((e: any) => mapDbEvent(e));
        // Only real reminders render alongside real calendar events — no
        // synthesised task items. Completed reminders are managed on the
        // Reminders page, so they stay off the calendar.
        const remindersList: CalendarEvent[] = (remindersData as any[])
          .filter((r: any) => (r.status || '').toLowerCase() !== 'completed')
          .map((r: any) => mapReminder(r));

        setEvents([...eventsList, ...remindersList]);
      } catch (err: any) {
        console.error("Error fetching events:", err);
        toast.error(err.message || 'Failed to fetch events');
      }
    };
    fetchEvents();
  }, [activeWorkspace?.id, userProfile?.id]);

  // Google Calendar integration state for the sync banner — failure to load
  // renders the not-connected variant.
  useEffect(() => {
    if (!activeWorkspace?.id) return;
    let cancelled = false;
    db.integrations
      .get(activeWorkspace.id, 'google_calendar')
      .then((record) => {
        if (!cancelled) setGoogleCalendarRecord(record);
      })
      .catch(() => {
        if (!cancelled) setGoogleCalendarRecord(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id]);

  // Request notification permission on mount
  useEffect(() => {
    if ('Notification' in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  // In-app reminders are scheduled only while Calendar is open. Long
  // delays are checked again instead of overflowing a browser timer.
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const schedule = () => {
      timers.forEach(clearTimeout);
      timers = [];
      events.forEach(event => {
        if (event.source !== 'event' || !event.reminder || event.reminder === 'none') return;
        if (event.status === 'Completed' || event.status === 'Cancelled') return;
        const offset = REMINDER_OFFSETS[event.reminder];
        if (!offset) return;
        const delay = calendarReminderDelay(event.date, offset);
        if (delay === null) return;

        timers.push(setTimeout(() => {
          const title = `Reminder: ${event.title}`;
          const body = `Starts in ${event.reminder === '1h' ? '1 hour' : event.reminder?.replace('m', ' min')} at ${event.time}`;
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(title, { body, icon: flowSyncMarkUrl, tag: `event-${event.id}` });
          }
          toast(title, { description: body });
        }, delay));
      });
    };
    schedule();
    const rescan = setInterval(schedule, 60 * 60 * 1000);
    return () => {
      clearInterval(rescan);
      timers.forEach(clearTimeout);
    };
  }, [events]);

  const requestNotificationPermission = async () => {
    if (!('Notification' in window)) {
      toast.error("Your browser does not support notifications.");
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPermission(result);
    if (result === 'granted') toast.success("Notifications enabled! You'll receive event reminders.");
    else if (result === 'denied') toast.error("Notifications blocked. Enable them in your browser settings.");
  };

  const setCalendarPosition = (nextView: string, date?: Date, replace = false) => {
    setParams(previous => {
      const nextParams = new URLSearchParams(previous);
      if (nextView === "Month") nextParams.delete("view");
      else nextParams.set("view", nextView);
      if (date) {
        nextParams.set("date", format(date, "yyyy-MM-dd"));
        // A deliberate calendar navigation closes a previously linked event.
        nextParams.delete("event");
        nextParams.delete("reminder");
      }
      return nextParams;
    }, { replace });
  };

  const next = () => {
    if (view === "Month") setCalendarPosition(view, addMonths(currentDate, 1), true);
    else if (view === "Week") setCalendarPosition(view, addWeeks(currentDate, 1), true);
    else if (view === "Day") setCalendarPosition(view, addDays(currentDate, 1), true);
  };

  const prev = () => {
    if (view === "Month") setCalendarPosition(view, subMonths(currentDate, 1), true);
    else if (view === "Week") setCalendarPosition(view, subWeeks(currentDate, 1), true);
    else if (view === "Day") setCalendarPosition(view, subDays(currentDate, 1), true);
  };

  /** Merge a row returned by db.calendar into local state (no full refetch). */
  const mergeEventRow = (row: any, fallback?: CalendarEvent): CalendarEvent => {
    const prev = fallback ?? events.find(e => e.id === row?.id);
    const mapped = mapDbEvent(row, prev);
    setEvents(prevEvents => prevEvents.map(e => e.id === mapped.id ? mapped : e));
    return mapped;
  };

  /** Open the details dialog. For an occurrence, details show that occurrence's
   *  date/time, but actions resolve to the base event (the series). */
  const openDetails = (event: CalendarEvent, occurrenceDate?: Date, opener?: HTMLElement | null) => {
    eventOpener.current = opener ?? null;
    if (occurrenceDate && event.source === 'event') {
      setSelectedEvent({ ...event, date: occurrenceDate, time: format(occurrenceDate, 'HH:mm') });
    } else {
      setSelectedEvent(event);
    }
    setIsDetailsOpen(true);
  };

  const handleSaveEvent = async () => {
    if (!newEvent.title) {
      toast.error("Title is required.");
      return;
    }
    if (newEvent.type === 'Meeting' && newEvent.link) {
      try {
        new URL(newEvent.link);
      } catch (e) {
        toast.error("Please enter a valid meeting link (e.g. https://meet.google.com/...)");
        return;
      }
    }

    const startTime = calendarEventStart(newEvent.date, newEvent.time);
    if (!startTime) {
      toast.error("Choose a valid date and time.");
      return;
    }

    try {
      if (!activeWorkspace?.id) return;

      // Real duration: end = start + the chosen duration (never hardcoded).
      const durationMinutes = durationToMinutes(newEvent.duration);
      const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

      const repeat: RepeatFreq = newEvent.repeat || 'none';
      const payload: Record<string, any> = {
        title: newEvent.title,
        description: newEvent.description,
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        type: newEvent.type,
        meeting_link: newEvent.link,
        status: newEvent.status || 'Scheduled',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        project_id: newEvent.project_id || null,
        channel_id: newEvent.channel_id || null,
        reminder_offset: normalizeReminderOffset(newEvent.reminder),
        is_recurring: repeat !== 'none',
        recurrence: repeat !== 'none' ? { freq: repeat } : null,
      };

      if (newEvent.id) {
        const row = await db.calendar.update(newEvent.id, payload, newEvent.participants);
        if (row) mergeEventRow(row);
        else {
          const local: CalendarEvent = {
            ...(newEvent as CalendarEvent), date: startTime, endDate: endTime,
            durationMinutes, duration: minutesToDurationLabel(durationMinutes),
            reminder: payload.reminder_offset, is_recurring: payload.is_recurring,
            recurrence: payload.recurrence, repeat,
          };
          setEvents(prev => prev.map(e => e.id === local.id ? local : e));
        }
        toast.success("Event updated");
      } else {
        const res = await db.calendar.create({
          ...payload,
          workspace_id: activeWorkspace.id,
          organizer_id: userProfile?.id,
          created_by: userProfile?.id,
        }, newEvent.participants);
        const created = mapDbEvent(res, { ...(newEvent as CalendarEvent), date: startTime, endDate: endTime });
        setEvents(prev => [...prev, created]);
        toast.success("Event created" + (payload.reminder_offset !== 'none' ? ` — reminder set for ${payload.reminder_offset} before` : ''));
      }
      setIsAddOpen(false);
      setNewEvent(emptyEventForm());
    } catch (e: any) {
      toast.error(e.message || "Failed to save event");
    }
  };

  const handleDelete = async () => {
    if (!eventToDelete) return;
    const target = eventToDelete;
    try {
      if (target.source === 'reminder') {
        await db.reminders.delete(target.id);
        toast.success("Reminder deleted");
      } else {
        await db.calendar.delete(target.id);
        toast.success("Event deleted");
      }
      setEvents(prev => prev.filter(e => e.id !== target.id));
      if (selectedEvent?.id === target.id) setSelectedEvent(null);
      setEventToDelete(null);
      setIsDetailsOpen(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to delete");
    }
  };

  /** Duplicate — persisted through db.calendar with the real computed end_time. */
  const handleDuplicate = async (event: CalendarEvent) => {
    if (event.source === 'reminder') {
      toast.info("Reminders are managed on the Reminders page.");
      return;
    }
    if (!activeWorkspace?.id) return;
    try {
      const base = events.find(e => e.id === event.id) ?? event;
      const startTime = new Date(base.date);
      const endTime = new Date(startTime.getTime() + base.durationMinutes * 60000);
      const payload: Record<string, any> = {
        title: `${base.title} (Copy)`,
        description: base.description,
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        type: base.type,
        status: base.status,
        meeting_link: base.link,
        project_id: base.project_id || null,
        channel_id: base.channel_id || null,
        reminder_offset: normalizeReminderOffset(base.reminder),
        is_recurring: !!base.is_recurring,
        recurrence: base.recurrence ?? null,
        workspace_id: activeWorkspace.id,
        organizer_id: userProfile?.id,
        created_by: userProfile?.id,
      };
      const res = await db.calendar.create(payload, base.participants);
      const duplicated = mapDbEvent(res, { ...base, title: payload.title });
      setEvents(prev => [...prev, duplicated]);
      toast.success("Event duplicated");
    } catch (err: any) {
      toast.error(err.message || "Failed to duplicate event");
    }
  };

  /** Complete / Cancel — one persisted path shared by cards, agenda and details. */
  const handleSetStatus = async (event: CalendarEvent, status: 'Completed' | 'Cancelled') => {
    if (event.source === 'reminder') {
      if (status !== 'Completed') {
        toast.info("Reminders are managed on the Reminders page.");
        return;
      }
      try {
        const result: any = await db.reminders.complete(event.id);
        setEvents(prev => prev.filter(e => e.id !== event.id));
        if (result?.next) {
          const nextItem = mapReminder(result.next);
          setEvents(prev => [...prev, nextItem]);
        }
        if (selectedEvent?.id === event.id) setSelectedEvent(null);
        setIsDetailsOpen(false);
        toast.success("Reminder completed");
      } catch (err: any) {
        toast.error(err.message || "Failed to complete reminder");
      }
      return;
    }
    try {
      const row = await db.calendar.update(event.id, { status });
      if (row) {
        const merged = mergeEventRow(row);
        if (selectedEvent?.id === event.id) setSelectedEvent(merged);
      } else {
        setEvents(prev => prev.map(e => e.id === event.id ? { ...e, status } : e));
        if (selectedEvent?.id === event.id) setSelectedEvent({ ...selectedEvent, status });
      }
      toast.success(status === 'Completed' ? "Marked as complete" : "Event cancelled");
    } catch (err: any) {
      toast.error(err.message || `Failed to ${status === 'Completed' ? 'complete' : 'cancel'} event`);
    }
  };

  const handleEdit = (e: CalendarEvent) => {
    if (e.source === 'reminder') {
      // No second reminder editor — reminders are edited on their own page.
      navigate(reminderPath(e.id));
      return;
    }
    // Editing an occurrence edits the base event (the series).
    const base = events.find(x => x.id === e.id) ?? e;
    setNewEvent({ ...base });
    setIsAddOpen(true);
  };

  const handleJoinMeeting = (link?: string) => {
    if (!link) return;
    toast.success("Joining meeting...");
    setTimeout(() => {
      window.open(link, '_blank');
    }, 1000);
  };

  const projectName = (id?: string) => projects.find(p => p.id === id)?.name;
  const channelName = (id?: string) => channels.find(c => c.id === id)?.name;

  /** Approved leave covering a given calendar day (multi-day leave appears on every covered day). */
  const leaveForDay = (day: Date): LeaveRequest[] => {
    const key = format(day, 'yyyy-MM-dd');
    return leaveRequests.filter(r => leaveCoversDate(r, key));
  };

  const openLeaveDetails = (request: LeaveRequest) => {
    setSelectedLeave(request);
    setIsLeaveDetailsOpen(true);
  };

  /** The request reason is private: only the requester, the approver, or an
   *  admin-capable role may see it in the leave details view. */
  const canViewLeaveReason = (request: LeaveRequest): boolean =>
    !!userProfile?.id && (
      request.user_id === userProfile.id ||
      request.approver_id === userProfile.id ||
      userRole === 'Super Admin' || userRole === 'Owner' || userRole === 'Admin'
    );

  /** Read-only all-day "Out of office" chip for approved leave. Accent-toned
   *  semantic tokens keep it distinct from event chips (primary/destructive)
   *  and reminder chips (secondary). Clicking opens read-only leave details —
   *  there is deliberately no action menu / mutation path for leave. */
  const renderLeaveChip = (request: LeaveRequest, day: Date) => {
    const dateKey = format(day, 'yyyy-MM-dd');
    return (
      <div
        key={`leave-${request.id}-${dateKey}`}
        className="text-xs p-1 rounded truncate cursor-pointer bg-accent text-accent-foreground"
        title={`Out of office — ${request.user_name || 'Team member'} · ${request.type_name || 'Leave'}`}
        onClick={(ev) => { ev.stopPropagation(); openLeaveDetails(request); }}
      >
        <CalendarOff className="w-3 h-3 inline mr-1" />
        {leaveChipLabel(request)}{isHalfDayOn(request, dateKey) ? ' (half day)' : ''}
      </div>
    );
  };

  /** Expand events (incl. recurring series) into occurrences over a range. */
  const expandOccurrences = (rangeStart: Date, rangeEnd: Date): Occurrence[] => {
    const out: Occurrence[] = [];
    for (const ev of events) {
      if (ev.source === 'event' && ev.is_recurring) {
        try {
          const starts = occurrenceStarts(
            { start_time: ev.date.toISOString(), is_recurring: ev.is_recurring, recurrence: ev.recurrence ?? undefined },
            rangeStart, rangeEnd,
          );
          for (const d of starts) out.push({ event: ev, date: d, key: `${ev.id}@${d.toISOString()}` });
        } catch {
          if (ev.date >= rangeStart && ev.date < rangeEnd) out.push({ event: ev, date: ev.date, key: ev.id });
        }
      } else if (ev.date >= rangeStart && ev.date < rangeEnd) {
        out.push({ event: ev, date: ev.date, key: ev.id });
      }
    }
    return out;
  };

  const typeChipClass = (type: EventType) =>
    type === 'Meeting' ? 'bg-primary/10 text-primary' :
    type === 'Deadline' ? 'bg-destructive/10 text-destructive' :
    type === 'Reminder' ? 'bg-secondary text-secondary-foreground' :
    'bg-primary/10 text-primary';

  const typeBlockClass = (type: EventType) =>
    type === 'Meeting' ? 'bg-primary border border-primary text-primary-foreground z-10' :
    type === 'Deadline' ? 'bg-destructive border border-destructive text-destructive-foreground z-10' :
    type === 'Reminder' ? 'bg-secondary border border-border text-secondary-foreground z-10' :
    'bg-primary border border-primary/80 text-primary-foreground z-10';

  const statusBadgeClass = (status?: string) =>
    status === 'Completed' ? 'bg-primary/10 text-primary' :
    status === 'In Progress' ? 'bg-secondary text-secondary-foreground' :
    status === 'Cancelled' ? 'bg-destructive/10 text-destructive' :
    'bg-muted text-muted-foreground';

  /** Shared action menu for event cards, agenda rows and occurrences. */
  const renderActionMenu = (event: CalendarEvent, occurrenceDate?: Date) => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${event.title}`} className="h-8 w-8 text-muted-foreground">
          <MoreHorizontal className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => openDetails(event, occurrenceDate)}>
          <FileText className="w-4 h-4 mr-2" /> View Details
        </DropdownMenuItem>
        {event.source === 'reminder' ? (
          <>
            <DropdownMenuItem onClick={() => navigate(reminderPath(event.id))}>
              <ArrowRight className="w-4 h-4 mr-2" /> Open in Reminders
            </DropdownMenuItem>
            {event.status !== 'Completed' && (
              <DropdownMenuItem onClick={() => handleSetStatus(event, 'Completed')}>
                <Clock className="w-4 h-4 mr-2" /> Complete
              </DropdownMenuItem>
            )}
          </>
        ) : (
          <>
            <DropdownMenuItem onClick={() => handleEdit(event)}>
              <Edit2 className="w-4 h-4 mr-2" /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleDuplicate(event)}>
              <CalendarIcon className="w-4 h-4 mr-2" /> Duplicate
            </DropdownMenuItem>
            {event.status !== 'Completed' && (
              <DropdownMenuItem onClick={() => handleSetStatus(event, 'Completed')}>
                <Clock className="w-4 h-4 mr-2" /> Complete
              </DropdownMenuItem>
            )}
            {event.status !== 'Cancelled' && (
              <DropdownMenuItem onClick={() => handleSetStatus(event, 'Cancelled')}>
                <X className="w-4 h-4 mr-2" /> Cancel
              </DropdownMenuItem>
            )}
            {event.link && (
              <DropdownMenuItem onClick={() => copyToClipboard(event.link!).then(() => toast.success("Link copied"))}>
                <LinkIcon className="w-4 h-4 mr-2" /> Copy Link
              </DropdownMenuItem>
            )}
          </>
        )}
        <DropdownMenuItem className="text-destructive" onClick={(e) => { e.stopPropagation(); setEventToDelete(event); }}>
          <Trash2 className="w-4 h-4 mr-2" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderMonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);
    const rangeEnd = addDays(endDate, 1);
    const occurrences = expandOccurrences(startDate, rangeEnd);

    const rows = [];
    let days = [];
    let day = startDate;

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        const cloneDay = day;
        const dayOccurrences = occurrences.filter(o => isSameDay(o.date, cloneDay));
        const dayLeave = leaveForDay(cloneDay);
        const shownLeave = dayLeave.slice(0, 3);
        const shownOccurrences = dayOccurrences.slice(0, Math.max(0, 3 - shownLeave.length));
        const hiddenCount = (dayLeave.length - shownLeave.length) + (dayOccurrences.length - shownOccurrences.length);

        days.push(
          <div
            key={cloneDay.toString()}
            className={`min-h-[72px] min-w-0 p-1 sm:min-h-[100px] sm:p-2 border-r border-b border-border/50 transition-colors hover:bg-accent/50 ${!isSameMonth(cloneDay, monthStart) ? "text-muted-foreground bg-muted/30" : "bg-background/50"}`}
            onClick={() => setCalendarPosition("Day", cloneDay)}
          >
            <div className="flex justify-between items-start">
              <button
                type="button"
                aria-label={`Open ${format(cloneDay, "EEEE, MMMM d, yyyy")}`}
                className={`min-h-6 min-w-6 rounded-full text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${isSameDay(cloneDay, new Date()) ? "bg-primary text-primary-foreground" : ""}`}
                onClick={(e) => { e.stopPropagation(); setCalendarPosition("Day", cloneDay); }}
              >
                {format(cloneDay, "d")}
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {shownLeave.map((request) => renderLeaveChip(request, cloneDay))}
              {shownOccurrences.map((occ) => (
                <button type="button" key={occ.key} className={`block w-full text-left text-xs p-1 rounded truncate focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${typeChipClass(occ.event.type)}`} onClick={(ev) => { ev.stopPropagation(); openDetails(occ.event, occ.date, ev.currentTarget); }}>
                  {occ.event.source === 'reminder' ? <BellRing className="w-3 h-3 inline mr-1" /> : null}
                  {format(occ.date, 'HH:mm')} {occ.event.title}
                  {occ.event.is_recurring ? <Repeat className="w-3 h-3 inline ml-1" /> : null}
                </button>
              ))}
              {hiddenCount > 0 && (
                <div className="text-xs text-muted-foreground pl-1">+{hiddenCount} more</div>
              )}
            </div>
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }

    return (
      <div className="border border-border/50 rounded-xl overflow-hidden bg-card">
        <div className="grid grid-cols-7 bg-muted/50 border-b border-border/50">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
            <div key={d} className="py-2 text-center text-xs font-medium text-muted-foreground border-r border-border/50 last:border-0 sm:text-sm">{d}</div>
          ))}
        </div>
        {rows}
      </div>
    );
  };

  const renderAgendaView = () => {
    const startOfDay = (d: Date) => {
      const newD = new Date(d);
      newD.setHours(0, 0, 0, 0);
      return newD;
    };
    const rangeStart = startOfDay(new Date());
    const rangeEnd = addMonths(rangeStart, 3);
    const sortedOccurrences = expandOccurrences(rangeStart, rangeEnd)
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    // One agenda entry per covered day for each approved leave in range.
    type AgendaItem =
      | { kind: 'occurrence'; date: Date; key: string; occ: Occurrence }
      | { kind: 'leave'; date: Date; key: string; request: LeaveRequest };
    const agendaItems: AgendaItem[] = [
      ...sortedOccurrences.map((occ): AgendaItem => ({ kind: 'occurrence', date: occ.date, key: occ.key, occ })),
      ...leaveRequests.flatMap((request): AgendaItem[] => {
        const items: AgendaItem[] = [];
        const first = new Date(`${request.start_date}T12:00:00`);
        const last = new Date(`${request.end_date}T12:00:00`);
        if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return items;
        for (let d = first; d <= last; d = addDays(d, 1)) {
          if (d >= rangeStart && d < rangeEnd) {
            items.push({ kind: 'leave', date: new Date(d), key: `leave-${request.id}-${format(d, 'yyyy-MM-dd')}`, request });
          }
        }
        return items;
      }),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    return (
      <div className="space-y-4">
        {agendaItems.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground border border-dashed border-border/50 rounded-xl bg-background/50">
            No upcoming events.
          </div>
        ) : (
          agendaItems.map(item => {
            if (item.kind === 'leave') {
              const request = item.request;
              const dateKey = format(item.date, 'yyyy-MM-dd');
              return (
                <Card
                  key={item.key}
                  className="p-4 glass-panel hover:border-primary/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                  onClick={() => openLeaveDetails(request)}
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-accent text-accent-foreground">
                      <CalendarOff className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground flex items-center gap-2">
                        {request.user_name || 'Team member'} — Out of office
                        <Badge variant="secondary" className="text-[10px]">Leave</Badge>
                      </h3>
                      <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                        <span className="font-medium text-foreground">{format(item.date, 'MMM d, yyyy')}</span> • {request.type_name || 'Leave'} • All Day{isHalfDayOn(request, dateKey) ? ' (half day)' : ''}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatLeaveDate(request.start_date)} – {formatLeaveDate(request.end_date)} · {request.days_count} {request.days_count === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                  </div>
                </Card>
              );
            }
            const occ = item.occ;
            const event = occ.event;
            const displayEvent: CalendarEvent = { ...event, date: occ.date, time: format(occ.date, 'HH:mm') };
            return (
              <Card
                key={occ.key}
                className="p-4 glass-panel hover:border-primary/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                onClick={(e) => openDetails(event, occ.date, e.currentTarget.querySelector("h3 button"))}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${typeChipClass(event.type)}`}>
                    {event.type === 'Meeting' ? <Video className="w-6 h-6" /> : event.type === 'Reminder' ? <BellRing className="w-6 h-6" /> : <CalendarIcon className="w-6 h-6" />}
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground flex items-center gap-2">
                      <button type="button" className="text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={(e) => { e.stopPropagation(); openDetails(event, occ.date, e.currentTarget); }}>
                        {event.title}
                      </button>
                      {event.source === 'reminder' && <Badge variant="secondary" className="text-[10px]">Reminder</Badge>}
                      {event.is_recurring && <Repeat className="w-3.5 h-3.5 text-muted-foreground" />}
                    </h3>
                    <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                      <span className="font-medium text-foreground">{format(occ.date, 'MMM d, yyyy')}</span> • {format(occ.date, 'HH:mm')}{event.duration ? ` (${event.duration})` : ''}
                    </p>
                    {(projectName(event.project_id) || channelName(event.channel_id)) && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {projectName(event.project_id)}{projectName(event.project_id) && channelName(event.channel_id) ? ' • ' : ''}{channelName(event.channel_id) ? `#${channelName(event.channel_id)}` : ''}
                      </p>
                    )}
                    {event.description && <p className="text-sm text-muted-foreground mt-1">{event.description}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {event.type === 'Meeting' && event.link && (
                    <Button onClick={(e) => { e.stopPropagation(); handleJoinMeeting(event.link); }} className="bg-primary text-primary-foreground hover:bg-primary/90">
                      Join
                    </Button>
                  )}
                  {renderActionMenu(displayEvent, occ.date)}
                </div>
              </Card>
            );
          })
        )}
      </div>
    );
  };

  const renderWeekView = () => {
    const startDate = startOfWeek(currentDate);
    const days = [];
    for (let i = 0; i < 7; i++) {
      days.push(addDays(startDate, i));
    }
    const occurrences = expandOccurrences(startDate, addDays(startDate, 7));

    return (
      <div role="region" aria-label="Weekly schedule" tabIndex={0} className="isolate h-[min(65dvh,600px)] min-h-72 overflow-auto rounded-xl border border-border/50 bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
        <div className="min-w-[42rem]">
          <div className="sticky top-0 z-20 grid grid-cols-[3.75rem_repeat(7,minmax(0,1fr))] border-b border-border bg-card">
            <div className="sticky left-0 z-10 border-r border-border bg-card py-2 text-center text-sm font-medium text-muted-foreground">Time</div>
            {days.map(day => (
              <div key={day.toString()} className="py-2 text-center border-r border-border/50 last:border-0">
                <div className="text-xs text-muted-foreground uppercase">{format(day, 'EEE')}</div>
                <div className={`text-sm font-medium mt-1 inline-flex w-6 h-6 items-center justify-center rounded-full ${isSameDay(day, new Date()) ? 'bg-primary text-primary-foreground' : 'text-foreground'}`}>
                  {format(day, 'd')}
                </div>
              </div>
            ))}
          </div>
          {days.some(day => leaveForDay(day).length > 0) && (
            <div className="grid grid-cols-[3.75rem_repeat(7,minmax(0,1fr))] border-b border-border/50 bg-muted/30">
              <div className="sticky left-0 z-10 border-r border-border/50 bg-card py-1.5 text-center text-xs font-medium text-muted-foreground">All day</div>
              {days.map(day => (
                <div key={`leave-${day.toString()}`} className="p-1 space-y-1 border-r border-border/50 last:border-0">
                  {leaveForDay(day).map(request => renderLeaveChip(request, day))}
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-[3.75rem_repeat(7,minmax(0,1fr))]">
            <div className="sticky left-0 z-10 border-r border-border/50 bg-card">
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 text-xs text-muted-foreground text-right pr-2 pt-1">
                  {i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`}
                </div>
              ))}
            </div>
            {days.map(day => {
              const dayOccurrences = occurrences.filter(o => isSameDay(o.date, day));
              return (
                <div key={day.toString()} className="border-r border-border/50 relative last:border-0">
                  {Array.from({ length: 24 }).map((_, i) => (
                    <div key={i} className="h-16 border-b border-border/50 border-dashed" onClick={() => {
                      setNewEvent({ ...emptyEventForm(), date: day, time: `${i.toString().padStart(2, '0')}:00` });
                      setIsAddOpen(true);
                    }}></div>
                  ))}
                  {dayOccurrences.map(occ => {
                    const top = (occ.date.getHours() + occ.date.getMinutes() / 60) * 64;
                    const height = occ.event.source === 'event' ? Math.max(32, (occ.event.durationMinutes / 60) * 64) : 32;
                    return (
                      <button
                        type="button"
                        key={occ.key}
                        className={`absolute left-1 right-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring p-1 rounded-md text-xs cursor-pointer shadow-sm overflow-hidden ${typeBlockClass(occ.event.type)}`}
                        style={{ top: `${top}px`, height: `${height}px` }}
                        onClick={(e) => { e.stopPropagation(); openDetails(occ.event, occ.date, e.currentTarget); }}
                      >
                        <span className="block font-medium truncate">{occ.event.title}</span>
                        <span className="block text-[10px] opacity-90">{format(occ.date, 'HH:mm')}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderDayView = () => {
    const dayStart = new Date(currentDate); dayStart.setHours(0, 0, 0, 0);
    const dayOccurrences = expandOccurrences(dayStart, addDays(dayStart, 1));

    return (
      <div className="border border-border/50 rounded-xl overflow-hidden bg-card flex flex-col h-[600px]">
        <div className="bg-muted/50 border-b border-border/50 py-4 text-center">
          <div className="text-lg font-bold text-foreground">{format(currentDate, 'EEEE, MMMM d, yyyy')}</div>
        </div>
        {leaveForDay(currentDate).length > 0 && (
          <div className="border-b border-border/50 bg-muted/30 px-4 py-2 space-y-1">
            {leaveForDay(currentDate).map(request => renderLeaveChip(request, currentDate))}
          </div>
        )}
        <div className="flex-1 overflow-y-auto relative">
          <div className="flex min-h-[800px]">
            <div className="w-20 border-r border-border/50 shrink-0">
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 text-xs text-muted-foreground text-right pr-2 pt-1">
                  {i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`}
                </div>
              ))}
            </div>
            <div className="flex-1 relative">
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 border-dashed" onClick={() => {
                  setNewEvent({ ...emptyEventForm(), date: currentDate, time: `${i.toString().padStart(2, '0')}:00` });
                  setIsAddOpen(true);
                }}></div>
              ))}
              {dayOccurrences.map(occ => {
                const top = (occ.date.getHours() + occ.date.getMinutes() / 60) * 64;
                const height = occ.event.source === 'event' ? Math.max(48, (occ.event.durationMinutes / 60) * 64) : 48;
                return (
                  <button
                    type="button"
                    key={occ.key}
                    className={`absolute left-2 right-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring p-2 rounded-lg cursor-pointer shadow-md ${typeBlockClass(occ.event.type)}`}
                    style={{ top: `${top}px`, height: `${height}px` }}
                    onClick={(e) => { e.stopPropagation(); openDetails(occ.event, occ.date, e.currentTarget); }}
                  >
                    <span className="block font-medium">{occ.event.title}</span>
                    <span className="block text-xs opacity-90 mt-1">{format(occ.date, 'HH:mm')}{occ.event.duration ? ` (${occ.event.duration})` : ''} - {occ.event.type}</span>
                    {occ.event.description && <span className="block text-xs opacity-80 mt-1 truncate">{occ.event.description}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderEventCard = (event: CalendarEvent) => (
    <motion.div
      key={event.id}
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
    >
    <Card
      className="p-4 glass-panel hover:border-primary/50 transition-colors flex flex-col gap-3 cursor-pointer"
      onClick={(e) => openDetails(event, undefined, e.currentTarget.querySelector("h3 button"))}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${typeChipClass(event.type)}`}>
            {event.type === 'Meeting' ? <Video className="w-4 h-4" /> : event.type === 'Reminder' ? <BellRing className="w-4 h-4" /> : <CalendarIcon className="w-4 h-4" />}
          </div>
          <div>
            <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5">
              <button type="button" className="text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={(e) => { e.stopPropagation(); openDetails(event, undefined, e.currentTarget); }}>
                {event.title}
              </button>
              {event.is_recurring && <Repeat className="w-3 h-3 text-muted-foreground" />}
            </h4>
            <p className="text-xs text-muted-foreground">
              {format(event.date, 'MMM d, yyyy')} • {event.time}
            </p>
            {(projectName(event.project_id) || channelName(event.channel_id)) && (
              <p className="text-xs text-muted-foreground">
                {projectName(event.project_id)}{projectName(event.project_id) && channelName(event.channel_id) ? ' • ' : ''}{channelName(event.channel_id) ? `#${channelName(event.channel_id)}` : ''}
              </p>
            )}
          </div>
        </div>
        {renderActionMenu(event)}
      </div>

      <div className="flex items-center justify-between mt-1">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${statusBadgeClass(event.status)}`}>
            {event.status || 'Upcoming'}
          </span>
          <span className="text-[10px] text-muted-foreground px-2 py-0.5 bg-muted rounded-full">
            {event.type}
          </span>
          {event.source === 'event' && event.reminder && event.reminder !== 'none' && (
            <span className="text-[10px] flex items-center gap-0.5 text-muted-foreground px-2 py-0.5 bg-muted rounded-full">
              <Bell className="w-2.5 h-2.5" /> {event.reminder}
            </span>
          )}
        </div>
        {event.type === 'Meeting' && event.link && (
          <Button size="sm" className="h-7 text-xs bg-primary text-primary-foreground" onClick={(e) => { e.stopPropagation(); handleJoinMeeting(event.link); }}>
            Join
          </Button>
        )}
      </div>
    </Card>
    </motion.div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Calendar</h1>
          <p className="text-muted-foreground text-lg">Manage your schedule, meetings, and events.</p>
          <div className="flex items-center gap-2 mt-2">
            {'Notification' in window && (
              notifPermission === 'granted' ? (
                <Badge variant="secondary" className="gap-1 text-primary bg-primary/10 border-primary/20 text-xs">
                  <Bell className="w-3 h-3" /> Reminders On
                </Badge>
              ) : notifPermission === 'denied' ? (
                <Badge variant="secondary" className="gap-1 text-destructive bg-destructive/10 border-destructive/20 text-xs">
                  <BellOff className="w-3 h-3" /> Notifications Blocked
                </Badge>
              ) : (
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={requestNotificationPermission}>
                  <Bell className="w-3 h-3" /> Enable Reminders
                </Button>
              )
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={view} onValueChange={nextView => setCalendarPosition(nextView)}>
            <SelectTrigger ref={viewTrigger} aria-label="Calendar view" className="w-32 bg-background/50 border-border/50">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Month">Month View</SelectItem>
              <SelectItem value="Week">Week View</SelectItem>
              <SelectItem value="Day">Day View</SelectItem>
              <SelectItem value="Agenda">Agenda View</SelectItem>
            </SelectContent>
          </Select>

          <Dialog open={isAddOpen} onOpenChange={(open) => {
            setIsAddOpen(open);
            if (!open) setNewEvent(emptyEventForm());
          }}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2">
                <Plus className="w-4 h-4" /> Create
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>{newEvent.id ? 'Edit Event' : 'Create New Event'}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label id="calendar-event-type-label" htmlFor="calendar-event-type">Type</Label>
                    <Select value={newEvent.type} onValueChange={(v: any) => setNewEvent({ ...newEvent, type: v })}>
                      <SelectTrigger id="calendar-event-type" aria-labelledby="calendar-event-type-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Meeting">Meeting</SelectItem>
                        <SelectItem value="Event">Event</SelectItem>
                        <SelectItem value="Deadline">Deadline</SelectItem>
                        <SelectItem value="Milestone">Milestone</SelectItem>
                        <SelectItem value="Task">Task</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label id="calendar-event-status-label" htmlFor="calendar-event-status">Status</Label>
                    <Select value={newEvent.status || "Upcoming"} onValueChange={(v: any) => setNewEvent({ ...newEvent, status: v })}>
                      <SelectTrigger id="calendar-event-status" aria-labelledby="calendar-event-status-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Upcoming">Upcoming</SelectItem>
                        <SelectItem value="In Progress">In Progress</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                        <SelectItem value="Cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="calendar-event-title">Title <span aria-hidden="true">*</span></Label>
                  <Input id="calendar-event-title" required value={newEvent.title} onChange={e => setNewEvent({ ...newEvent, title: e.target.value })} placeholder="e.g. Weekly Sync" />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="calendar-event-description">Description</Label>
                  <Input id="calendar-event-description" value={newEvent.description} onChange={e => setNewEvent({ ...newEvent, description: e.target.value })} placeholder="Agenda or notes..." />
                </div>

                {newEvent.type === 'Meeting' && (
                  <div className="space-y-2">
                    <Label htmlFor="calendar-event-link">Meeting Link</Label>
                    <Input id="calendar-event-link" value={newEvent.link} onChange={e => setNewEvent({ ...newEvent, link: e.target.value })} placeholder="https://meet.google.com/..." />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label id="calendar-event-project-label" htmlFor="calendar-event-project">Project (Optional)</Label>
                    <Select value={newEvent.project_id || "none"} onValueChange={v => setNewEvent({ ...newEvent, project_id: v === "none" ? undefined : v })}>
                      <SelectTrigger id="calendar-event-project" aria-labelledby="calendar-event-project-label">
                        <SelectValue placeholder="Select project..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {projects.map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label id="calendar-event-channel-label" htmlFor="calendar-event-channel">Channel (Optional)</Label>
                    <Select value={newEvent.channel_id || "none"} onValueChange={v => setNewEvent({ ...newEvent, channel_id: v === "none" ? undefined : v })}>
                      <SelectTrigger id="calendar-event-channel" aria-labelledby="calendar-event-channel-label">
                        <SelectValue placeholder="Select channel..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {channels.map(c => (
                          <SelectItem key={c.id} value={c.id}># {c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="calendar-event-date">Date</Label>
                    <Input
                      id="calendar-event-date"
                      type="date"
                      value={newEvent.date ? format(newEvent.date, 'yyyy-MM-dd') : ''}
                      onChange={e => setNewEvent({ ...newEvent, date: parseCalendarLinkDate(e.target.value) ?? undefined })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="calendar-event-time">Time</Label>
                    <Input id="calendar-event-time" type="time" value={newEvent.time} onChange={e => setNewEvent({ ...newEvent, time: e.target.value })} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label id="calendar-event-duration-label" htmlFor="calendar-event-duration">Duration</Label>
                    <Select value={newEvent.duration} onValueChange={v => setNewEvent({ ...newEvent, duration: v, durationMinutes: durationToMinutes(v) })}>
                      <SelectTrigger id="calendar-event-duration" aria-labelledby="calendar-event-duration-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="15m">15 mins</SelectItem>
                        <SelectItem value="30m">30 mins</SelectItem>
                        <SelectItem value="45m">45 mins</SelectItem>
                        <SelectItem value="1h">1 hour</SelectItem>
                        <SelectItem value="2h">2 hours</SelectItem>
                        <SelectItem value="All Day">All Day</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {newEvent.type === 'Meeting' && (
                    <div className="space-y-2">
                      <Label id="calendar-event-participants-label" htmlFor="calendar-event-participants">Participants</Label>
                      <Select
                        value={newEvent.participants?.[0] || ""}
                        onValueChange={v => {
                          if (v) {
                            const p = newEvent.participants || [];
                            if (!p.includes(v)) setNewEvent({ ...newEvent, participants: [...p, v] });
                          }
                        }}
                      >
                        <SelectTrigger id="calendar-event-participants" aria-labelledby="calendar-event-participants-label">
                          <SelectValue placeholder="Add participant..." />
                        </SelectTrigger>
                        <SelectContent>
                          {teamMembers.map(m => (
                            <SelectItem key={m.id} value={m.id}>{m.name || m.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {newEvent.participants && newEvent.participants.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {newEvent.participants.map(pId => {
                            const m = teamMembers.find(m => m.id === pId);
                            return (
                              <Badge key={pId} variant="secondary" className="flex items-center gap-1">
                                {m?.name || m?.email}
                                <button
                                  type="button"
                                  aria-label={`Remove ${m?.name || m?.email || "participant"}`}
                                  className="inline-flex min-h-6 min-w-6 items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                                  onClick={() => setNewEvent({ ...newEvent, participants: newEvent.participants?.filter(id => id !== pId) })}
                                >
                                  <X className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </Badge>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label id="calendar-event-reminder-label" htmlFor="calendar-event-reminder">Reminder</Label>
                    <Select value={newEvent.reminder || "15m"} onValueChange={(v: any) => setNewEvent({ ...newEvent, reminder: v })}>
                      <SelectTrigger id="calendar-event-reminder" aria-labelledby="calendar-event-reminder-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="5m">5 mins before</SelectItem>
                        <SelectItem value="15m">15 mins before</SelectItem>
                        <SelectItem value="30m">30 mins before</SelectItem>
                        <SelectItem value="1h">1 hour before</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label id="calendar-event-repeat-label" htmlFor="calendar-event-repeat">Repeat</Label>
                    <Select value={newEvent.repeat || "none"} onValueChange={(v: any) => setNewEvent({ ...newEvent, repeat: v })}>
                      <SelectTrigger id="calendar-event-repeat" aria-labelledby="calendar-event-repeat-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="daily">Daily</SelectItem>
                        <SelectItem value="weekly">Weekly</SelectItem>
                        <SelectItem value="monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="pt-4 flex justify-end gap-2">
                  {newEvent.id && (
                    <Button variant="destructive" onClick={() => { setEventToDelete(newEvent as CalendarEvent); setIsAddOpen(false); }}>Delete</Button>
                  )}
                  <Button onClick={handleSaveEvent} className="bg-primary text-primary-foreground">Save</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="glass-panel p-3 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 sm:mb-6">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-foreground sm:text-2xl">
              {view === "Month" && format(currentDate, 'MMMM yyyy')}
              {view === "Week" && `${format(startOfWeek(currentDate), 'MMM d')} - ${format(endOfWeek(currentDate), 'MMM d, yyyy')}`}
              {view === "Day" && format(currentDate, 'MMMM d, yyyy')}
              {view === "Agenda" && "Upcoming Schedule"}
            </h2>
          </div>
          {view !== "Agenda" && (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Button variant="outline" size="sm" onClick={() => setCalendarPosition(view, new Date(), true)}>Today</Button>
              <Button variant="outline" size="icon" aria-label={`Previous ${view.toLowerCase()}`} onClick={prev}><ChevronLeft className="w-4 h-4" /></Button>
              <Button variant="outline" size="icon" aria-label={`Next ${view.toLowerCase()}`} onClick={next}><ChevronRight className="w-4 h-4" /></Button>
            </div>
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={spring}
          >
            {view === "Month" && renderMonthView()}
            {view === "Week" && (
              <>
                <p className="mb-2 text-xs text-muted-foreground md:hidden">Swipe the week to see more days.</p>
                {renderWeekView()}
              </>
            )}
            {view === "Day" && renderDayView()}
            {view === "Agenda" && renderAgendaView()}
          </motion.div>
        </AnimatePresence>
      </Card>

      {/* Event Lists Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mt-6">
        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" /> Today&apos;s Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No events today.</p>
            ) : (
              events.filter(e => isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').map(renderEventCard)
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-primary" /> Upcoming Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => e.date > new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 5).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No upcoming events.</p>
            ) : (
              events.filter(e => e.date > new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 5).map(renderEventCard)
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-primary" /> Completed Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => e.status === 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No completed events.</p>
            ) : (
              events.filter(e => e.status === 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).map(renderEventCard)
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-muted-foreground" /> Past Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => e.date < new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No past events.</p>
            ) : (
              events.filter(e => e.date < new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).map(renderEventCard)
            )}
          </div>
        </div>
      </div>

      {/* External calendar sync — state driven by the real google_calendar record */}
      <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <CalendarIcon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Calendar sync</h3>
            <p className="text-xs text-muted-foreground">
              {effectiveStatus(googleCalendarRecord) === 'verified'
                ? 'Google Calendar is connected and verified.'
                : googleCalendarRecord
                  ? 'Google Calendar is configured but not verified. See Integrations for status and requirements.'
                  : backendMode === "local"
                    ? "Google Calendar can’t be connected in the demo."
                    : "Google Calendar isn’t connected. See Integrations for setup requirements."}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to="/integrations">View Integrations</Link>
        </Button>
      </div>

      {/* Event Details Modal */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[500px]"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = eventOpener.current;
            eventOpener.current = null;
            // Edit/Delete open another modal; leave focus in the new modal.
            if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
            if (opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
            else viewTrigger.current?.focus({ preventScroll: true });
          }}>
          {selectedEvent && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between mt-4">
                  <DialogTitle className="text-xl flex items-center gap-2">
                    {selectedEvent.title}
                    {selectedEvent.source === 'reminder' && <Badge variant="secondary" className="text-[10px]">Reminder</Badge>}
                  </DialogTitle>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${statusBadgeClass(selectedEvent.status)}`}>
                    {selectedEvent.status || 'Upcoming'}
                  </span>
                </div>
                {selectedEvent.source === 'event' && selectedEvent.is_recurring && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                    <Repeat className="w-3 h-3" /> Repeating event — editing edits the whole series.
                  </p>
                )}
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Date</p>
                    <p className="font-medium">{format(selectedEvent.date, 'MMMM d, yyyy')}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Time</p>
                    <p className="font-medium">{selectedEvent.time}{selectedEvent.duration ? ` (${selectedEvent.duration})` : ''}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Type</p>
                    <p className="font-medium">{selectedEvent.type}</p>
                  </div>
                  {selectedEvent.source === 'event' && (
                    <div>
                      <p className="text-sm text-muted-foreground">Reminder</p>
                      <p className="font-medium">{selectedEvent.reminder === 'none' || !selectedEvent.reminder ? 'None' : `${selectedEvent.reminder} before`}</p>
                    </div>
                  )}
                  {(projectName(selectedEvent.project_id) || channelName(selectedEvent.channel_id)) && (
                    <div className="col-span-2">
                      <p className="text-sm text-muted-foreground">Linked</p>
                      <p className="font-medium">
                        {projectName(selectedEvent.project_id)}{projectName(selectedEvent.project_id) && channelName(selectedEvent.channel_id) ? ' • ' : ''}{channelName(selectedEvent.channel_id) ? `#${channelName(selectedEvent.channel_id)}` : ''}
                      </p>
                    </div>
                  )}
                  {selectedEvent.participantDetails && selectedEvent.participantDetails.length > 0 && (
                    <div className="col-span-2">
                      <p className="text-sm text-muted-foreground mb-2">Participants</p>
                      <div className="flex flex-col gap-2">
                        {selectedEvent.participantDetails.map((p: any) => (
                          <div key={p.user_id} className="flex items-center justify-between bg-muted/30 p-2 rounded-md">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-[10px] font-bold text-primary">
                                {p.profiles?.name?.charAt(0) || p.profiles?.email?.charAt(0)}
                              </div>
                              <span className="text-sm">{p.profiles?.name || p.profiles?.email}</span>
                            </div>
                            <Badge variant="outline" className={`text-[10px] ${
                              p.status === 'Accepted' ? 'text-primary border-primary/30' :
                              p.status === 'Declined' ? 'text-destructive border-destructive/30' :
                              'text-muted-foreground border-border'
                            }`}>
                              {p.status || 'Pending'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {selectedEvent.description && (
                  <div>
                    <p className="text-sm text-muted-foreground">Description</p>
                    <p className="text-sm mt-1">{selectedEvent.description}</p>
                  </div>
                )}

                {selectedEvent.link && (
                  <div>
                    <p className="text-sm text-muted-foreground">Meeting Link</p>
                    <a href={selectedEvent.link} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline flex items-center gap-1 mt-1">
                      <LinkIcon className="w-3 h-3" /> {selectedEvent.link}
                    </a>
                  </div>
                )}

                {selectedEvent.source === 'event' && (
                  <div className="border-t border-border/50 pt-4 mt-4">
                    <h4 className="text-sm font-medium flex items-center gap-2 mb-2"><Sparkles className="w-4 h-4 text-primary" /> AI Assistant</h4>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={async () => {
                        try {
                          toast.info("Generating meeting summary...");
                          const { generateAIResponse } = await import('@/lib/ai');
                          const res = await generateAIResponse(`Generate a meeting summary and action items for the meeting titled "${selectedEvent.title}" which has this description: "${selectedEvent.description}".`, activeWorkspace?.id || '');
                          const newDescription = (selectedEvent.description ? selectedEvent.description + "\n\n" : "") + "--- AI Summary ---\n" + res;
                          const row = await db.calendar.update(selectedEvent.id, { description: newDescription });
                          if (row) {
                            const merged = mergeEventRow(row);
                            setSelectedEvent(merged);
                          } else {
                            setSelectedEvent({ ...selectedEvent, description: newDescription });
                            setEvents(prev => prev.map(e => e.id === selectedEvent.id ? { ...e, description: newDescription } : e));
                          }
                          toast.success("Summary added to description");
                        } catch (e: any) { toast.error(e.message || "Failed to generate summary"); }
                      }}>Generate Summary &amp; Action Items</Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 justify-end border-t border-border/50 pt-4">
                {selectedEvent.source === 'reminder' ? (
                  <>
                    <Button variant="outline" onClick={() => navigate(reminderPath(selectedEvent.id))}>
                      <ArrowRight className="w-4 h-4 mr-2" /> Open in Reminders
                    </Button>
                    {selectedEvent.status !== 'Completed' && (
                      <Button variant="outline" onClick={() => handleSetStatus(selectedEvent, 'Completed')}>
                        <Clock className="w-4 h-4 mr-2" /> Complete
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {selectedEvent.type === 'Meeting' && selectedEvent.link && (
                      <Button onClick={() => handleJoinMeeting(selectedEvent.link)} className="bg-primary text-primary-foreground">
                        Join Meeting
                      </Button>
                    )}
                    {selectedEvent.status !== 'Completed' && (
                      <Button variant="outline" onClick={() => handleSetStatus(selectedEvent, 'Completed')}>
                        <Clock className="w-4 h-4 mr-2" /> Complete
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => {
                      setIsDetailsOpen(false);
                      handleEdit(selectedEvent);
                    }}>
                      <Edit2 className="w-4 h-4 mr-2" /> Edit
                    </Button>
                  </>
                )}
                <Button variant="destructive" onClick={() => {
                  setEventToDelete(selectedEvent);
                  setIsDetailsOpen(false);
                }}>
                  <Trash2 className="w-4 h-4 mr-2" /> Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Leave Details Modal — read-only: approved leave is managed on the
          Leave page, never edited/deleted/duplicated from the calendar. */}
      <Dialog open={isLeaveDetailsOpen} onOpenChange={setIsLeaveDetailsOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[500px]">
          {selectedLeave && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between mt-4">
                  <DialogTitle className="text-xl flex items-center gap-2">
                    <CalendarOff className="w-5 h-5 text-accent-foreground" />
                    Out of office
                    <Badge variant="secondary" className="text-[10px]">Leave</Badge>
                  </DialogTitle>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-primary/10 text-primary">
                    Approved
                  </span>
                </div>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Member</p>
                    <p className="font-medium">{selectedLeave.user_name || 'Team member'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Leave type</p>
                    <p className="font-medium">{selectedLeave.type_name || 'Leave'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">From</p>
                    <p className="font-medium">{formatLeaveDate(selectedLeave.start_date)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">To</p>
                    <p className="font-medium">{formatLeaveDate(selectedLeave.end_date)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total days</p>
                    <p className="font-medium">{selectedLeave.days_count} {selectedLeave.days_count === 1 ? 'day' : 'days'}</p>
                  </div>
                  {(selectedLeave.half_day_start || selectedLeave.half_day_end) && (
                    <div>
                      <p className="text-sm text-muted-foreground">Half days</p>
                      <p className="font-medium">
                        {[
                          selectedLeave.half_day_start ? `First day (${formatLeaveDate(selectedLeave.start_date)})` : null,
                          selectedLeave.half_day_end ? `Last day (${formatLeaveDate(selectedLeave.end_date)})` : null,
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
                {selectedLeave.reason && canViewLeaveReason(selectedLeave) && (
                  <div>
                    <p className="text-sm text-muted-foreground">Reason</p>
                    <p className="text-sm mt-1 whitespace-pre-wrap">{selectedLeave.reason}</p>
                  </div>
                )}
                <p className="text-xs text-muted-foreground border-t border-border/50 pt-3">
                  Approved leave is read-only here — it can be managed from the Leave page.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 justify-end border-t border-border/50 pt-4">
                <Button variant="outline" onClick={() => setIsLeaveDetailsOpen(false)}>Close</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!eventToDelete} onOpenChange={(open) => !open && setEventToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>{eventToDelete?.source === 'reminder' ? 'Delete Reminder' : 'Delete Event'}</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{eventToDelete?.title}&quot;? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

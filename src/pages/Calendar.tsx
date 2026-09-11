import { useState, useEffect, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Video, Users, Clock, MoreHorizontal, Link as LinkIcon, FileText, Trash2, Edit2, X, Bell, BellOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { format, addDays, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths, addWeeks, subWeeks } from "date-fns";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { supabase } from "@/lib/supabase";
import { db } from "@/lib/db";
import { copyToClipboard } from "@/lib/utils";

type EventType = "Meeting" | "Event" | "Deadline" | "Milestone" | "Task" | "Reminder";

interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: Date;
  time: string;
  duration: string;
  type: EventType;
  link?: string;
  participants?: string[];
  participantDetails?: any[];
  reminder?: string;
  status?: "Upcoming" | "In Progress" | "Completed" | "Cancelled";
  project_id?: string;
  channel_id?: string;
}

// Reminder offset in milliseconds
const REMINDER_OFFSETS: Record<string, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
};

export default function Calendar() {
  const { activeWorkspace, teamMembers, userProfile } = useWorkspace();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<"Month" | "Week" | "Day" | "Agenda">("Month");
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>('default');
  
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [eventToDelete, setEventToDelete] = useState<CalendarEvent | null>(null);

  // Map of eventId -> timeout ids for pending reminders
  const reminderTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [newEvent, setNewEvent] = useState<Partial<CalendarEvent>>({
    title: "", description: "", link: "", date: new Date(), time: "10:00", duration: "30m", type: "Meeting", participants: [], reminder: "15m", status: "Upcoming"
  });

  useEffect(() => {
    const fetchEvents = async () => {
      if (!activeWorkspace?.id) return;
      try {
        const [data, projData, chanData, remindersRes] = await Promise.all([
          db.calendar.list(activeWorkspace.id),
          db.projects.list(activeWorkspace.id).catch(() => []),
          db.channels.list(activeWorkspace.id).catch(() => []),
          supabase.from('reminders').select('*').eq('workspace_id', activeWorkspace.id).eq('user_id', userProfile?.id || '').neq('status', 'Completed')
        ]);
        if (projData) setProjects(projData);
        if (chanData) setChannels(chanData);
        if (data) {
          const eventsList = (data as any[]).map((e: any) => ({
            id: e.id,
            title: e.title,
            description: e.description || '',
            date: new Date(e.start_time),
            time: new Date(e.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            duration: '30m',
            type: e.type || 'Meeting',
            link: e.meeting_link || '',
            participants: e.calendar_event_participants ? e.calendar_event_participants.map((p: any) => p.user_id) : [],
            participantDetails: e.calendar_event_participants || [],
            reminder: '15m',
            status: e.status || 'Upcoming',
            project_id: e.project_id,
            channel_id: e.channel_id,
          }));

          const remindersList: CalendarEvent[] = (remindersRes?.data || []).map((r: any) => {
            const date = new Date(r.due_date + 'T' + (r.due_time || '00:00:00'));
            return {
              id: r.id,
              title: `Reminder: ${r.title}`,
              description: r.description || '',
              date: date,
              time: r.due_time ? r.due_time.substring(0, 5) : 'All Day',
              duration: '30m',
              type: 'Reminder' as EventType,
              link: '',
              participants: [],
              participantDetails: [],
              reminder: 'None',
              status: r.status,
              project_id: r.project_id,
              channel_id: r.task_id // Map task_id to channel_id or similar if needed for the UI
            };
          });

          setEvents([...eventsList, ...remindersList]);
        }
      } catch (err: any) {
        console.error("Error fetching events:", err);
        toast.error(err.message || 'Failed to fetch events');
      }
    };
    fetchEvents();
  }, [activeWorkspace?.id]);

  // Request notification permission on mount
  useEffect(() => {
    if ('Notification' in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  // Schedule push reminders whenever events change
  useEffect(() => {
    // Clear existing timers
    reminderTimers.current.forEach(t => clearTimeout(t));
    reminderTimers.current.clear();

    events.forEach(event => {
      if (!event.reminder || event.reminder === 'None') return;
      if (event.status === 'Completed' || event.status === 'Cancelled') return;
      const offset = REMINDER_OFFSETS[event.reminder];
      if (!offset) return;

      const eventTime = new Date(event.date);
      // Apply the event's time string to the date
      const [h, m] = event.time.split(':').map(Number);
      eventTime.setHours(h || 0, m || 0, 0, 0);

      const fireAt = eventTime.getTime() - offset;
      const delay = fireAt - Date.now();
      if (delay <= 0) return; // already passed

      const timer = setTimeout(() => {
        const title = `⏰ Reminder: ${event.title}`;
        const body = `Starts in ${event.reminder?.replace('m', ' min').replace('1h', '1 hour')} at ${event.time}`;
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(title, {
            body,
            icon: '/favicon.svg',
            tag: `event-${event.id}`,
          });
        }
        // Always show a toast as fallback
        toast(title, { description: body });
      }, delay);

      reminderTimers.current.set(event.id, timer);
    });

    return () => {
      reminderTimers.current.forEach(t => clearTimeout(t));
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

  const next = () => {
    if (view === "Month") setCurrentDate(addMonths(currentDate, 1));
    else if (view === "Week") setCurrentDate(addWeeks(currentDate, 1));
    else if (view === "Day") setCurrentDate(addDays(currentDate, 1));
  };

  const prev = () => {
    if (view === "Month") setCurrentDate(subMonths(currentDate, 1));
    else if (view === "Week") setCurrentDate(subWeeks(currentDate, 1));
    else if (view === "Day") setCurrentDate(subDays(currentDate, 1));
  };

  // Schedule a single reminder for a newly saved event
  const scheduleImmediateReminder = (event: CalendarEvent) => {
    if (!event.reminder || event.reminder === 'None') return;
    const offset = REMINDER_OFFSETS[event.reminder];
    if (!offset) return;
    const eventTime = new Date(event.date);
    const [h, m] = event.time.split(':').map(Number);
    eventTime.setHours(h || 0, m || 0, 0, 0);
    const fireAt = eventTime.getTime() - offset;
    const delay = fireAt - Date.now();
    if (delay <= 0) return;

    // Clear any existing timer for this event
    const existing = reminderTimers.current.get(event.id);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      const title = `⏰ Reminder: ${event.title}`;
      const body = `Starts in ${event.reminder?.replace('m', ' min').replace('1h', '1 hour')} at ${event.time}`;
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/favicon.svg', tag: `event-${event.id}` });
      }
      toast(title, { description: body });
    }, delay);
    reminderTimers.current.set(event.id, timer);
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
    
    try {
      if (!activeWorkspace?.id) return;
      const { data: { user } } = await supabase.auth.getUser();
      
      // Merge date and time
      const [hours, minutes] = newEvent.time?.split(':') || ['10', '00'];
      const startTime = new Date(newEvent.date || new Date());
      startTime.setHours(parseInt(hours) || 10, parseInt(minutes) || 0, 0, 0);
      
      const endTime = new Date(startTime);
      endTime.setMinutes(endTime.getMinutes() + 30);
      
      const payload = {
        title: newEvent.title,
        description: newEvent.description,
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        type: newEvent.type,
        meeting_link: newEvent.link,
        status: newEvent.status || 'Scheduled',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        project_id: newEvent.project_id,
        channel_id: newEvent.channel_id,
      };

      if (newEvent.id) {
        await db.calendar.update(newEvent.id, payload, newEvent.participants);
        const updated = { ...newEvent, date: startTime } as CalendarEvent;
        setEvents(events.map(e => e.id === newEvent.id ? updated : e));
        toast.success("Event updated");
        scheduleImmediateReminder(updated);
      } else {
        const res = await db.calendar.create({
          ...payload,
          workspace_id: activeWorkspace.id,
          organizer_id: user?.id,
          created_by: user?.id,
        }, newEvent.participants);
        const created = { ...newEvent, id: (res as any).id, date: startTime } as CalendarEvent;
        setEvents(prev => [...prev, created]);
        toast.success("Event created" + (newEvent.reminder && newEvent.reminder !== 'None' ? ` — reminder set for ${newEvent.reminder} before` : ''));
        scheduleImmediateReminder(created);
      }
      setIsAddOpen(false);
      setNewEvent({ title: "", description: "", link: "", date: new Date(), time: "10:00", duration: "30m", type: "Meeting", participants: [], reminder: "15m", status: "Upcoming" });
    } catch (e: any) {
      if (e.message?.includes('row-level security') || e.code === '42501') {
        toast.error(e.message);
      } else {
        toast.error(e.message || "Failed to save event");
      }
    }
  };

  const handleDelete = async () => {
    if (!eventToDelete) return;
    const id = eventToDelete.id;
    try {
      await db.calendar.delete(id);
      setEvents(events.filter(e => e.id !== id));
      if (selectedEvent?.id === id) setSelectedEvent(null);
      setEventToDelete(null);
      setIsDetailsOpen(false);
      toast.success("Event deleted");
    } catch (e: any) {
      toast.error(e.message || "Failed to delete event");
    }
  };

  const handleEdit = (e: CalendarEvent) => {
    setNewEvent(e);
    setIsAddOpen(true);
  };

  const handleJoinMeeting = (link?: string) => {
    if (!link) return;
    toast.success("Joining meeting...");
    setTimeout(() => {
      window.open(link, '_blank');
    }, 1000);
  };

  const renderMonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);
    
    const dateFormat = "d";
    const rows = [];
    
    let days = [];
    let day = startDate;
    let formattedDate = "";
    
    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        formattedDate = format(day, dateFormat);
        const cloneDay = day;
        const dayEvents = events.filter(e => isSameDay(e.date, cloneDay));
        
        days.push(
          <div 
            key={day.toString()} 
            className={`min-h-[100px] p-2 border-r border-b border-border/50 transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${!isSameMonth(day, monthStart) ? "text-muted-foreground bg-black/5 dark:bg-white/5" : "bg-background/50"}`}
            onClick={() => {
              setCurrentDate(cloneDay);
              setView("Day");
            }}
          >
            <div className="flex justify-between items-start">
              <span className={`text-sm font-medium ${isSameDay(day, new Date()) ? "bg-primary text-primary-foreground w-6 h-6 rounded-full flex items-center justify-center" : ""}`}>
                {formattedDate}
              </span>
            </div>
            <div className="mt-2 space-y-1">
              {dayEvents.slice(0, 3).map((e, idx) => (
                <div key={idx} className={`text-xs p-1 rounded truncate cursor-pointer ${e.type === 'Meeting' ? 'bg-blue-500/10 text-blue-500' : e.type === 'Deadline' ? 'bg-red-500/10 text-red-500' : 'bg-primary/10 text-primary'}`} onClick={(ev) => { ev.stopPropagation(); handleEdit(e); }}>
                  {e.time} {e.title}
                </div>
              ))}
              {dayEvents.length > 3 && (
                <div className="text-xs text-muted-foreground pl-1">+{dayEvents.length - 3} more</div>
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
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="py-2 text-center text-sm font-medium text-muted-foreground border-r border-border/50 last:border-0">{day}</div>
          ))}
        </div>
        {rows}
      </div>
    );
  };

  const renderAgendaView = () => {
    const startOfDay = (d: Date) => {
      const newD = new Date(d);
      newD.setHours(0,0,0,0);
      return newD;
    };

    const sortedEvents = [...events].sort((a, b) => {
      if (isSameDay(a.date, b.date)) return a.time.localeCompare(b.time);
      return a.date.getTime() - b.date.getTime();
    }).filter(e => e.date >= startOfDay(new Date()));

    return (
      <div className="space-y-4">
        {sortedEvents.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground border border-dashed border-border/50 rounded-xl bg-background/50">
            No upcoming events.
          </div>
        ) : (
          sortedEvents.map(event => (
            <Card 
              key={event.id} 
              className="p-4 glass-panel hover:border-primary/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
              onClick={() => { setSelectedEvent(event); setIsDetailsOpen(true); }}
            >
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  event.type === 'Meeting' ? 'bg-blue-500/10 text-blue-500' : 
                  event.type === 'Deadline' ? 'bg-red-500/10 text-red-500' : 
                  'bg-primary/10 text-primary'
                }`}>
                  {event.type === 'Meeting' ? <Video className="w-6 h-6" /> : <CalendarIcon className="w-6 h-6" />}
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{event.title}</h3>
                  <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                    <span className="font-medium text-foreground">{format(event.date, 'MMM d, yyyy')}</span> • {event.time} ({event.duration})
                  </p>
                  {event.description && <p className="text-sm text-muted-foreground mt-1">{event.description}</p>}
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                {event.type === 'Meeting' && event.link && (
                  <Button onClick={(e) => { e.stopPropagation(); handleJoinMeeting(event.link); }} className="bg-primary text-primary-foreground hover:bg-primary/90">
                    Join
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" className="text-muted-foreground">
                      <MoreHorizontal className="w-5 h-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenuItem onClick={() => { setSelectedEvent(event); setIsDetailsOpen(true); }}>
                      <FileText className="w-4 h-4 mr-2" /> View Details
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleEdit(event)}>
                      <Edit2 className="w-4 h-4 mr-2" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={async () => {
                      try {
                        const payload = {
                          title: `${event.title} (Copy)`,
                          description: event.description,
                          start_time: new Date(event.date).toISOString(),
                          end_time: new Date(event.date.getTime() + 30 * 60000).toISOString(),
                          type: event.type,
                          status: event.status,
                          meeting_link: event.link,
                          project_id: event.project_id,
                          channel_id: event.channel_id,
                          workspace_id: activeWorkspace?.id,
                        };
                        const res = await db.calendar.create(payload, event.participants);
                        const duplicated = { ...event, id: (res as any).id, title: `${event.title} (Copy)` };
                        setEvents([...events, duplicated]);
                        toast.success("Event duplicated");
                      } catch (err) {
                        toast.error("Failed to duplicate event");
                      }
                    }}>
                      <CalendarIcon className="w-4 h-4 mr-2" /> Duplicate
                    </DropdownMenuItem>
                    {event.status !== 'Completed' && (
                      <DropdownMenuItem onClick={async () => {
                        try {
                          await db.calendar.update(event.id, { status: 'Completed' });
                          setEvents(events.map(e => e.id === event.id ? { ...e, status: 'Completed' } : e));
                          toast.success("Marked as complete");
                        } catch (err) {}
                      }}>
                        <Clock className="w-4 h-4 mr-2" /> Complete
                      </DropdownMenuItem>
                    )}
                    {event.status !== 'Cancelled' && (
                      <DropdownMenuItem onClick={async () => {
                        try {
                          await db.calendar.update(event.id, { status: 'Cancelled' });
                          setEvents(events.map(e => e.id === event.id ? { ...e, status: 'Cancelled' } : e));
                          toast.success("Event cancelled");
                        } catch (err) {}
                      }}>
                        <X className="w-4 h-4 mr-2" /> Cancel
                      </DropdownMenuItem>
                    )}
                    {event.link && (
                      <DropdownMenuItem onClick={() => copyToClipboard(event.link!).then(() => toast.success("Link copied"))}>
                        <LinkIcon className="w-4 h-4 mr-2" /> Copy Link
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); setEventToDelete(event); }}>
                      <Trash2 className="w-4 h-4 mr-2" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))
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

    return (
      <div className="border border-border/50 rounded-xl overflow-hidden bg-card flex flex-col h-[600px]">
        <div className="grid grid-cols-8 bg-muted/50 border-b border-border/50">
          <div className="py-2 text-center text-sm font-medium text-muted-foreground border-r border-border/50">Time</div>
          {days.map(day => (
            <div key={day.toString()} className="py-2 text-center border-r border-border/50 last:border-0">
              <div className="text-xs text-muted-foreground uppercase">{format(day, 'EEE')}</div>
              <div className={`text-sm font-medium mt-1 inline-flex w-6 h-6 items-center justify-center rounded-full ${isSameDay(day, new Date()) ? 'bg-primary text-primary-foreground' : 'text-foreground'}`}>
                {format(day, 'd')}
              </div>
            </div>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto relative">
          <div className="grid grid-cols-8 min-h-[800px]">
            <div className="border-r border-border/50">
              {Array.from({length: 24}).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 text-xs text-muted-foreground text-right pr-2 pt-1">
                  {i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`}
                </div>
              ))}
            </div>
            {days.map(day => {
              const dayEvents = events.filter(e => isSameDay(e.date, day));
              return (
                <div key={day.toString()} className="border-r border-border/50 relative last:border-0">
                  {Array.from({length: 24}).map((_, i) => (
                    <div key={i} className="h-16 border-b border-border/50 border-dashed" onClick={() => {
                      setNewEvent({ ...newEvent, date: day, time: `${i.toString().padStart(2, '0')}:00` });
                      setIsAddOpen(true);
                    }}></div>
                  ))}
                  {dayEvents.map(event => {
                    const [hours, minutes] = event.time.split(':').map(Number);
                    const top = (hours + minutes / 60) * 64; // 64px per hour
                    return (
                      <div 
                        key={event.id}
                        className={`absolute left-1 right-1 p-1 rounded-md text-xs cursor-pointer shadow-sm overflow-hidden ${
                          event.type === 'Meeting' ? 'bg-blue-500 border border-blue-600 text-white z-10' : 
                          event.type === 'Deadline' ? 'bg-red-500 border border-red-600 text-white z-10' : 
                          'bg-primary border border-primary/80 text-primary-foreground z-10'
                        }`}
                        style={{ top: `${top}px`, minHeight: '32px' }}
                        onClick={(e) => { e.stopPropagation(); handleEdit(event); }}
                      >
                        <div className="font-medium truncate">{event.title}</div>
                        <div className="text-[10px] opacity-90">{event.time}</div>
                      </div>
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
    const dayEvents = events.filter(e => isSameDay(e.date, currentDate));

    return (
      <div className="border border-border/50 rounded-xl overflow-hidden bg-card flex flex-col h-[600px]">
        <div className="bg-muted/50 border-b border-border/50 py-4 text-center">
          <div className="text-lg font-bold text-foreground">{format(currentDate, 'EEEE, MMMM d, yyyy')}</div>
        </div>
        <div className="flex-1 overflow-y-auto relative">
          <div className="flex min-h-[800px]">
            <div className="w-20 border-r border-border/50 shrink-0">
              {Array.from({length: 24}).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 text-xs text-muted-foreground text-right pr-2 pt-1">
                  {i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`}
                </div>
              ))}
            </div>
            <div className="flex-1 relative">
              {Array.from({length: 24}).map((_, i) => (
                <div key={i} className="h-16 border-b border-border/50 border-dashed" onClick={() => {
                  setNewEvent({ ...newEvent, date: currentDate, time: `${i.toString().padStart(2, '0')}:00` });
                  setIsAddOpen(true);
                }}></div>
              ))}
              {dayEvents.map(event => {
                const [hours, minutes] = event.time.split(':').map(Number);
                const top = (hours + minutes / 60) * 64;
                return (
                  <div 
                    key={event.id}
                    className={`absolute left-2 right-4 p-2 rounded-lg cursor-pointer shadow-md ${
                      event.type === 'Meeting' ? 'bg-blue-500 border border-blue-600 text-white z-10' : 
                      event.type === 'Deadline' ? 'bg-red-500 border border-red-600 text-white z-10' : 
                      'bg-primary border border-primary/80 text-primary-foreground z-10'
                    }`}
                    style={{ top: `${top}px`, minHeight: '48px' }}
                    onClick={(e) => { e.stopPropagation(); handleEdit(event); }}
                  >
                    <div className="font-medium">{event.title}</div>
                    <div className="text-xs opacity-90 mt-1">{event.time} ({event.duration}) - {event.type}</div>
                    {event.description && <div className="text-xs opacity-80 mt-1 truncate">{event.description}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderEventCard = (event: CalendarEvent) => (
    <Card 
      key={event.id} 
      className="p-4 glass-panel hover:border-primary/50 transition-colors flex flex-col gap-3 cursor-pointer"
      onClick={() => { setSelectedEvent(event); setIsDetailsOpen(true); }}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            event.type === 'Meeting' ? 'bg-blue-500/10 text-blue-500' : 
            event.type === 'Deadline' ? 'bg-red-500/10 text-red-500' : 
            'bg-primary/10 text-primary'
          }`}>
            {event.type === 'Meeting' ? <Video className="w-4 h-4" /> : <CalendarIcon className="w-4 h-4" />}
          </div>
          <div>
            <h4 className="font-semibold text-sm text-foreground">{event.title}</h4>
            <p className="text-xs text-muted-foreground">
              {format(event.date, 'MMM d, yyyy')} • {event.time}
            </p>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
              <MoreHorizontal className="w-4 h-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onClick={() => { setSelectedEvent(event); setIsDetailsOpen(true); }}>
              <FileText className="w-4 h-4 mr-2" /> View Details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleEdit(event)}>
              <Edit2 className="w-4 h-4 mr-2" /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => {
              const duplicated = { ...event, id: Date.now().toString(), title: `${event.title} (Copy)` };
              setEvents([...events, duplicated]);
              toast.success("Event duplicated");
            }}>
              <CalendarIcon className="w-4 h-4 mr-2" /> Duplicate
            </DropdownMenuItem>
            {event.status !== 'Completed' && (
              <DropdownMenuItem onClick={() => {
                setEvents(events.map(e => e.id === event.id ? { ...e, status: 'Completed' } : e));
                toast.success("Marked as complete");
              }}>
                <Clock className="w-4 h-4 mr-2" /> Complete
              </DropdownMenuItem>
            )}
            {event.status !== 'Cancelled' && (
              <DropdownMenuItem onClick={() => {
                setEvents(events.map(e => e.id === event.id ? { ...e, status: 'Cancelled' } : e));
                toast.success("Event cancelled");
              }}>
                <X className="w-4 h-4 mr-2" /> Cancel
              </DropdownMenuItem>
            )}
            {event.link && (
              <DropdownMenuItem onClick={() => copyToClipboard(event.link!).then(() => toast.success("Link copied"))}>
                <LinkIcon className="w-4 h-4 mr-2" /> Copy Link
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); setEventToDelete(event); }}>
              <Trash2 className="w-4 h-4 mr-2" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      
      <div className="flex items-center justify-between mt-1">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
            event.status === 'Completed' ? 'bg-green-500/10 text-green-500' :
            event.status === 'In Progress' ? 'bg-blue-500/10 text-blue-500' :
            event.status === 'Cancelled' ? 'bg-red-500/10 text-red-500' :
            'bg-muted text-muted-foreground'
          }`}>
            {event.status || 'Upcoming'}
          </span>
          <span className="text-[10px] text-muted-foreground px-2 py-0.5 bg-muted rounded-full">
            {event.type}
          </span>
          {event.reminder && event.reminder !== 'None' && (
            <span className="text-[10px] flex items-center gap-0.5 text-muted-foreground px-2 py-0.5 bg-muted rounded-full">
              <Bell className="w-2.5 h-2.5" /> {event.reminder}
            </span>
          )}
        </div>
        {event.type === 'Meeting' && event.link && (
          <Button size="sm" className="h-7 text-xs bg-primary text-white" onClick={(e) => { e.stopPropagation(); handleJoinMeeting(event.link); }}>
            Join
          </Button>
        )}
      </div>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <CalendarIcon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Connect your calendar</h3>
            <p className="text-xs text-muted-foreground">Sync meetings across your devices with Google, Outlook, or Apple Calendar.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => window.location.href = '/settings?tab=integrations'}>
          Connect Calendar
        </Button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Calendar</h1>
          <p className="text-muted-foreground text-lg">Manage your schedule, meetings, and events.</p>
          <div className="flex items-center gap-2 mt-2">
            {'Notification' in window && (
              notifPermission === 'granted' ? (
                <Badge variant="secondary" className="gap-1 text-green-600 bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800 text-xs">
                  <Bell className="w-3 h-3" /> Reminders On
                </Badge>
              ) : notifPermission === 'denied' ? (
                <Badge variant="secondary" className="gap-1 text-red-500 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-xs">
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
          <Select value={view} onValueChange={(v: any) => setView(v)}>
            <SelectTrigger className="w-32 bg-background/50 border-border/50">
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
            if (!open) setNewEvent({ title: "", description: "", link: "", date: new Date(), time: "10:00", duration: "30m", type: "Meeting", participants: [], reminder: "15m" });
          }}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-white gap-2">
                <Plus className="w-4 h-4" /> Create
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>{newEvent.id ? 'Edit Event' : 'Create New Event'}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Type</Label>
                    <Select value={newEvent.type} onValueChange={(v: any) => setNewEvent({...newEvent, type: v})}>
                      <SelectTrigger>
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
                    <Label>Status</Label>
                    <Select value={newEvent.status || "Upcoming"} onValueChange={(v: any) => setNewEvent({...newEvent, status: v})}>
                      <SelectTrigger>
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
                  <Label>Title *</Label>
                  <Input value={newEvent.title} onChange={e => setNewEvent({...newEvent, title: e.target.value})} placeholder="e.g. Weekly Sync" />
                </div>
                
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Input value={newEvent.description} onChange={e => setNewEvent({...newEvent, description: e.target.value})} placeholder="Agenda or notes..." />
                </div>
                
                {newEvent.type === 'Meeting' && (
                  <div className="space-y-2">
                    <Label>Meeting Link</Label>
                    <Input value={newEvent.link} onChange={e => setNewEvent({...newEvent, link: e.target.value})} placeholder="https://meet.google.com/..." />
                  </div>
                )}
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Project (Optional)</Label>
                    <Select value={newEvent.project_id || "none"} onValueChange={v => setNewEvent({...newEvent, project_id: v === "none" ? undefined : v})}>
                      <SelectTrigger>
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
                    <Label>Channel (Optional)</Label>
                    <Select value={newEvent.channel_id || "none"} onValueChange={v => setNewEvent({...newEvent, channel_id: v === "none" ? undefined : v})}>
                      <SelectTrigger>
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
                    <Label>Date</Label>
                    <Input 
                      type="date" 
                      value={newEvent.date ? format(newEvent.date, 'yyyy-MM-dd') : ''} 
                      onChange={e => {
                        const d = new Date(e.target.value);
                        d.setMinutes(d.getMinutes() + d.getTimezoneOffset());
                        setNewEvent({...newEvent, date: d});
                      }} 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Time</Label>
                    <Input type="time" value={newEvent.time} onChange={e => setNewEvent({...newEvent, time: e.target.value})} />
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Duration</Label>
                    <Select value={newEvent.duration} onValueChange={v => setNewEvent({...newEvent, duration: v})}>
                      <SelectTrigger>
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
                      <Label>Participants</Label>
                      <Select 
                        value={newEvent.participants?.[0] || ""} 
                        onValueChange={v => {
                          if (v) {
                            const p = newEvent.participants || [];
                            if (!p.includes(v)) setNewEvent({...newEvent, participants: [...p, v]});
                          }
                        }}
                      >
                        <SelectTrigger>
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
                                <X className="w-3 h-3 cursor-pointer" onClick={() => setNewEvent({...newEvent, participants: newEvent.participants?.filter(id => id !== pId)})} />
                              </Badge>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                <div className="space-y-2">
                  <Label>Reminder</Label>
                  <Select value={newEvent.reminder} onValueChange={v => setNewEvent({...newEvent, reminder: v})}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="None">None</SelectItem>
                      <SelectItem value="5m">5 mins before</SelectItem>
                      <SelectItem value="15m">15 mins before</SelectItem>
                      <SelectItem value="30m">30 mins before</SelectItem>
                      <SelectItem value="1h">1 hour before</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="pt-4 flex justify-end gap-2">
                  {newEvent.id && (
                    <Button variant="destructive" onClick={() => { setEventToDelete(newEvent as CalendarEvent); setIsAddOpen(false); }}>Delete</Button>
                  )}
                  <Button onClick={handleSaveEvent} className="bg-primary text-white">Save</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="glass-panel p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <h2 className="text-2xl font-bold text-foreground">
              {view === "Month" && format(currentDate, 'MMMM yyyy')}
              {view === "Week" && `${format(startOfWeek(currentDate), 'MMM d')} - ${format(endOfWeek(currentDate), 'MMM d, yyyy')}`}
              {view === "Day" && format(currentDate, 'MMMM d, yyyy')}
              {view === "Agenda" && "Upcoming Schedule"}
            </h2>
          </div>
          {view !== "Agenda" && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setCurrentDate(new Date())}>Today</Button>
              <Button variant="outline" size="icon" onClick={prev}><ChevronLeft className="w-4 h-4" /></Button>
              <Button variant="outline" size="icon" onClick={next}><ChevronRight className="w-4 h-4" /></Button>
            </div>
          )}
        </div>

        {view === "Month" && renderMonthView()}
        {view === "Week" && renderWeekView()}
        {view === "Day" && renderDayView()}
        {view === "Agenda" && renderAgendaView()}
      </Card>

      {/* Event Lists Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mt-6">
        {/* Today's Events */}
        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" /> Today's Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No events today.</p>
            ) : (
              events.filter(e => isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').map(renderEventCard)
            )}
          </div>
        </div>

        {/* Upcoming Events */}
        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-blue-500" /> Upcoming Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => e.date > new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 5).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No upcoming events.</p>
            ) : (
              events.filter(e => e.date > new Date() && !isSameDay(e.date, new Date()) && e.status !== 'Completed' && e.status !== 'Cancelled').sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 5).map(renderEventCard)
            )}
          </div>
        </div>

        {/* Completed Events */}
        <div className="space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-green-500" /> Completed Events
          </h3>
          <div className="space-y-3">
            {events.filter(e => e.status === 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No completed events.</p>
            ) : (
              events.filter(e => e.status === 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5).map(renderEventCard)
            )}
          </div>
        </div>

        {/* Past Meetings & Events */}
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

      {/* Event Details Modal */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="sm:max-w-[500px]">
          {selectedEvent && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between mt-4">
                  <DialogTitle className="text-xl">{selectedEvent.title}</DialogTitle>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                    selectedEvent.status === 'Completed' ? 'bg-green-500/10 text-green-500' :
                    selectedEvent.status === 'In Progress' ? 'bg-blue-500/10 text-blue-500' :
                    selectedEvent.status === 'Cancelled' ? 'bg-red-500/10 text-red-500' :
                    'bg-muted text-muted-foreground'
                  }`}>
                    {selectedEvent.status || 'Upcoming'}
                  </span>
                </div>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Date</p>
                    <p className="font-medium">{format(selectedEvent.date, 'MMMM d, yyyy')}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Time</p>
                    <p className="font-medium">{selectedEvent.time} ({selectedEvent.duration})</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Type</p>
                    <p className="font-medium">{selectedEvent.type}</p>
                  </div>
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
                              p.status === 'Accepted' ? 'text-green-500 border-green-200' :
                              p.status === 'Declined' ? 'text-red-500 border-red-200' :
                              'text-yellow-500 border-yellow-200'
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
                
                <div className="border-t border-border/50 pt-4 mt-4">
                  <h4 className="text-sm font-medium flex items-center gap-2 mb-2"><Sparkles className="w-4 h-4 text-primary" /> AI Assistant</h4>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={async () => {
                      try {
                        toast.info("Generating meeting summary...");
                        const { generateAIResponse } = await import('@/lib/ai');
                        const res = await generateAIResponse(`Generate a meeting summary and action items for the meeting titled "${selectedEvent.title}" which has this description: "${selectedEvent.description}".`, activeWorkspace?.id || '');
                        await db.calendar.update(selectedEvent.id, { description: (selectedEvent.description ? selectedEvent.description + "\n\n" : "") + "--- AI Summary ---\n" + res });
                        setSelectedEvent({...selectedEvent, description: (selectedEvent.description ? selectedEvent.description + "\n\n" : "") + "--- AI Summary ---\n" + res});
                        setEvents(events.map(e => e.id === selectedEvent.id ? {...e, description: (selectedEvent.description ? selectedEvent.description + "\n\n" : "") + "--- AI Summary ---\n" + res} : e));
                        toast.success("Summary added to description");
                      } catch(e: any) { toast.error(e.message); }
                    }}>Generate Summary & Action Items</Button>
                  </div>
                </div>

                <div className="border-t border-border/50 pt-4 mt-4 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Created by You</span>
                  <span>{format(new Date(), 'MMM d, yyyy')}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 justify-end border-t border-border/50 pt-4">

                {selectedEvent.type === 'Meeting' && selectedEvent.link && (
                  <Button onClick={() => handleJoinMeeting(selectedEvent.link)} className="bg-primary text-primary-foreground">
                    Join Meeting
                  </Button>
                )}
                {selectedEvent.status !== 'Completed' && (
                  <Button variant="outline" onClick={async () => {
                    try {
                      await db.calendar.update(selectedEvent.id, { status: 'Completed' });
                      setEvents(events.map(e => e.id === selectedEvent.id ? { ...e, status: 'Completed' } : e));
                      setSelectedEvent({ ...selectedEvent, status: 'Completed' });
                      toast.success("Marked as complete");
                    } catch (err) {
                      toast.error("Failed to mark as complete");
                    }
                  }}>
                    <Clock className="w-4 h-4 mr-2" /> Complete
                  </Button>
                )}
                <Button variant="outline" onClick={() => {
                  setIsDetailsOpen(false);
                  handleEdit(selectedEvent);
                }}>
                  <Edit2 className="w-4 h-4 mr-2" /> Edit
                </Button>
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
      
      <AlertDialog open={!!eventToDelete} onOpenChange={(open) => !open && setEventToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Event</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{eventToDelete?.title}"? This action cannot be undone.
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

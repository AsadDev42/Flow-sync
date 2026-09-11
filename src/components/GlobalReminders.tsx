import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { toast } from "sonner";

export default function GlobalReminders() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const timers = useRef<Map<string, NodeJS.Timeout>>(new Map());

  useEffect(() => {
    if (!activeWorkspace || !userProfile?.id) return;

    const fetchUpcomingReminders = async () => {
      const { data, error } = await supabase
        .from('reminders')
        .select('*, reminder_schedules(*)')
        .eq('workspace_id', activeWorkspace.id)
        .eq('user_id', userProfile.id)
        .neq('status', 'Completed');

      if (error || !data) return;

      const now = new Date().getTime();

      data.forEach(reminder => {
        if (!reminder.reminder_schedules) return;

        reminder.reminder_schedules.forEach((schedule: any) => {
          if (schedule.is_notified) return;

          const notifyAt = new Date(schedule.notify_at).getTime();
          const delay = notifyAt - now;

          // If it's in the past but not notified (within last 5 mins), notify immediately
          // If it's in the future (within next 24h), schedule it
          if (delay <= 0 && delay > -300000) {
            triggerNotification(reminder, schedule.id);
          } else if (delay > 0 && delay < 86400000) { // within 24 hours
            const timerId = `${reminder.id}-${schedule.id}`;
            if (!timers.current.has(timerId)) {
              const t = setTimeout(() => {
                triggerNotification(reminder, schedule.id);
              }, delay);
              timers.current.set(timerId, t);
            }
          }
        });
      });
    };

    fetchUpcomingReminders();
    
    // Check every 5 minutes
    const interval = setInterval(fetchUpcomingReminders, 300000);

    return () => {
      clearInterval(interval);
      timers.current.forEach(t => clearTimeout(t));
      timers.current.clear();
    };
  }, [activeWorkspace, userProfile]);

  const triggerNotification = async (reminder: any, scheduleId: string) => {
    const title = `⏰ Reminder: ${reminder.title}`;
    const body = reminder.description || `Due at ${new Date(reminder.due_date).toLocaleDateString()}`;

    // Browser Notification
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/favicon.svg',
        tag: `reminder-${reminder.id}`,
      });
    }

    // In-App Toast
    toast(title, { description: body });

    // Mark as notified in DB
    try {
      await supabase.from('reminder_schedules').update({ is_notified: true }).eq('id', scheduleId);
    } catch (e) {}
  };

  return null;
}

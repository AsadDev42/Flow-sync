import { useEffect, useRef } from "react";
import { db } from "@/lib/db";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { toast } from "sonner";
import type { Reminder } from "@/components/reminders/reminderUtils";

const POLL_INTERVAL_MS = 300000; // 5 minutes
const PAST_WINDOW_MS = 300000; // fire slightly-late reminders (within 5 min)
const FUTURE_WINDOW_MS = 86400000; // schedule timers up to 24h ahead

function dueDateTime(r: Reminder): number {
  const time = r.due_time ? r.due_time.slice(0, 8) : "09:00:00"; // default 09:00 when no time
  return new Date(`${r.due_date}T${time}`).getTime();
}

export default function GlobalReminders() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // Loop-proofing: an item fires at most once per session, keyed
  // `${reminderId}:${scheduleId ?? 'due'}:${date}` — even if the
  // markScheduleNotified write fails, the 5-min poll cannot re-fire it.
  const fired = useRef<Set<string>>(new Set());
  const permissionRequested = useRef(false);

  useEffect(() => {
    if (!activeWorkspace || !userProfile?.id) return;
    let cancelled = false;

    const fire = (reminder: Reminder, scheduleId: string | null, key: string) => {
      if (fired.current.has(key)) return;
      fired.current.add(key); // mark first: never fire twice, whatever happens below

      const title = `⏰ Reminder: ${reminder.title}`;
      const body = reminder.description || `Due at ${new Date(reminder.due_date).toLocaleDateString()}`;

      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, { body, icon: "/favicon.svg", tag: `reminder-${reminder.id}` });
        } catch (err) {
          console.error("[GlobalReminders] Notification failed:", err);
        }
      }

      toast(title, { description: body });

      if (scheduleId) {
        // Best-effort DB mark: failures are logged, never thrown, and the
        // in-memory fired-set above prevents a re-fire loop.
        db.reminders.markScheduleNotified(scheduleId).catch((err: unknown) => {
          console.error("[GlobalReminders] Failed to mark schedule as notified:", err);
        });
      }
    };

    const consider = (reminder: Reminder, scheduleId: string | null, fireAt: number, dateKey: string) => {
      // Snoozed reminders don't fire before snoozed_until.
      let effectiveFireAt = fireAt;
      if (reminder.status === "Snoozed" && reminder.snoozed_until) {
        const snoozedUntil = new Date(reminder.snoozed_until).getTime();
        if (snoozedUntil > fireAt) effectiveFireAt = snoozedUntil;
      }

      const key = `${reminder.id}:${scheduleId ?? "due"}:${dateKey}`;
      if (fired.current.has(key)) return;

      const delay = effectiveFireAt - Date.now();
      if (delay <= 0 && delay > -PAST_WINDOW_MS) {
        fire(reminder, scheduleId, key);
      } else if (delay > 0 && delay < FUTURE_WINDOW_MS) {
        if (!timers.current.has(key)) {
          const t = setTimeout(() => {
            timers.current.delete(key);
            fire(reminder, scheduleId, key);
          }, delay);
          timers.current.set(key, t);
        }
      }
    };

    const poll = async () => {
      let reminders: Reminder[] = [];
      try {
        reminders = (await db.reminders.list(activeWorkspace.id, userProfile.id)) as Reminder[];
      } catch (err) {
        console.error("[GlobalReminders] Failed to load reminders:", err);
        return;
      }
      if (cancelled) return;

      const active = reminders.filter((r) => r.status !== "Completed");
      if (active.length === 0) return;

      // (a) Ask for Notification permission once per session when there is
      // at least one upcoming reminder. Some browsers ignore
      // requestPermission() without a user gesture — the "Enable browser
      // notifications" button on the Reminders page is the gesture-based
      // fallback for that case.
      if (
        !permissionRequested.current &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        permissionRequested.current = true;
        Notification.requestPermission().catch((err: unknown) => {
          console.error("[GlobalReminders] Notification permission request failed:", err);
        });
      }

      active.forEach((reminder) => {
        const schedules = reminder.schedules ?? [];
        if (schedules.length === 0) {
          // No schedule rows: fire at the due datetime itself.
          consider(reminder, null, dueDateTime(reminder), reminder.due_date);
        } else {
          schedules.forEach((schedule) => {
            if (schedule.is_notified) return;
            const notifyAt = new Date(schedule.notify_at);
            if (Number.isNaN(notifyAt.getTime())) return;
            consider(
              reminder,
              schedule.id ?? null,
              notifyAt.getTime(),
              notifyAt.toISOString().slice(0, 10)
            );
          });
        }
      });
    };

    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
      timers.current.forEach((t) => clearTimeout(t));
      timers.current.clear();
    };
  }, [activeWorkspace, userProfile]);

  return null;
}

// Shared reminder types, colour-token mapping and due/bucket helpers.
// Kept out of ReminderCard.tsx so the component file only exports a
// component (react-refresh) and so Layout/GlobalReminders can reuse the
// bucket logic without importing a component module.

// ── Types (mirror the db.reminders contract in src/lib/db.ts) ──────────────

export interface ReminderSchedule {
  id?: string;
  reminder_id?: string;
  schedule_type: string;
  notify_at: string;
  is_notified?: boolean;
}

export interface Reminder {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  due_date: string; // YYYY-MM-DD (normalised by the repo)
  due_time?: string | null; // 'HH:MM:SS'
  priority?: string | null;
  color?: string | null;
  notes?: string | null;
  project_id?: string | null;
  task_id?: string | null;
  client_id?: string | null;
  status: "Upcoming" | "Completed" | "Snoozed";
  repeat_type?: string | null; // 'None' | 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'
  snoozed_until?: string | null;
  schedules?: ReminderSchedule[];
}

// ── Colour tokens ────────────────────────────────────────────────────────────
// `color` stores a semantic token key, never a raw Tailwind class. Card
// accents are rendered from the token classes mapped from that key.

export type ReminderColorKey = "primary" | "secondary" | "tertiary" | "error" | "success" | "warning";

export const REMINDER_COLORS: Record<ReminderColorKey, { label: string; bar: string; swatch: string; soft: string }> = {
  primary: { label: "Primary", bar: "bg-primary", swatch: "bg-primary", soft: "bg-primary/10 text-primary" },
  secondary: { label: "Secondary", bar: "bg-secondary-foreground", swatch: "bg-secondary-foreground", soft: "bg-secondary text-secondary-foreground" },
  tertiary: { label: "Tertiary", bar: "bg-[var(--fs-color-tertiary)]", swatch: "bg-[var(--fs-color-tertiary)]", soft: "bg-[var(--fs-color-tertiary-container)] text-[var(--fs-color-on-tertiary-container)]" },
  error: { label: "Error", bar: "bg-destructive", swatch: "bg-destructive", soft: "bg-destructive/10 text-destructive" },
  // No dedicated success/warning tokens exist in the M3 token set; these use
  // the same emerald/amber state hues as the rest of the app (e.g. InviteStatusChip).
  success: { label: "Success", bar: "bg-emerald-600", swatch: "bg-emerald-600", soft: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-600" },
  warning: { label: "Warning", bar: "bg-amber-500", swatch: "bg-amber-500", soft: "bg-amber-500/10 text-amber-800 dark:text-amber-600" },
};

export const REMINDER_COLOR_KEYS = Object.keys(REMINDER_COLORS) as ReminderColorKey[];

// Legacy rows stored raw Tailwind classes (e.g. 'bg-blue-500') in `color`.
// Map the common ones to the nearest token key at render time; anything
// unrecognised falls back to 'primary'. The raw stored class is never
// rendered blindly.
const LEGACY_COLOR_MAP: Record<string, ReminderColorKey> = {
  "bg-blue-500": "primary",
  "bg-sky-500": "primary",
  "bg-cyan-500": "primary",
  "bg-slate-500": "secondary",
  "bg-gray-500": "secondary",
  "bg-zinc-500": "secondary",
  "bg-indigo-500": "tertiary",
  "bg-violet-500": "tertiary",
  "bg-purple-500": "tertiary",
  "bg-fuchsia-500": "tertiary",
  "bg-pink-500": "tertiary",
  "bg-red-500": "error",
  "bg-rose-500": "error",
  "bg-green-500": "success",
  "bg-emerald-500": "success",
  "bg-teal-500": "success",
  "bg-lime-500": "success",
  "bg-amber-500": "warning",
  "bg-yellow-500": "warning",
  "bg-orange-500": "warning",
};

export function resolveReminderColorKey(stored?: string | null): ReminderColorKey {
  if (!stored) return "primary";
  if ((REMINDER_COLOR_KEYS as string[]).includes(stored)) return stored as ReminderColorKey;
  return LEGACY_COLOR_MAP[stored] ?? "primary";
}

export function reminderColorClasses(stored?: string | null) {
  return REMINDER_COLORS[resolveReminderColorKey(stored)];
}

// ── Due / effective-status helpers (shared with the Reminders page) ─────────

export function reminderDueDateTime(r: Reminder): Date {
  const time = r.due_time ? r.due_time.slice(0, 8) : "09:00:00";
  return new Date(`${r.due_date}T${time}`);
}

export type ReminderBucket = "upcoming" | "overdue" | "snoozed" | "completed";

/**
 * Effective bucket at render time. A Snoozed reminder whose snoozed_until
 * has passed belongs back in Upcoming/Overdue by its due date, even before
 * the persisted status flip lands.
 */
export function reminderBucket(r: Reminder, now = new Date()): ReminderBucket {
  if (r.status === "Completed") return "completed";
  if (r.status === "Snoozed" && r.snoozed_until && new Date(r.snoozed_until).getTime() > now.getTime()) {
    return "snoozed";
  }
  return reminderDueDateTime(r).getTime() < now.getTime() ? "overdue" : "upcoming";
}


export type SnoozePreset = "hour" | "tomorrow";

export function reminderSnoozeUntil(preset: SnoozePreset, now = new Date()): Date {
  if (preset === "hour") return new Date(now.getTime() + 60 * 60 * 1000);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9);
}

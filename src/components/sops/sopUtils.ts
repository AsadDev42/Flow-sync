// Shared SOP helpers: write-permission gate, category → semantic chip
// classes (token vocabulary shared with reminders/leave — never render a
// raw class stored in data), and date presentation matching the sibling
// leave/payroll utils.

import { REMINDER_COLORS, type ReminderColorKey } from "@/components/reminders/reminderUtils";

export function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}

/** Roles allowed to create, edit and delete SOP documents. */
export function canEditSops(role: string): boolean {
  return ["Super Admin", "Owner", "Admin", "Manager"].includes(role);
}

// Category names are user data, so they are resolved through this fixed
// token vocabulary (same keys as reminders/leave). Anything unrecognised
// falls back to a neutral muted chip — the raw category string is only
// ever rendered as text, never as a class name.
const CATEGORY_COLOR_KEYS: Record<string, ReminderColorKey> = {
  "company sops": "primary",
  "company sop": "primary",
  operations: "primary",
  processes: "primary",
  policies: "secondary",
  "privacy policies": "secondary",
  "terms & conditions": "secondary",
  "terms and conditions": "secondary",
  compliance: "secondary",
  "job descriptions": "tertiary",
  engineering: "tertiary",
  product: "tertiary",
  design: "tertiary",
  onboarding: "success",
  "onboarding documents": "success",
  hr: "success",
  people: "success",
  "human resources": "success",
  training: "success",
  finance: "warning",
  payroll: "warning",
  billing: "warning",
  safety: "error",
  security: "error",
  legal: "error",
};

export function resolveSopCategoryColorKey(category?: string | null): ReminderColorKey | null {
  if (!category) return null;
  return CATEGORY_COLOR_KEYS[category.trim().toLowerCase()] ?? null;
}

/** Semantic chip classes for a category; neutral muted for unknown ones. */
export function sopCategoryChipClass(category?: string | null): string {
  const key = resolveSopCategoryColorKey(category);
  if (!key) return "bg-muted text-muted-foreground border-border";
  return `${REMINDER_COLORS[key].soft} border-transparent`;
}

/** ISO timestamp or 'YYYY-MM-DD' → "6 Dec 2026" style label. */
export function formatSopDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

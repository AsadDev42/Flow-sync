const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function taskDate(value: unknown): string | null {
  if (typeof value !== "string" || !datePattern.test(value)) return null;
  const timestamp = new Date(value + "T00:00:00Z");
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString().slice(0, 10) === value ? value : null;
}

export function taskDueDay(value: unknown): string | null {
  if (typeof value !== "string" || !value || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString().slice(0, 10);
}

export function validateTaskDates(start: string | null, due: unknown): void {
  if (start === null) return;
  if (!taskDate(start)) throw new Error("Enter a valid start date.");
  const dueDay = taskDueDay(due);
  if (dueDay && start > dueDay) throw new Error("Start date must be on or before the due date.");
}

export function parseTaskEstimate(input: string): number | null {
  if (input === "") return null;
  // Server/database calculations use whole minutes, without floats or units to guess.
  if (!/^\d+$/.test(input)) throw new Error("Enter an estimate in whole minutes.");
  const n = Number(input);
  if (n < 1 || n > 600000) throw new Error("Enter an estimate from 1 to 600,000 minutes.");
  return n;
}

export function formatTaskEstimate(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return [hours && `${hours} h`, remaining && `${remaining} min`].filter(Boolean).join(" ");
}

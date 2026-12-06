// Shared payroll helpers: error surfacing and date presentation.
// Money formatting lives in "@/lib/payroll" (formatMoney) — the single source.

export function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}

/** ISO timestamp or 'YYYY-MM-DD' → "6 Dec 2026" style label. */
export function formatPayrollDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

/** Whole hours may arrive as 7.5 — render without trailing zeros. */
export function formatHours(hours?: number | null): string {
  if (hours == null) return "0";
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}

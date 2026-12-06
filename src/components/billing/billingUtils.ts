// Shared billing helpers: error surfacing and date presentation.
// Money formatting lives in "@/lib/payroll" (formatMoney) — the single source.
// Plan / invoice math lives in "@/lib/billing" — the single source.

export function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}

/** ISO timestamp or 'YYYY-MM-DD' → "6 Dec 2026" style label. */
export function formatBillingDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

/** Bytes → GB (1024-based, matching the storage_gb plan limits). */
export function bytesToGb(bytes?: number | null): number {
  return (Number(bytes) || 0) / 1024 ** 3;
}

export function formatGb(gb: number): string {
  if (!Number.isFinite(gb)) return "0 GB";
  return `${gb >= 100 ? Math.round(gb) : Number(gb.toFixed(2))} GB`;
}

import { usageAgainstLimit } from "@/lib/billing";

interface UsageMeterProps {
  label: string;
  used: number;
  /** null = unlimited. */
  limit: number | null;
  formatUsed?: (n: number) => string;
}

function defaultFormat(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/**
 * One usage row (members / projects / storage) against a plan limit.
 * Unlimited → full neutral bar + "Unlimited"; over limit → error-role bar.
 * Token colours only.
 */
export default function UsageMeter({ label, used, limit, formatUsed }: UsageMeterProps) {
  const fmt = formatUsed ?? defaultFormat;
  const result = usageAgainstLimit(used, limit);
  const unlimited = limit == null;
  const percent = unlimited ? 100 : Math.min(100, result.percent ?? 0);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <span className="text-sm tabular-nums text-muted-foreground">
          {fmt(used)}
          {unlimited ? (
            <>
              {" · "}
              <span className="text-foreground">Unlimited</span>
            </>
          ) : (
            <> / {fmt(limit)}</>
          )}
          {!unlimited && result.percent != null && (
            <span className={result.exceeded ? "text-destructive" : undefined}>
              {" · "}
              {Math.round(result.percent)}%
            </span>
          )}
        </span>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label={label}
        aria-valuenow={unlimited ? undefined : Math.round(result.percent ?? 0)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full ${
            result.exceeded ? "bg-destructive" : unlimited ? "bg-muted-foreground/40" : "bg-primary"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {result.exceeded && (
        <p className="mt-1.5 text-xs text-destructive">Over the current plan limit.</p>
      )}
    </div>
  );
}

import type { ReactNode } from "react";

/** Stay in the bubble's header rather than positioning off the full transcript row. */
export function MessageActionBar({ children, alwaysVisible = false }: { children: ReactNode; alwaysVisible?: boolean }) {
  return (
    <div role="group" aria-label="Actions for this message" className={[
      "flex shrink-0 items-center gap-0.5 rounded-xl border border-border/60 bg-card px-0.5 shadow-sm",
      "min-h-9 [&>button]:size-9 motion-safe:transition-opacity",
      !alwaysVisible && "[@media(hover:hover)_and_(pointer:fine)_and_(min-width:768px)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
    ].filter(Boolean).join(" ")}>
      {children}
    </div>
  );
}

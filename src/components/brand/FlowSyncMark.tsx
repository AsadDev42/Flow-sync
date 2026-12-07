import { flowSyncMarkUrl } from "@/lib/flowSyncBrand";
import { cn } from "@/lib/utils";

export function FlowSyncMark({ className }: { className?: string }) {
  return <img
    src={flowSyncMarkUrl}
    alt=""
    aria-hidden="true"
    width={48}
    height={48}
    className={cn("size-8 shrink-0", className)}
  />;
}

export function FlowSyncWordmark({ className }: { className?: string }) {
  return <span className={cn("font-semibold tracking-[-0.045em]", className)}>FlowSync</span>;
}

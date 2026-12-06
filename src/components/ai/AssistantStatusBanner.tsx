import { Info, Sparkles } from "lucide-react";
import { LOCAL_MODE_NOTICE, type AssistantMode } from "@/lib/aiAssistant";

export interface AssistantStatusBannerProps {
  mode: AssistantMode;
}

/**
 * States plainly which engine is answering. In local/demo mode there is no
 * model — the banner says so instead of letting the chat imply one
 * (Phase 4i honesty rule; replaces the pre-4i fake provider "connected"
 * states, AUDIT B37).
 */
export default function AssistantStatusBanner({ mode }: AssistantStatusBannerProps) {
  if (mode === "model") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
        <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-primary" />
        <p>
          <span className="font-medium">AI model connected</span> — answers come from the model via the
          Flow-sync Cloud Function (key stays on the server), grounded in this workspace's data.
        </p>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-foreground">
      <Info className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />
      <p>{LOCAL_MODE_NOTICE}</p>
    </div>
  );
}

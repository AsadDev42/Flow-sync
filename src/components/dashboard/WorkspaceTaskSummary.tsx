import { useEffect, useState } from "react";
import { CheckSquare, RefreshCw } from "lucide-react";
import { backendMode, db } from "@/lib/backend";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { countMyTasks } from "./taskSummary";

type Props = { workspaceId: string; userId: string };
type State = { status: "loading" | "error" } | { status: "ready"; counts: ReturnType<typeof countMyTasks> };

export default function WorkspaceTaskSummary({ workspaceId, userId }: Props) {
  return <ScopedSummary key={JSON.stringify([workspaceId, userId])} workspaceId={workspaceId} userId={userId} />;
}

function ScopedSummary({ workspaceId, userId }: Props) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await db.from("tasks")
          .select("workspace_id, assignee_id, status, is_archived, due_date")
          .eq("workspace_id", workspaceId)
          .eq("assignee_id", userId);
        if (error || !Array.isArray(data)) throw new Error("Task data unavailable");
        if (active) setState({ status: "ready", counts: countMyTasks(data, workspaceId, userId) });
      } catch {
        if (active) setState({ status: "error" });
      }
    }
    void load();
    return () => { active = false; };
  }, [workspaceId, userId, attempt]);

  return (
    <Card className="glass-panel flex h-full flex-col gap-4 rounded-2xl p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CheckSquare className="h-4 w-4 text-primary" aria-hidden="true" /> My task summary
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {backendMode === "local" ? "Sample data. " : ""}Counts only tasks assigned to you in this workspace.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label="Refresh my task summary" title="Refresh my task summary"
          disabled={state.status === "loading"} onClick={() => { setState({ status: "loading" }); setAttempt((value) => value + 1); }}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {state.status === "ready" ? <dl className="grid grid-cols-3 gap-2">
          <div><dt className="text-xs text-muted-foreground">Open</dt><dd className="text-lg font-semibold">{state.counts.open}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Due today</dt><dd className="text-lg font-semibold">{state.counts.dueToday}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Past due</dt><dd className="text-lg font-semibold">{state.counts.overdue}</dd></div>
        </dl> : <p role="status" className="text-sm text-muted-foreground">
          {state.status === "error" ? "Couldn’t load task counts. Refresh to try again." : "Loading your task counts…"}
        </p>}
      </div>
    </Card>
  );
}

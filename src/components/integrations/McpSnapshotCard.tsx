import { useEffect, useRef, useState } from "react";
import { Download, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { backendMode } from "@/lib/backend";
import { makeMcpSnapshot } from "@/lib/mcpSnapshot";

const EXPORT_ROLES = new Set(["Super Admin", "Owner", "Admin"]);

export default function McpSnapshotCard() {
  const { activeWorkspace, userRole } = useWorkspace();
  const [pending, setPending] = useState(false);
  const scope = useRef("");
  const workspace = activeWorkspace;
  useEffect(() => {
    scope.current = `${workspace?.id || ""}:${userRole}`;
    return () => { scope.current = ""; };
  }, [workspace?.id, userRole]);

  const eligible = backendMode === "local" && EXPORT_ROLES.has(userRole) && !!workspace;
  const download = async () => {
    if (!eligible || !workspace || pending) return;
    const expected = scope.current;
    setPending(true);
    try {
      const { db } = await import("@/lib/db");
      const [projects, tasks] = await Promise.all([db.projects.list(workspace.id), db.tasks.listWorkspaceTasks(workspace.id)]);
      if (scope.current !== expected) return;
      const snapshot = makeMcpSnapshot(workspace, projects ?? [], tasks ?? []);
      const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `flowsync-mcp-${workspace.id}.json`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success("Sample snapshot ready. Nothing was uploaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export the sample workspace.");
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="flex flex-wrap items-start justify-between gap-3 p-4" aria-label="FlowSync MCP">
      <div className="max-w-2xl space-y-1">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole className="h-4 w-4 text-primary" aria-hidden /> FlowSync MCP</h3>
        <p className="text-sm text-muted-foreground">
          {eligible
            ? "Download a read-only snapshot of sample project and task metadata for a local MCP client. It excludes messages, descriptions, payroll and credentials. Nothing is sent to a server."
            : "Sample export is available to workspace admins in local demo mode. Live MCP access requires real sign-in and server-side permissions."}
        </p>
      </div>
      {eligible && <Button variant="outline" className="rounded-full" onClick={() => void download()} disabled={pending}><Download className="mr-2 h-4 w-4" aria-hidden />{pending ? "Preparing…" : "Download demo snapshot"}</Button>}
    </Card>
  );
}

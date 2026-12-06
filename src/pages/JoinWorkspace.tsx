import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Building2, Check, Loader2, ShieldAlert, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import InviteStatusChip from "@/components/InviteStatusChip";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db as backendDb } from "@/lib/backend";
import { db as repoDb } from "@/lib/db";
import { toast } from "sonner";

type JoinState = "loading" | "invalid" | "pending" | "resolved" | "acting";

export default function JoinWorkspace() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { refreshWorkspaces, refreshTeamMembers } = useWorkspace();

  const [state, setState] = useState<JoinState>("loading");
  const [invite, setInvite] = useState<any>(null);
  const [workspaceName, setWorkspaceName] = useState<string>("");
  const [inviterName, setInviterName] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!token) {
        setState("invalid");
        setErrorMessage("This invite link is missing its token.");
        return;
      }
      try {
        const row = await (repoDb as any).invites.getByToken(token);
        if (cancelled) return;
        if (!row) {
          setState("invalid");
          setErrorMessage("This invite link is invalid or has expired.");
          return;
        }
        setInvite(row);
        if (row.status && row.status !== "Pending") {
          setState("resolved");
          return;
        }
        // Workspace name: prefer data on the invite row, else look the
        // workspace up through the backend client surface.
        let name = row.workspace_name || row.workspaces?.name || "";
        if (!name && row.workspace_id) {
          try {
            const { data } = await backendDb
              .from("workspaces")
              .select("name")
              .eq("id", row.workspace_id)
              .maybeSingle();
            if (data?.name) name = data.name;
          } catch (_) { /* fall through to generic label */ }
        }
        if (!cancelled) setWorkspaceName(name || "a workspace");

        let inviter = row.inviter_name || row.invited_by_name || "";
        if (!inviter && row.invited_by) {
          try {
            const profile = await (repoDb as any).profiles.get(row.invited_by);
            if (profile?.name) inviter = profile.name;
            else if (profile?.email) inviter = profile.email;
          } catch (_) { /* inviter is optional display data */ }
        }
        if (!cancelled) setInviterName(inviter);
        if (!cancelled) setState("pending");
      } catch (err: any) {
        if (cancelled) return;
        setState("invalid");
        setErrorMessage(err?.message || "This invite link is invalid or has expired.");
      }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  const handleAccept = async () => {
    if (!token) return;
    setState("acting");
    try {
      await (repoDb as any).invites.accept(token);
      await refreshWorkspaces();
      await refreshTeamMembers();
      toast.success(`Welcome! You've joined ${workspaceName}.`);
      navigate("/dashboard");
    } catch (err: any) {
      toast.error(err?.message || "Failed to accept the invite. Please try again.");
      setState("pending");
    }
  };

  const handleDecline = async () => {
    if (!token) return;
    setState("acting");
    try {
      await (repoDb as any).invites.decline(token);
      toast.success("Invite declined.");
      navigate("/dashboard");
    } catch (err: any) {
      toast.error(err?.message || "Failed to decline the invite. Please try again.");
      setState("pending");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
        className="w-full max-w-md"
      >
        <Card className="p-8 space-y-6">
          {state === "loading" && (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Loading your invitation…</p>
            </div>
          )}

          {state === "invalid" && (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <ShieldAlert className="h-7 w-7" />
              </div>
              <h1 className="text-xl font-bold text-foreground">Invite not available</h1>
              <p className="text-sm text-muted-foreground">
                {errorMessage || "This invite link is invalid or has expired."}
              </p>
              <Button variant="outline" onClick={() => navigate("/dashboard")} className="mt-2">
                Go to dashboard
              </Button>
            </div>
          )}

          {state === "resolved" && invite && (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Building2 className="h-7 w-7" />
              </div>
              <h1 className="text-xl font-bold text-foreground">This invite has already been {String(invite.status).toLowerCase()}</h1>
              <p className="text-sm text-muted-foreground">
                This invitation is no longer pending, so there's nothing left to do here.
              </p>
              <InviteStatusChip status={invite.status} />
              <Button variant="outline" onClick={() => navigate("/dashboard")} className="mt-2">
                Go to dashboard
              </Button>
            </div>
          )}

          {(state === "pending" || state === "acting") && invite && (
            <>
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserPlus className="h-7 w-7" />
                </div>
                <h1 className="text-xl font-bold text-foreground">You've been invited</h1>
                <p className="text-sm text-muted-foreground">
                  {inviterName ? (
                    <><span className="font-medium text-foreground">{inviterName}</span> invited you to join </>
                  ) : (
                    <>You've been invited to join </>
                  )}
                  <span className="font-medium text-foreground">{workspaceName}</span>
                  {invite.role ? <> as a <span className="font-medium text-foreground">{invite.role}</span></> : null}.
                </p>
                <div className="flex items-center gap-2">
                  <InviteStatusChip status={invite.status || "Pending"} />
                  {invite.email && <span className="text-xs text-muted-foreground">{invite.email}</span>}
                </div>
              </div>
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1" onClick={handleDecline} disabled={state === "acting"}>
                  <X className="mr-2 h-4 w-4" /> Decline
                </Button>
                <Button className="flex-1" onClick={handleAccept} disabled={state === "acting"}>
                  {state === "acting" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                  Accept invite
                </Button>
              </div>
            </>
          )}
        </Card>
      </motion.div>
    </div>
  );
}

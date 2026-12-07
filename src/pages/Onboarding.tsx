import { useState, useEffect, useRef } from "react";
import { provisionWorkspace } from "@/contexts/WorkspaceContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { backendMode, db } from "@/lib/backend";
import { verifyWorkspaceRole } from "@/lib/backend/workspaceMembership";
import { db as repoDb } from "@/lib/db";
import { toast } from "sonner";

interface StepFailure {
  key: string;
  label: string;
  error: string;
}



export default function Onboarding() {
  // The backend adapter still uses the demo identity in Firebase mode.
  // Do not provision a remote workspace with that identity.
  return backendMode === "local" ? <DemoWorkspaceSetup /> : <Navigate to="/auth" replace />;
}

function DemoWorkspaceSetup() {
  const [entry, setEntry] = useState<"checking" | "new" | "unavailable">("checking");
  const [entryAttempt, setEntryAttempt] = useState(0);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [failures, setFailures] = useState<StepFailure[]>([]);
  // IDs created by the provisioning run, kept so a Retry re-runs only the
  // failed steps instead of creating a second organization/workspace.
  const runRef = useRef<{ userId: string; organizationId: string | null; workspaceId: string | null }>({
    userId: "",
    organizationId: null,
    workspaceId: null,
  });

  const navigate = useNavigate();

  const [workspaceData, setWorkspaceData] = useState({
    name: "",
    industry: "",
    size: "",
    color: "#3b82f6",
    team: [{ email: "", role: "Member" }],
    client: { name: "", company: "", email: "" },
    project: { name: "", description: "", priority: "Medium" }
  });

  useEffect(() => {
    let cancelled = false;
    setEntry("checking");
    const checkSessionAndWorkspace = async () => {
      try {
        const { data: { session }, error: sessionError } = await db.auth.getSession();
        if (sessionError) throw sessionError;
        if (cancelled) return;
        if (!session?.user?.id) {
          navigate("/auth", { replace: true });
          return;
        }
        const userId = session.user.id;
        const { data: memberships, error: membershipError } = await db.from("workspace_members")
          .select("workspace_id,user_id,role,status").eq("user_id", userId);
        if (membershipError || !Array.isArray(memberships)) throw membershipError || new Error("Workspace memberships unavailable");
        const workspaceIds = [...new Set<string>(memberships
          .map((row: { workspace_id?: string }) => row.workspace_id)
          .filter((id: unknown): id is string => typeof id === "string" && !!verifyWorkspaceRole(memberships, id, userId, true)))];
        if (workspaceIds.length) {
          const { data: workspaces, error: workspaceError } = await db.from("workspaces").select("id").in("id", workspaceIds);
          if (workspaceError || !Array.isArray(workspaces)) throw workspaceError || new Error("Workspace records unavailable");
          if (workspaces.some((row: { id: string }) => workspaceIds.includes(row.id))) {
            if (!cancelled) navigate("/dashboard", { replace: true });
            return;
          }
        }
        if (!cancelled) setEntry("new");
      } catch {
        if (!cancelled) setEntry("unavailable");
      }
    };
    void checkSessionAndWorkspace();
    return () => { cancelled = true; };
  }, [navigate, entryAttempt]);

  const nextStep = () => {
    if (step < 5) {
      setStep(step + 1);
    } else {
      handleComplete();
    }
  };

  // Each provisioning step is a named, individually retryable unit. Steps
  // that already succeeded in a previous run are skipped on retry.
  const buildSteps = (user: any): { key: string; label: string; run: () => Promise<void> }[] => {
    const run = runRef.current;
    return [
      {
        key: 'profile', label: 'Your profile',
        run: async () => {
          const { data: profile, error } = await db.from('profiles').select('id').eq('id', user.id).maybeSingle();
          if (error) throw new Error(`Profile check failed: ${error.message}`);
          if (!profile) {
            const { error: insertError } = await db.from('profiles').insert({
              id: user.id,
              email: user.email!,
              name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
              updated_at: new Date().toISOString()
            });
            if (insertError) throw new Error(`Profile creation failed: ${insertError.message}`);
          }
        },
      },
      {
        key: 'organization', label: 'Organization',
        run: async () => {
          if (run.organizationId) return;
          const { data: existingMember } = await db.from('organization_members')
            .select('organization_id').eq('profile_id', user.id as any).maybeSingle();
          if (existingMember && existingMember.organization_id) {
            run.organizationId = existingMember.organization_id;
            return;
          }
          const { data: org, error: orgError } = await (db.from('organizations').insert({
            name: workspaceData.name,
            created_by: user.id
          } as any).select().maybeSingle());
          if (orgError) throw new Error(`Organization Error: ${orgError.message}`);
          if (!org) throw new Error("Failed to create organization.");
          run.organizationId = org.id;
          const { error: memberError } = await db.from('organization_members').insert({
            organization_id: run.organizationId,
            profile_id: user.id,
            role: 'Owner'
          } as any);
          if (memberError) throw new Error(`Organization membership failed: ${memberError.message}`);
        },
      },
      {
        key: 'workspace', label: 'Workspace',
        run: async () => {
          if (run.workspaceId) return;
          const wsPayload: any = { name: workspaceData.name, organization_id: run.organizationId as string };
          try { wsPayload.created_by = user.id; } catch (_) {}
          const { data: workspace, error: wsError } = await db.from('workspaces').insert(wsPayload).select().maybeSingle();
          if (wsError) throw new Error(`Workspace Error: ${wsError.message}`);
          if (!workspace) throw new Error("Failed to create workspace.");
          run.workspaceId = workspace.id;
        },
      },
      {
        key: 'workspace_member', label: 'Workspace membership',
        run: async () => {
          const { error } = await db.from('workspace_members').insert({
            workspace_id: run.workspaceId,
            user_id: user.id,
            role: 'Owner'
          });
          if (error && error.code !== '23505') throw error;
        },
      },
      {
        key: 'provision', label: 'Default channels, folders and settings',
        run: async () => {
          const result = await provisionWorkspace(run.workspaceId!, user.id);
          if (!result.success) {
            throw new Error(result.failures.map(f => `${f.step}: ${f.error}`).join('; '));
          }
        },
      },
      {
        key: 'invites', label: 'Team invites',
        run: async () => {
          const validInvites = workspaceData.team.filter(m => m.email.trim());
          for (const m of validInvites) {
            await (repoDb as any).invites.create({
              workspace_id: run.workspaceId,
              email: m.email.trim(),
              name: m.email.trim().split('@')[0],
              role: m.role,
              invited_by: user.id,
            });
          }
        },
      },
      {
        key: 'client', label: 'First client',
        run: async () => {
          const c = workspaceData.client;
          if (!c.name.trim() && !c.company.trim() && !c.email.trim()) return;
          await (repoDb as any).clients.create({
            workspace_id: run.workspaceId,
            name: c.name,
            company: c.company,
            email: c.email,
          });
        },
      },
      {
        key: 'project', label: 'First project',
        run: async () => {
          if (!workspaceData.project.name.trim()) return;
          const { error } = await db.from('projects').insert({
            workspace_id: run.workspaceId,
            name: workspaceData.project.name,
            description: workspaceData.project.description,
            status: 'Planning',
            created_by: user.id
          } as any);
          if (error) throw error;
        },
      },
      {
        key: 'settings', label: 'Workspace settings (industry & brand colour)',
        run: async () => {
          // Merge into the existing settings row (same upsert path
          // WorkspaceContext.updateWorkspace uses) so provisioning defaults
          // are preserved.
          const { data: existingRow } = await db.from('workspace_settings')
            .select('settings').eq('workspace_id', run.workspaceId).maybeSingle();
          const currentSettings: Record<string, any> =
            (existingRow && (existingRow as any).settings && typeof (existingRow as any).settings === 'object')
              ? ((existingRow as any).settings as Record<string, any>)
              : {};
          const { error } = await db.from('workspace_settings').upsert({
            workspace_id: run.workspaceId,
            settings: {
              ...currentSettings,
              industry: workspaceData.industry || undefined,
              theme_mode: 'system',
              brand_color: workspaceData.color,
              color: workspaceData.color,
              brandColor: workspaceData.color,
            },
          }, { onConflict: 'workspace_id' });
          if (error) throw error;
        },
      },
    ];
  };

  const runSteps = async (onlyKeys?: string[]) => {
    setLoading(true);
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) throw new Error("No user found");
      runRef.current.userId = user.id;

      const steps = buildSteps(user).filter(s => !onlyKeys || onlyKeys.includes(s.key));
      const newFailures: StepFailure[] = [];
      for (const s of steps) {
        try {
          await s.run();
        } catch (err: any) {
          newFailures.push({ key: s.key, label: s.label, error: err?.message || String(err) });
        }
      }

      // Keep failures from steps that were not re-run this time.
      const remaining = onlyKeys
        ? [...failures.filter(f => !onlyKeys.includes(f.key)), ...newFailures]
        : newFailures;
      setFailures(remaining);

      if (remaining.length === 0 && runRef.current.workspaceId) {
        toast.success("Workspace setup complete!");
        localStorage.setItem('oneflow_activeWorkspaceId', runRef.current.workspaceId);
        navigate("/dashboard");
      }
    } catch (error: any) {
      console.error("Onboarding error:", error);
      toast.error(error.message || "An error occurred during setup");
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = () => runSteps();
  const handleRetryFailed = () => runSteps(failures.map(f => f.key));
  const handleContinueAnyway = () => {
    if (runRef.current.workspaceId) {
      localStorage.setItem('oneflow_activeWorkspaceId', runRef.current.workspaceId);
    }
    navigate("/dashboard");
  };

  if (entry !== "new") {
    return <main className="grid min-h-dvh place-items-center bg-background p-4">
      <section aria-label="Workspace setup" className="w-full max-w-md rounded-xl border border-border bg-card p-6">
        {entry === "checking" ? <p role="status">Checking for your sample workspace…</p> : (
          <>
            <p role="alert">Couldn’t check your workspace. No workspace was created.</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => setEntryAttempt((attempt) => attempt + 1)}>Retry workspace check</Button>
              <Button asChild variant="outline"><Link to="/auth">Back to demo entry</Link></Button>
            </div>
          </>
        )}
      </section>
    </main>;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-tr from-primary/10 via-background to-secondary/10 -z-10" />
      <div className="w-full max-w-xl">
        <div className="mb-8 flex items-center justify-between px-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${
                step >= i ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20" : "bg-muted text-muted-foreground border border-border"
              }`}>
                {i}
              </div>
              {i < 5 && (
                <div className={`w-full h-1 mx-2 rounded-full transition-colors ${
                  step > i ? "bg-primary" : "bg-border"
                }`} />
              )}
            </div>
          ))}
        </div>

        <div className="glass p-8 rounded-2xl border border-border/50 relative min-h-[400px]">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <div>
                  <h2 className="text-3xl font-bold text-foreground mb-2">Create Workspace</h2>
                  <p className="text-muted-foreground">Set up a sample workspace in this browser. Use fictional names and sample details only.</p>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Workspace Name <span className="text-destructive">*</span></Label>
                    <Input placeholder="Acme Corp" value={workspaceData.name} onChange={(e) => setWorkspaceData({...workspaceData, name: e.target.value})} autoFocus />
                  </div>
                  <div className="space-y-2">
                    <Label>Industry</Label>
                    <Select onValueChange={(v) => setWorkspaceData({...workspaceData, industry: v})}>
                      <SelectTrigger><SelectValue placeholder="Select industry" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tech">Technology</SelectItem>
                        <SelectItem value="agency">Agency</SelectItem>
                        <SelectItem value="consulting">Consulting</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <div>
                  <h2 className="text-3xl font-bold text-foreground mb-2">Invite Team</h2>
                  <p className="text-muted-foreground">Collaborate with your colleagues.</p>
                </div>
                <div className="space-y-4">
                  {workspaceData.team.map((m, i) => (
                    <div key={i} className="flex gap-2">
                      <Input placeholder="email@company.com" value={m.email} onChange={(e) => {
                        const newTeam = [...workspaceData.team];
                        newTeam[i].email = e.target.value;
                        setWorkspaceData({...workspaceData, team: newTeam});
                      }} />
                      <Select value={m.role} onValueChange={(v) => {
                        const newTeam = [...workspaceData.team];
                        newTeam[i].role = v;
                        setWorkspaceData({...workspaceData, team: newTeam});
                      }}>
                        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Admin">Admin</SelectItem>
                          <SelectItem value="Member">Member</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                  <Button variant="outline" onClick={() => setWorkspaceData({...workspaceData, team: [...workspaceData.team, { email: "", role: "Member" }]})} className="w-full">Add Another</Button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <div>
                  <h2 className="text-3xl font-bold text-foreground mb-2">Add First Client</h2>
                  <p className="text-muted-foreground">Setup your first client relationship.</p>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Client Name</Label>
                    <Input placeholder="John Doe" value={workspaceData.client.name} onChange={(e) => setWorkspaceData({...workspaceData, client: {...workspaceData.client, name: e.target.value}})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Company</Label>
                    <Input placeholder="Client Corp" value={workspaceData.client.company} onChange={(e) => setWorkspaceData({...workspaceData, client: {...workspaceData.client, company: e.target.value}})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input type="email" placeholder="client@company.com" value={workspaceData.client.email} onChange={(e) => setWorkspaceData({...workspaceData, client: {...workspaceData.client, email: e.target.value}})} />
                  </div>
                </div>
              </motion.div>
            )}

            {step === 4 && (
              <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <div>
                  <h2 className="text-3xl font-bold text-foreground mb-2">First Project</h2>
                  <p className="text-muted-foreground">What are you working on first?</p>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Project Name</Label>
                    <Input placeholder="Website Redesign" value={workspaceData.project.name} onChange={(e) => setWorkspaceData({...workspaceData, project: {...workspaceData.project, name: e.target.value}})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Description</Label>
                    <Input placeholder="High-level goals..." value={workspaceData.project.description} onChange={(e) => setWorkspaceData({...workspaceData, project: {...workspaceData.project, description: e.target.value}})} />
                  </div>
                </div>
              </motion.div>
            )}

            {step === 5 && (
              <motion.div key="step5" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <div>
                  <h2 className="text-3xl font-bold text-foreground mb-2">Workspace Settings</h2>
                  <p className="text-muted-foreground">Customize your workspace appearance.</p>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Brand Color (Optional)</Label>
                    <div className="flex items-center gap-4">
                      <Input type="color" value={workspaceData.color} onChange={(e) => setWorkspaceData({...workspaceData, color: e.target.value})} className="w-16 h-12 p-1 cursor-pointer" />
                      <span className="text-sm font-medium">{workspaceData.color}</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {failures.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 26 }}
              className="mb-24 rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3"
              role="alert"
            >
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" />
                <p className="text-sm font-semibold">Some setup steps didn't complete</p>
              </div>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {failures.map(f => (
                  <li key={f.key}><span className="font-medium text-foreground">{f.label}:</span> {f.error}</li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleRetryFailed} disabled={loading}>
                  <RotateCcw className="mr-2 h-3.5 w-3.5" /> {loading ? "Retrying..." : "Retry failed steps"}
                </Button>
                <Button size="sm" variant="ghost" onClick={handleContinueAnyway} disabled={loading}>
                  Continue anyway
                </Button>
              </div>
            </motion.div>
          )}

          <div className="absolute bottom-8 left-8 right-8 flex justify-between mt-8 pt-6 border-t border-border">
            <Button variant="ghost" onClick={() => step > 1 ? setStep(step - 1) : null} className={step === 1 ? "invisible" : ""} disabled={loading}>Back</Button>
            <div className="flex gap-4">
              {step > 1 && <Button variant="ghost" onClick={nextStep} disabled={loading}>Skip</Button>}
              <Button onClick={nextStep} disabled={loading || (step === 1 && !workspaceData.name.trim())} className="bg-primary hover:bg-primary/90 text-primary-foreground px-8">
                {loading ? "Saving..." : (step === 5 ? "Complete Setup" : "Continue")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

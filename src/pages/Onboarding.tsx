import { useState, useEffect } from "react";
import { provisionWorkspace } from "@/contexts/WorkspaceContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";



export default function Onboarding() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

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
    const checkSessionAndWorkspace = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/");
        return;
      }
      
      // Check if user already has a workspace via organization_members (primary) or workspace_members (fallback)
      try {
        const { data: orgMember } = await supabase
          .from('organization_members')
          .select('organization_id')
          .eq('profile_id', session.user.id)
          .limit(1);
          
        if (orgMember && orgMember.length > 0) {
          // Check if they also have a workspace
          const { data: ws } = await supabase
            .from('workspaces')
            .select('id')
            .limit(1);
          if (ws && ws.length > 0) {
            navigate("/dashboard");
            return;
          }
        }
      } catch (e) {
        // Fallback: try workspace_members
        try {
          const { data } = await supabase
            .from('workspace_members')
            .select('workspace_id')
            .eq('user_id', session.user.id)
            .limit(1);
          if (data && data.length > 0) {
            navigate("/dashboard");
          }
        } catch (_) { /* new user, show onboarding */ }
      }
    };
    checkSessionAndWorkspace();
  }, [navigate]);

  const nextStep = () => {
    if (step < 5) {
      setStep(step + 1);
    } else {
      handleComplete();
    }
  };

  const handleComplete = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No user found");

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle();
      
      if (profileError) throw new Error(`Profile check failed: ${profileError.message}`);

      if (!profile) {
        const { error: insertError } = await supabase.from('profiles').insert({
          id: user.id,
          email: user.email!,
          name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
          updated_at: new Date().toISOString()
        });
        if (insertError) throw new Error(`Profile creation failed: ${insertError.message}`);
      }

      let organizationId = null;
      const { data: existingMember } = await supabase
        .from('organization_members')
        .select('organization_id')
        .eq('profile_id', user.id as any)
        .maybeSingle();

      if (existingMember && existingMember.organization_id) {
        organizationId = existingMember.organization_id;
      } else {
        const { data: org, error: orgError } = await (supabase.from('organizations').insert({
          name: workspaceData.name,
          created_by: user.id
        } as any).select().maybeSingle());
        
        if (orgError) throw new Error(`Organization Error: ${orgError.message}`);
        if (!org) throw new Error("Failed to create organization.");
        
        organizationId = org.id;

        if (organizationId) {
          await supabase.from('organization_members').insert({
            organization_id: organizationId,
            profile_id: user.id,
            role: 'Owner'
          } as any);
        }
      }

      const wsPayload: any = {
        name: workspaceData.name,
        organization_id: organizationId as string,
      };
      // created_by may or may not exist depending on schema version
      try { wsPayload.created_by = user.id; } catch (_) {}

      const { data: workspace, error: wsError } = await supabase
        .from('workspaces')
        .insert(wsPayload)
        .select()
        .maybeSingle();

      if (wsError) throw new Error(`Workspace Error: ${wsError.message}`);
      if (!workspace) throw new Error("Failed to create workspace.");

      const workspaceId = workspace.id;

      // workspace_members is optional — silently skip if table doesn't exist
      try {
        await supabase.from('workspace_members').insert({
          workspace_id: workspaceId,
          user_id: user.id,
          role: 'Owner'
        });
      } catch (e) {
        console.warn("workspace_members insert skipped:", e);
      }

      await provisionWorkspace(workspaceId, user.id);

      const validInvites = workspaceData.team.filter(m => m.email.trim());
      if (validInvites.length > 0) {
        try {
          const invitePayload = validInvites.map(m => ({
            workspace_id: workspaceId,
            email: m.email,
            role: m.role,
            status: 'Pending'
          }));
          await supabase.from('workspace_invites').insert(invitePayload);
        } catch (e) {
          console.warn("Failed to send invites:", e);
        }
      }

      if (workspaceData.project.name.trim()) {
        try {
          const { data: project } = await supabase.from('projects').insert({
            workspace_id: workspaceId,
            name: workspaceData.project.name,
            description: workspaceData.project.description,
            status: 'Planning',
            created_by: user.id
          } as any).select().maybeSingle();

          if (project) {
            // Task creation removed as per requirements
          }
        } catch (e) {
          console.warn("Failed to create project:", e);
        }
      }

      try {
        await supabase.from('workspace_settings').upsert({
          workspace_id: workspaceId,
          settings: { 
            theme_mode: 'system',
            brand_color: workspaceData.color || '#3b82f6',
            color: workspaceData.color || '#3b82f6'
          },
        }, { onConflict: 'workspace_id' });
      } catch (err) {
        console.warn("Failed to save workspace settings", err);
      }

      toast.success("Workspace setup complete!");
      localStorage.setItem('oneflow_activeWorkspaceId', workspaceId);
      window.location.href = "/dashboard";
    } catch (error: any) {
      console.error("Onboarding error:", error);
      toast.error(error.message || "An error occurred during setup");
    } finally {
      setLoading(false);
    }
  };



  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-tr from-primary/10 via-background to-secondary/10 -z-10" />
      <div className="w-full max-w-xl">
        <div className="mb-8 flex items-center justify-between px-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${
                step >= i ? "bg-primary text-white shadow-lg shadow-primary/20" : "bg-white/5 text-muted-foreground border border-white/10"
              }`}>
                {i}
              </div>
              {i < 5 && (
                <div className={`w-full h-1 mx-2 rounded-full transition-colors ${
                  step > i ? "bg-primary" : "bg-white/10"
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
                  <p className="text-muted-foreground">Let's setup your company hub.</p>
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

          <div className="absolute bottom-8 left-8 right-8 flex justify-between mt-8 pt-6 border-t border-border">
            <Button variant="ghost" onClick={() => step > 1 ? setStep(step - 1) : null} className={step === 1 ? "invisible" : ""} disabled={loading}>Back</Button>
            <div className="flex gap-4">
              {step > 1 && <Button variant="ghost" onClick={nextStep} disabled={loading}>Skip</Button>}
              <Button onClick={nextStep} disabled={loading || (step === 1 && !workspaceData.name.trim())} className="bg-primary hover:bg-primary/90 text-white px-8">
                {loading ? "Saving..." : (step === 5 ? "Complete Setup" : "Continue")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

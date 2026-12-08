import { appUrl, isPagesDemo } from "@/lib/appRouting";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { Link as RouterLink, useSearchParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Settings2, CreditCard, Link, Unlink, RefreshCw, Search, Plus, AlertTriangle, Zap, Building2, CircleUserRound, Globe2, Palette, Shield, ShieldCheck, UsersRound } from "lucide-react";
import { useWorkspace, type TeamMember, type Workspace } from "@/contexts/WorkspaceContext";
import { db as repoDb } from "@/lib/db";
import InviteStatusChip from "@/components/InviteStatusChip";
import { useToast } from "@/hooks/use-toast";
import { copyToClipboard } from "@/lib/utils";
import { extractColorsFromImage } from "@/lib/colorExtraction";
import { uploadFile } from "@/lib/storage";
import { profileAssetPath, workspaceAssetPath, uniqueFileName } from "@/lib/storagePaths";
import { addDemoEmployee, backendMode } from "@/lib/backend";
import { canAddDemoEmployee, demoEmployeeRole } from "@/lib/backend/demoEmployee";
import { verifyWorkspaceRole } from "@/lib/backend/workspaceMembership";
import { permittedSettingsTab, settingsAccess } from "./settingsAccess";

const SETTINGS_SECTIONS = [
  { value: "general", label: "General", icon: Settings2 },
  { value: "workspace", label: "Workspace", icon: Building2 },
  { value: "profile", label: "My Profile", icon: CircleUserRound },
  { value: "team", label: "Team Directory", icon: UsersRound },
  { value: "permissions", label: "Roles & Permissions", icon: ShieldCheck },
  { value: "integrations", label: "Integrations", icon: Link },
  { value: "appearance", label: "Appearance", icon: Palette },
  { value: "region", label: "Language & Region", icon: Globe2 },
  { value: "security", label: "Security", icon: Shield },
] as const;
const SETTINGS_TABS: readonly string[] = SETTINGS_SECTIONS.map(({ value }) => value);

function useWideSettingsNav() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export default function Settings() {
  const workspace = useWorkspace();
  return <WorkspaceSettings key={JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole])} />;
}

function WorkspaceSettings() {
  const wideNav = useWideSettingsNav();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") ?? "general";
  const requestedTab = SETTINGS_TABS.includes(tab) ? tab : "general";
  const setActiveTab = (value: string) => setSearchParams(value === "general" ? {} : { tab: value });
  const navigate = useNavigate();
  const { activeWorkspace, updateWorkspace, saveGeneralSettings, userProfile, updateUserProfile, deleteWorkspace, rolePermissions, setRolePermissions, workspaces, isPreviewingRole, userRole, refreshTeamMembers } = useWorkspace();
  const previewRole = isPreviewingRole ? userRole : undefined;
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [directoryState, setDirectoryState] = useState<"loading" | "ready" | "error">("loading");
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [verifiedRole, setVerifiedRole] = useState("");
  const [canCreateEmployee, setCanCreateEmployee] = useState(false);
  const [employeeOpen, setEmployeeOpen] = useState(false);
  const [employeeName, setEmployeeName] = useState("");
  const [employeeError, setEmployeeError] = useState("");
  const [addedEmployee, setAddedEmployee] = useState("");
  useEffect(() => {
    const id = activeWorkspace?.id;
    if (!id) return;
    let active = true;
    setDirectoryState("loading");
    setCanCreateEmployee(false);
    const load = async () => {
      try {
        const { db: backendDb } = await import("@/lib/backend");
        const { data: { user }, error: authError } = await backendDb.auth.getUser();
        if (authError || !user) throw new Error("Not authenticated");
        const { data: rows, error } = await backendDb.from("workspace_members")
          .select("workspace_id, user_id, role, status, profiles(id, name, email, avatar_url, status, department)").eq("workspace_id", id);
        if (error) throw error;
        const members: TeamMember[] = (rows ?? []).filter(row => row.workspace_id === id && row.user_id)
          .map(row => ({
            id: row.user_id, name: row.profiles?.name ?? (row.user_id === user.id ? userProfile.name : "Workspace member"),
            email: row.profiles?.email, role: row.role, status: row.status === "Suspended" ? "Suspended" : "Active",
            avatarUrl: row.profiles?.avatar_url ?? row.profiles?.avatarUrl,
            presence: row.profiles?.status, department: row.profiles?.department,
          }));
        const own = members.find(member => member.id === user.id);
        if (!own || own.status === "Suspended") throw new Error("Workspace membership unavailable");
        const { isAdmin, canAssign } = settingsAccess(own.role, previewRole);
        if (isAdmin) {
          const invites = await repoDb.invites.list(id);
          for (const invite of invites ?? []) {
            if (invite.workspace_id !== id || invite.status !== "Pending" || !canAssign(invite.role)) continue;
            const email = invite.email?.toLowerCase();
            if (members.some(member => member.id === invite.id || (email && member.email?.toLowerCase() === email))) continue;
            members.push({
              id: invite.id, inviteId: invite.id, token: invite.token, role: invite.role,
              name: invite.name || "Pending invite", email: invite.email, status: "Pending",
            });
          }
        }
        if (active) {
          const canonicalRole = verifyWorkspaceRole(rows ?? [], id, user.id, true);
          setCanCreateEmployee(backendMode === "local" && canAddDemoEmployee(canonicalRole?.role, previewRole));
          setTeamMembers(members); setVerifiedRole(own.role); setDirectoryState("ready");
        }
      } catch {
        if (active) { setTeamMembers([]); setVerifiedRole(""); setDirectoryState("error"); }
      }
    };
    void load();
    return () => { active = false; };
  }, [activeWorkspace?.id, userProfile.name, directoryAttempt, previewRole]);
  const access = settingsAccess(verifiedRole, previewRole);
  const { isOwner, isAdmin, canAssign } = access;
  const permittedTab = (value: string) => permittedSettingsTab(value, access);
  const activeTab = directoryState === "loading" || permittedTab(requestedTab) ? requestedTab : "profile";
  useEffect(() => {
    if (directoryState === "ready" && requestedTab !== activeTab) {
      setSearchParams({ tab: "profile" }, { replace: true });
    }
  }, [directoryState, requestedTab, activeTab, setSearchParams]);
  const assignableRoles = [...new Set(["Member", ...Object.keys(rolePermissions)])].filter(canAssign);
  const manageable = (member?: { id: string; role: string }) =>
    !!member && member.id !== userProfile?.id && member.role !== demoEmployeeRole && canAssign(member.role);
  const { toast } = useToast();
  const [memberSearch, setMemberSearch] = useState("");
  const memberSearchRef = useRef<HTMLInputElement>(null);
  const [memberRole, setMemberRole] = useState("");
  const [memberLimit, setMemberLimit] = useState(30);
  useEffect(() => { setMemberLimit(30); }, [memberSearch, memberRole, activeWorkspace?.id]);
  useEffect(() => { setMemberSearch(""); setMemberRole(""); }, [activeWorkspace?.id]);
  
  const [localBrandColor, applyBrandColor] = useState(activeWorkspace?.brandColor || "bg-blue-500");
  const [localAccentColor, applyAccentColor] = useState(activeWorkspace?.accentColor || "bg-indigo-500");
  const workspaceDraft = useRef({ name: 0, brandColor: 0, accentColor: 0 });
  const setLocalBrandColor = (value: string) => { workspaceDraft.current.brandColor++; applyBrandColor(value); };
  const setLocalAccentColor = (value: string) => { workspaceDraft.current.accentColor++; applyAccentColor(value); };
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const inviteCreationLock = useRef(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteShare, setInviteShare] = useState<{ email: string; link: string } | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const inviteShareRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inviteOpen && inviteShare) inviteShareRef.current?.focus();
  }, [inviteOpen, inviteShare]);
  const isDemoInvite = backendMode === "local" || isPagesDemo;
  const [memberToDelete, setMemberToDelete] = useState<any>(null);
  const [transferTarget, setTransferTarget] = useState<TeamMember | null>(null);
  const [transferring, setTransferring] = useState(false);
  const handleTransfer = async () => {
    if (backendMode !== "local" || verifiedRole !== "Owner" || !userProfile?.id ||
        !activeWorkspace || !transferTarget || !manageable(transferTarget) || transferring) return;
    setTransferring(true);
    try {
      const { db: backendDb } = await import("@/lib/backend");
      const { data: rows, error } = await backendDb.from("workspace_members").select("*")
        .eq("workspace_id", activeWorkspace.id).in("user_id", [userProfile.id, transferTarget.id]);
      if (error) throw error;
      const me = rows?.find(row => row.user_id === userProfile.id && row.role === "Owner" && row.status === "Active");
      const next = rows?.find(row => row.user_id === transferTarget.id && canAssign(row.role) && row.status === "Active");
      if (!me?.id || !next?.id || me.id === next.id || rows.length !== 2) throw new Error("Ownership or membership has changed");
      // The local adapter persists both updated rows with one browser-storage write.
      const { error: saveError } = await backendDb.from("workspace_members").upsert([
        { ...me, role: "Admin" },
        { ...next, role: "Owner" },
      ]);
      if (saveError) throw saveError;
      setTransferTarget(null);
      setVerifiedRole("Admin");
      setTeamMembers(current => current.map(member => member.id === me.user_id
        ? { ...member, role: "Admin" } : member.id === next.user_id ? { ...member, role: "Owner" } : member));
      toast({ title: "Demo ownership transferred", description: `${transferTarget.name} is now the owner in this browser.` });
    } catch {
      toast({ title: "Couldn’t transfer ownership", description: "Refresh the team directory and try again.", variant: "destructive" });
    } finally {
      setTransferring(false);
    }
  };
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Member");
  const [inviteName, setInviteName] = useState("");
  const [editMemberName, setEditMemberName] = useState("");
  const [editMemberRole, setEditMemberRole] = useState("");
  const [localName, applyWorkspaceName] = useState(activeWorkspace?.name || "");
  const setLocalName = (value: string) => { workspaceDraft.current.name++; applyWorkspaceName(value); };
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaveError, setSettingsSaveError] = useState<{ section: string; message: string } | null>(null);
  const [appearanceDraft, setAppearanceDraft] = useState<NonNullable<Workspace["appearance"]> | null>(null);
  const appearance = appearanceDraft ?? activeWorkspace?.appearance ?? {};
  const setAppearance = (patch: Partial<NonNullable<Workspace["appearance"]>>) =>
    setAppearanceDraft(draft => ({ ...(draft ?? activeWorkspace?.appearance), ...patch }));
  const generalSaveLock = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [suggestedColors, setSuggestedColors] = useState<{primary: string, secondary: string, accent: string} | null>(null);
  const [showColorSuggestion, setShowColorSuggestion] = useState(false);

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [deleteWorkspaceOpen, setDeleteWorkspaceOpen] = useState(false);
  const [isDeletingWorkspace, setIsDeletingWorkspace] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingProfile, setIsUploadingProfile] = useState(false);



  const [localProfile, setLocalProfile] = useState(userProfile);
  const profileFileRef = useRef<HTMLInputElement>(null);

  const handleProfileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast({ title: "Invalid File", description: "Please upload a JPG, PNG, or WebP image.", variant: "destructive" });
      return;
    }
    try {
      setIsUploadingProfile(true);
      toast({ title: "Uploading...", description: "Uploading profile photo..." });
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const filePath = profileAssetPath(user.id, uniqueFileName(file.name));
      const { url: publicUrl } = await uploadFile(filePath, file, { upsert: true });

      setLocalProfile(prev => ({ ...prev, avatarUrl: publicUrl }));
      await updateUserProfile({ avatarUrl: publicUrl });
      toast({ title: "Success", description: "Profile photo updated successfully." });
    } catch (error: any) {
      console.error('Profile upload error:', error);
      toast({ title: "Upload Failed", description: error.message || "Failed to upload photo. Please try again.", variant: "destructive" });
    } finally {
      setIsUploadingProfile(false);
      if (profileFileRef.current) profileFileRef.current.value = '';
    }
  };


  const [regionSettings, setRegionSettings] = useState(userProfile.region || {
    language: 'English US',
    timezone: 'Auto Detect',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '12 Hour'
  });

  const handleDeleteMember = async () => {
    if (!activeWorkspace || !manageable(memberToDelete)) return;
    try {
      const { db: backendDb } = await import('@/lib/backend');
      const memberWithStatus = memberToDelete as any;
      if (memberWithStatus.status === 'Pending') {
        // Revoking a pending invite goes through the invites repository.
        const { error } = await backendDb.from('workspace_invites').delete()
          .eq('workspace_id', activeWorkspace.id).eq('id', memberWithStatus.inviteId || memberToDelete.id).eq('status', 'Pending');
        if (error) throw error;
      } else {
        const { error: wmError } = await (backendDb.from('workspace_members') as any).delete().eq('workspace_id', activeWorkspace?.id).eq('user_id', memberWithStatus.id);
        if (wmError) throw wmError;
      }
      setTeamMembers(teamMembers.filter((m: any) => m.id !== memberToDelete.id));
      setMemberToDelete(null);
      toast(memberWithStatus.status === "Pending" ? { title: "Invitation revoked", description: "The invite link is no longer valid." } : { title: "Removed", description: "Team member has been removed." });
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to remove member", variant: "destructive" });
    }
  };

  const handleSaveRegion = async () => {
    await updateUserProfile({ region: regionSettings });
    toast({
      title: "Region settings updated",
      description: "Your language and region preferences have been saved.",
    });
  };

  const handleSaveProfile = async () => {
    await updateUserProfile(localProfile);
    toast({ title: "Profile Saved", description: "Your profile has been updated successfully." });
  };

  const handleAddEmployee = () => {
    if (!canCreateEmployee || !activeWorkspace?.id || !userProfile?.id) return;
    try {
      const employee = addDemoEmployee(activeWorkspace.id, userProfile.id, employeeName);
      setTeamMembers(current => [...current, { ...employee, email: "" }]);
      setMemberSearch(employee.name);
      setMemberRole("");
      setAddedEmployee(employee.name);
      setEmployeeOpen(false);
      setEmployeeName("");
      setEmployeeError("");
      void refreshTeamMembers();
    } catch (error) {
      setEmployeeError(error instanceof Error && error.name !== "QuotaExceededError"
        ? error.message : "Couldn’t save the employee in this browser. Try freeing up some storage.");
    }
  };

  const handleInvite = async () => {
    if (!isAdmin || !assignableRoles.includes(inviteRole) || inviteCreationLock.current) return;
    const name = inviteName.trim();
    const email = inviteEmail.trim();
    if (!name || !email || !activeWorkspace) {
      setInviteError("Enter the full name and email address.");
      return;
    }
    if (teamMembers.some(member => member.email?.toLowerCase() === email.toLowerCase())) {
      setInviteError("This email already has a workspace member or invitation.");
      return;
    }

    inviteCreationLock.current = true;
    setCreatingInvite(true);
    setInviteError("");
    try {
      const { db: backendDb } = await import("@/lib/backend");
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const invite = await repoDb.invites.create({
        workspace_id: activeWorkspace.id,
        email,
        name,
        role: inviteRole,
        invited_by: user.id,
      });

      if (!invite?.id) throw new Error("Couldn’t verify the invitation. Refresh the directory before retrying.");
      setTeamMembers(current => [...current, {
        id: invite.id,
        name: invite.name || name,
        email: invite.email || email,
        role: invite.role || inviteRole,
        status: "Pending",
        inviteId: invite.id,
        token: invite.token,
      }]);
      if (!showInviteLink(invite.token, email)) setInviteOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("Member");
    } catch (error: unknown) {
      setInviteError(error instanceof Error ? error.message : "Couldn’t create the invitation. Try again.");
    } finally {
      inviteCreationLock.current = false;
      setCreatingInvite(false);
    }
  };

  function showInviteLink(token?: string, email?: string) {
    if (!token) {
      toast({ title: "Invite link unavailable", description: "Refresh the directory before reopening the link.", variant: "destructive" });
      return false;
    }
    setInviteCopied(false);
    setInviteShare({ email: email ?? "This invite", link: appUrl(`/join/${encodeURIComponent(token)}`) });
    setInviteOpen(true);
    return true;
  }

  const handleCopyInviteLink = async () => {
    if (!inviteShare) return;
    try {
      await copyToClipboard(inviteShare.link);
      setInviteCopied(true);
    } catch {
      inviteShareRef.current?.focus();
      inviteShareRef.current?.select();
      toast({ title: "Couldn’t copy automatically", description: "The link is selected so you can copy it manually.", variant: "destructive" });
    }
  };

  const handleResendInvite = async (member: TeamMember) => {
    if (!manageable(member) || member.status !== "Pending" || isDemoInvite) return;
    try {
      const invite = await repoDb.invites.resend(member.inviteId || member.id);
      showInviteLink(invite?.token, member.email);
    } catch (e: any) {
      toast({ title: "Couldn't retry the invitation", description: e.message, variant: "destructive" });
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "Logo is too large", description: "Choose an image of 2 MB or smaller.", variant: "destructive" });
      e.target.value = "";
      return;
    }
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast({ title: "Invalid File", description: "Please upload a JPG, PNG, or WebP image.", variant: "destructive" });
      return;
    }
    if (!activeWorkspace || !isAdmin) return;

    try {
      setIsUploadingLogo(true);
      toast({ title: "Uploading...", description: "Uploading workspace logo..." });

      const fileExt = file.name.split('.').pop();
      const filePath = workspaceAssetPath(activeWorkspace.id, `logo.${fileExt}`);
      const { url: publicUrl } = await uploadFile(filePath, file, { upsert: true });

      updateWorkspace(activeWorkspace.id, { logoUrl: publicUrl });
      toast({ title: "Logo Updated", description: "Workspace logo has been saved. Analyzing brand colors..." });

      // Extract brand colors from the uploaded logo
      const colors = await extractColorsFromImage(publicUrl.split('?')[0]);
      if (colors) {
        setSuggestedColors(colors);
        setShowColorSuggestion(true);
      }
    } catch (error: any) {
      console.error('Logo upload error:', error);
      const isBucketError = error.message?.toLowerCase().includes('bucket') || error.message?.toLowerCase().includes('not found');
      toast({
        title: "Upload Failed",
        description: isBucketError
          ? "Workspace storage isn’t available. Try again or ask a workspace administrator for help."
          : error.message || "Failed to upload logo. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };


  useEffect(() => {
    if (!activeWorkspace) return;
    if (!workspaceDraft.current.brandColor) applyBrandColor(activeWorkspace.brandColor || "bg-blue-500");
    if (!workspaceDraft.current.accentColor) applyAccentColor(activeWorkspace.accentColor || "bg-indigo-500");
    if (!workspaceDraft.current.name) applyWorkspaceName(activeWorkspace.name);
  }, [activeWorkspace?.id, activeWorkspace?.name, activeWorkspace?.brandColor, activeWorkspace?.accentColor]);

  const handleSaveSettings = async (section: "general" | "workspace" | "appearance") => {
    const saveAppearance = section === "appearance";
    if (!activeWorkspace || !isAdmin || (!saveAppearance && !localName.trim()) || generalSaveLock.current) return;
    generalSaveLock.current = true;
    setSavingSettings(true);
    setSettingsSaveError(null);
    const submittedDraft = { ...workspaceDraft.current };
    try {
      await saveGeneralSettings(activeWorkspace.id, {
        ...(!saveAppearance ? { name: localName.trim() } : {}),
        ...(saveAppearance ? { appearance: Object.fromEntries(Object.entries(appearance).filter((entry): entry is [string, string] => typeof entry[1] === "string")) } : {}),
        brandColor: localBrandColor,
        accentColor: localAccentColor,
        color: localBrandColor.startsWith("#") ? "bg-primary text-primary-foreground ring-primary" : `${localBrandColor} text-white ring-${localBrandColor.replace("bg-", "")}`,
      });
      for (const key of ["name", "brandColor", "accentColor"] as const) {
        if (key === "name" && saveAppearance) continue;
        if (workspaceDraft.current[key] === submittedDraft[key]) workspaceDraft.current[key] = 0;
      }
      if (saveAppearance) setAppearanceDraft(draft => draft === appearanceDraft ? null : draft);
      toast({ title: saveAppearance ? "Appearance Saved" : "Settings Saved", description: "Workspace settings have been updated." });
    } catch (error) {
      setSettingsSaveError({ section, message: error instanceof DOMException && error.name === "QuotaExceededError"
        ? "Browser storage is full. Free up space and try again."
        : error instanceof Error ? error.message : "Workspace settings couldn’t be saved. Try again." });
    } finally {
      generalSaveLock.current = false;
      setSavingSettings(false);
    }
  };
  const saveError = (section: string) => settingsSaveError?.section === section &&
    <p role="alert" className="text-sm text-foreground">{settingsSaveError.message}</p>;
  const directory = teamMembers;
  const memberQuery = memberSearch.trim().toLowerCase();
  const filteredDirectory = useMemo(() => directory.filter((member) =>
    (!memberRole || member.role === memberRole) &&
    [member.name, member.email, member.department].some((value) => value?.toLowerCase().includes(memberQuery)),
  ), [directory, memberQuery, memberRole]);
  const availableMemberRoles = useMemo(() => [...new Set(directory.map((member) => member.role))].sort(), [directory]);

  if (!activeWorkspace) {
    return <div className="p-8 text-center text-muted-foreground">No active workspace. Please create one to manage settings.</div>;
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[85rem] space-y-5 sm:space-y-6">
      <Dialog open={showColorSuggestion} onOpenChange={setShowColorSuggestion}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>Suggested Brand Colors Detected</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm text-muted-foreground">We analyzed your uploaded logo and extracted these brand colors. Would you like to apply them to your workspace?</p>
            {suggestedColors && (
              <div className="flex gap-4 items-center justify-center py-4">
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 rounded-full border shadow-sm" style={{ backgroundColor: suggestedColors.primary }} />
                  <span className="text-xs text-muted-foreground">Primary</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 rounded-full border shadow-sm" style={{ backgroundColor: suggestedColors.secondary }} />
                  <span className="text-xs text-muted-foreground">Secondary</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 rounded-full border shadow-sm" style={{ backgroundColor: suggestedColors.accent }} />
                  <span className="text-xs text-muted-foreground">Accent</span>
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="flex-col sm:flex-row flex-wrap justify-end gap-2 sm:space-x-0">
            <Button variant="outline" onClick={() => {
              setLocalBrandColor("bg-blue-500");
              setLocalAccentColor("bg-blue-100");
              setShowColorSuggestion(false);
            }}>Reset to Default Theme</Button>
            <Button variant="secondary" onClick={() => {
              setShowColorSuggestion(false);
            }}>Edit Colors Manually</Button>
            <Button onClick={() => {
              if (suggestedColors) {
                setLocalBrandColor(suggestedColors.primary);
                setLocalAccentColor(suggestedColors.accent);
              }
              setShowColorSuggestion(false);
              toast({ title: "Colors selected", description: "Save Changes to apply these colors to your workspace." });
            }}>Apply Suggested Colors</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit/Delete Workspace Confirmation Dialog */}
      <Dialog open={memberToDelete?.editMode} onOpenChange={(open) => !open && setMemberToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Member Details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-member-name">Full Name</Label>
              <Input id="edit-member-name" value={editMemberName} disabled={memberToDelete?.status !== "Pending"} onChange={e => setEditMemberName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-member-role">Role</Label>
              <Select value={editMemberRole} onValueChange={setEditMemberRole}>
                <SelectTrigger id="edit-member-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assignableRoles.map(role => (
                    <SelectItem key={role} value={role}>{role}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMemberToDelete(null)}>Cancel</Button>
            <Button onClick={async () => {
              if (!manageable(memberToDelete) || !assignableRoles.includes(editMemberRole) || (memberToDelete.status === "Pending" && !editMemberName.trim())) return;
              try {
                const { db: backendDb } = await import('@/lib/backend');
                const pending = memberToDelete.status === "Pending";
                const query = pending
                  ? backendDb.from("workspace_invites").update({ name: editMemberName.trim(), role: editMemberRole })
                    .eq("id", memberToDelete.inviteId || memberToDelete.id).eq("status", "Pending")
                  : backendDb.from("workspace_members").update({ role: editMemberRole }).eq("user_id", memberToDelete.id);
                const { error } = await query.eq("workspace_id", activeWorkspace.id);
                if (error) throw error;
                setTeamMembers(teamMembers.map(m => m.id === memberToDelete.id ? {
                  ...m, role: editMemberRole, name: pending ? editMemberName.trim() : m.name,
                } : m));

                setMemberToDelete(null);
                toast({ title: "Updated", description: "Member details have been updated." });
              } catch (e: any) {
                toast({ title: "Error", description: e.message, variant: "destructive" });
              }
            }}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Workspace Confirmation Dialog */}
      <Dialog open={deleteWorkspaceOpen} onOpenChange={setDeleteWorkspaceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive dark:text-red-500">
              <AlertTriangle className="w-5 h-5" />
              Delete Workspace
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-3">
            <p className="text-sm text-foreground font-medium">
              Are you sure you want to delete <span className="font-bold">{activeWorkspace.name}</span>?
            </p>
            <p className="text-sm text-muted-foreground">
              This action cannot be undone. All projects, tasks, files, channels, messages, and workspace data will be permanently deleted.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteWorkspaceOpen(false)} disabled={isDeletingWorkspace}>Cancel</Button>
            <Button
              variant="destructive"
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              disabled={isDeletingWorkspace}
              onClick={async () => {
                if (!isOwner) return;
                setIsDeletingWorkspace(true);
                try {
                  await deleteWorkspace(activeWorkspace.id);
                  setDeleteWorkspaceOpen(false);
                  toast({ title: "Workspace Deleted", description: "The workspace has been permanently deleted." });
                } catch (err: any) {
                  toast({ title: "Delete Failed", description: err.message || "Failed to delete workspace.", variant: "destructive" });
                } finally {
                  setIsDeletingWorkspace(false);
                }
              }}
            >
              {isDeletingWorkspace ? "Deleting..." : "Delete Workspace"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{activeTab === "team" ? "Team directory" : "Settings"}</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">{activeTab === "team" ? "Find teammates, review workspace access, and manage invitations." : "Manage your profile, workspace preferences, and access."}</p>
        {directoryState === "ready" && userRole !== "Client" && activeTab !== "team" && (
          <Button variant="outline" size="sm" asChild className="mt-2 min-h-10 gap-2">
            <RouterLink to="/billing">
              <CreditCard className="size-4" aria-hidden="true" />
              Plans &amp; Billing
            </RouterLink>
          </Button>
        )}
      </header>

      {directoryState === "loading" && <p role="status" className="text-sm text-muted-foreground">Checking workspace permissions…</p>}
      {directoryState === "error" && <div className="mb-4 flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-muted-foreground">Couldn’t verify this workspace’s membership.</p>
        <Button variant="outline" size="sm" onClick={() => setDirectoryAttempt(value => value + 1)}>Retry</Button>
      </div>}
      <Tabs value={activeTab} onValueChange={setActiveTab} orientation={wideNav ? "vertical" : "horizontal"}
        className="grid w-full min-w-0 gap-4 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-6">
        <TabsList aria-label="Settings sections"
          className="flex h-auto w-full flex-wrap justify-start gap-1 bg-card/70 p-1.5 xl:sticky xl:top-3 xl:flex-col xl:flex-nowrap xl:items-stretch xl:self-start">
          {SETTINGS_SECTIONS.filter(({ value }) => permittedTab(value)).map(({ value, label, icon: Icon }) => (
            <TabsTrigger key={value} value={value}
              className="min-h-10 max-w-full gap-2 whitespace-normal text-left hover:bg-muted/40 xl:justify-start">
              <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="min-w-0 [&>[role=tabpanel]]:mt-0">
        {permittedTab("general") && <TabsContent value="general" className="space-y-5">
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <Card className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Workspace Details</h2>
                <p className="text-sm text-muted-foreground">Set how teammates recognize this workspace.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="general-workspace-name">Workspace Name</Label>
                <Input id="general-workspace-name" value={localName} onChange={(e) => setLocalName(e.target.value)} />
              </div>
              <div className="space-y-1 rounded-lg bg-muted/30 p-3">
                <p className="text-sm font-medium text-foreground">Workspace web address</p>
                <p className="text-sm text-muted-foreground">Workspaces open inside FlowSync. Custom workspace addresses aren’t available.</p>
              </div>
            </Card>

            <Card className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Branding</h2>
                <p className="text-sm text-muted-foreground">Customize the workspace logo and primary color.</p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
                {activeWorkspace.logoUrl ? (
                  <img src={activeWorkspace.logoUrl} alt="Logo" className="size-16 shrink-0 rounded-xl border border-border bg-white object-cover" />
                ) : (
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-border bg-primary/10 text-lg font-semibold text-primary">
                    {activeWorkspace.name?.substring(0, 2).toUpperCase() || 'W'}
                  </div>
                )}
                <div className="min-w-0 flex-1 basis-36 space-y-2">
                  <input type="file" ref={fileInputRef} className="hidden" accept="image/jpeg, image/png, image/webp" onChange={handleLogoUpload} />
                  <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={isUploadingLogo}>
                    {isUploadingLogo ? "Uploading..." : "Upload Logo"}
                  </Button>
                  <p className="text-xs text-muted-foreground">Recommended size: 256x256px. Max 2MB.</p>
                </div>
              </div>
              <div className="space-y-2.5 border-t border-border/60 pt-4">
                <h3 className="text-sm font-semibold text-foreground">Workspace Colors</h3>
                <fieldset className="min-w-0">
                  <legend className="mb-2 text-sm text-muted-foreground">Primary Brand Color</legend>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {['bg-blue-500', 'bg-purple-500', 'bg-emerald-500', 'bg-orange-500', 'bg-rose-500', 'bg-slate-900'].map((color) => (
                      <button
                        key={color} type="button" aria-label={`Use ${color.split("-")[1]} primary color`} aria-pressed={localBrandColor === color}
                        onClick={() => setLocalBrandColor(color)}
                        className={`size-8 rounded-full border border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${color} ${localBrandColor === color ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}
                      />
                    ))}
                    <label className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 text-xs font-medium text-foreground focus-within:ring-2 focus-within:ring-ring ${localBrandColor.startsWith('#') ? 'bg-primary/10' : 'bg-background'}`}>
                      <input
                        type="color"
                        aria-label="Custom primary color" value={localBrandColor.startsWith('#') ? localBrandColor : '#3B82F6'}
                        onChange={(e) => setLocalBrandColor(e.target.value)}
                        className="size-5 shrink-0 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span className={localBrandColor.startsWith('#') ? 'font-mono uppercase' : undefined}>{localBrandColor.startsWith('#') ? localBrandColor : "Custom"}</span>
                    </label>
                  </div>
                </fieldset>
              </div>
            </Card>
          </div>

          <div className="space-y-3 border-y border-border/70 px-1 py-3">
            {saveError("general")}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Changes apply to this workspace.</p>
              <Button type="button" onClick={() => void handleSaveSettings("general")} disabled={savingSettings || !localName.trim()} className="w-full sm:ml-auto sm:w-auto">{savingSettings ? "Saving…" : "Save Changes"}</Button>
            </div>
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-4 border-border/80 p-4 sm:p-6">
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-semibold text-foreground">Danger Zone</h2>
              <p className="text-sm text-muted-foreground">Permanently delete this workspace and all its data. This action cannot be undone.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="shrink-0 border-destructive/35 text-destructive hover:border-destructive hover:bg-destructive/10 hover:text-destructive dark:text-red-300 dark:hover:text-red-200"
              disabled={!isOwner}
              onClick={() => {
                if (!isOwner) return;
                if (workspaces.length <= 1) {
                  toast({
                    title: "Cannot Delete Workspace",
                    description: "You must have at least one workspace. Create another workspace before deleting this one.",
                    variant: "destructive"
                  });
                } else {
                  setDeleteWorkspaceOpen(true);
                }
              }}
            >
              Delete Workspace
            </Button>
          </Card>
        </TabsContent>}

        {permittedTab("workspace") && <TabsContent value="workspace" className="space-y-4 sm:space-y-5">
          <header className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Workspace Customization</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">Personalize the name, logo, and colors used in this workspace.</p>
          </header>
          <Card className="min-w-0 space-y-4 p-4 sm:p-6" aria-label="Workspace identity">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">Workspace identity</h3>
                <p className="text-sm text-muted-foreground">Choose a name and logo teammates can recognize.</p>
              </div>
              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="flex min-w-0 flex-wrap items-center gap-4">
                  {activeWorkspace.logoUrl ? (
                    <img src={activeWorkspace.logoUrl} alt="Logo" className="size-16 shrink-0 rounded-xl border border-border bg-white object-cover" />
                  ) : (
                    <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-primary/30 bg-primary/10 px-2 text-center text-primary">
                      <span className="text-xs font-medium">Upload Logo</span>
                    </div>
                  )}
                  <div className="min-w-0 flex-1 basis-36 space-y-1">
                    <Label>Company Logo</Label>
                    <p className="text-xs text-muted-foreground">Recommended size: 256×256px. JPG, PNG, or WebP.</p>
                    <input type="file" ref={fileInputRef} className="hidden" accept="image/jpeg, image/png, image/webp" onChange={handleLogoUpload} />
                    <Button type="button" variant="outline" size="sm" disabled={isUploadingLogo} className="mt-2" onClick={() => fileInputRef.current?.click()}>Choose File</Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="workspace-customization-name">Workspace Name</Label>
                  <Input id="workspace-customization-name" value={localName} onChange={(e) => setLocalName(e.target.value)} />
                </div>

              </div>
          </Card>
          <Card className="min-w-0 space-y-4 p-4 sm:p-6" aria-label="Brand palette">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">Brand palette</h3>
                <p className="text-sm text-muted-foreground">Set the primary and accent colors, or enter your own.</p>
              </div>
                <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                  <fieldset className="min-w-0 rounded-lg border border-border/60 p-3">
                    <legend className="px-1 text-sm font-medium">Brand Color (Primary)</legend>
                    <div className="flex flex-wrap gap-2 items-center">
                      {['bg-blue-500', 'bg-purple-500', 'bg-emerald-500', 'bg-orange-500', 'bg-slate-900'].map((color) => (
                        <button
                          key={color} type="button" aria-label={`Use ${color.split("-")[1]} primary color`} aria-pressed={localBrandColor === color}
                          onClick={() => setLocalBrandColor(color)}
                          className={`size-8 rounded-full border border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${color} ${localBrandColor === color ? 'ring-2 ring-offset-2 ring-primary ring-offset-background' : 'cursor-pointer'}`}
                        />
                      ))}
                      <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                        <input
                          type="color"
                          aria-label="Custom primary color" value={localBrandColor.startsWith('#') ? localBrandColor : '#3B82F6'}
                          onChange={(e) => setLocalBrandColor(e.target.value)}
                          className="absolute inset-[-10px] w-12 h-12 cursor-pointer"
                        />
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setLocalBrandColor('bg-blue-500')} className="text-xs">Reset</Button>
                      {localBrandColor.startsWith('#') && (
                        <div className="ml-2 text-xs font-mono text-muted-foreground uppercase">{localBrandColor}</div>
                      )}
                    </div>
                  </fieldset>
                  <fieldset className="min-w-0 rounded-lg border border-border/60 p-3">
                    <legend className="px-1 text-sm font-medium">Accent Color</legend>
                    <div className="flex flex-wrap gap-2 items-center">
                      {['bg-indigo-500', 'bg-pink-500', 'bg-teal-500', 'bg-amber-500'].map((color) => (
                        <button
                          key={color} type="button" aria-label={`Use ${color.split("-")[1]} accent color`} aria-pressed={localAccentColor === color}
                          onClick={() => setLocalAccentColor(color)}
                          className={`size-8 rounded-full border border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${color} ${localAccentColor === color ? 'ring-2 ring-offset-2 ring-primary ring-offset-background' : 'cursor-pointer'}`}
                        />
                      ))}
                      <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                        <input
                          type="color"
                          aria-label="Custom accent color" value={localAccentColor.startsWith('#') ? localAccentColor : '#6366F1'}
                          onChange={(e) => setLocalAccentColor(e.target.value)}
                          className="absolute inset-[-10px] w-12 h-12 cursor-pointer"
                        />
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setLocalAccentColor('bg-indigo-500')} className="text-xs">Reset</Button>
                      {localAccentColor.startsWith('#') && (
                        <div className="ml-2 text-xs font-mono text-muted-foreground uppercase">{localAccentColor}</div>
                      )}
                    </div>
                  </fieldset>
                </div>
          </Card>
          <Card className="min-w-0 space-y-3 p-4 sm:p-6">
                  <h3 className="text-base font-semibold text-foreground">Login Screen Branding</h3>
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-border/60 bg-muted/20 p-3">
                    <div>
                      <p className="text-sm font-medium">Custom Login Page</p>
                      <p className="text-xs text-muted-foreground">Login branding isn’t available yet. Your logo and colors apply to this workspace.</p>
                    </div>
                    <Switch aria-label="Custom login page unavailable" disabled checked={false} />
                  </div>
          </Card>
          <div className="space-y-3 border-y border-border/70 px-1 py-3">
            {saveError("workspace")}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Changes apply to this workspace.</p>
              <Button type="button" onClick={() => void handleSaveSettings("workspace")} disabled={savingSettings || !localName.trim()} className="w-full sm:ml-auto sm:w-auto">{savingSettings ? "Saving…" : "Save Changes"}</Button>
            </div>
          </div>
        </TabsContent>}

        <TabsContent value="team" className="space-y-6">
          {directoryState === "ready" && (
          <Card className="min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-6">
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-semibold text-foreground">Members</h2>
                <p className="text-sm text-muted-foreground">Find people and manage access to this workspace.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
              {canCreateEmployee && (
                <Dialog open={employeeOpen} onOpenChange={(open) => {
                  setEmployeeOpen(open);
                  setEmployeeName("");
                  setEmployeeError("");
                }}>
                  <DialogTrigger asChild><Button type="button" variant="outline">Add employee</Button></DialogTrigger>
                  <DialogContent className="w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto sm:w-full">
                    <DialogHeader>
                      <DialogTitle>Add employee</DialogTitle>
                      <DialogDescription>
                        Add a fictional payroll-only employee to this browser’s demo. This does not give them a login or send an invitation.
                      </DialogDescription>
                    </DialogHeader>
                    <form className="space-y-4" onSubmit={event => { event.preventDefault(); handleAddEmployee(); }}>
                      <div className="space-y-2">
                        <Label htmlFor="demo-employee-name">Employee name</Label>
                        <Input id="demo-employee-name" required minLength={2} maxLength={80} value={employeeName}
                          placeholder="e.g. Alice Sample" aria-invalid={!!employeeError}
                          aria-describedby={employeeError ? "demo-employee-error" : undefined}
                          onChange={event => { setEmployeeName(event.target.value); setEmployeeError(""); }} />
                      </div>
                      {employeeError && <p id="demo-employee-error" role="alert" className="text-sm text-destructive">{employeeError}</p>}
                      <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setEmployeeOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={employeeName.trim().length < 2}>Save employee</Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              )}
              <Dialog open={isAdmin && inviteOpen} onOpenChange={(open) => {
                if (inviteCreationLock.current) return;
                setInviteOpen(open);
                setInviteError("");
                if (!open) setInviteShare(null);
              }}>
                <DialogTrigger asChild>
                  <Button disabled={!isAdmin} className="bg-primary hover:bg-primary/90 text-primary-foreground">Invite Member</Button>
                </DialogTrigger>
                <DialogContent className="w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain rounded-lg sm:w-full">
                  <DialogHeader>
                    <DialogTitle>{inviteShare ? "Invite link ready" : "Invite Team Member"}</DialogTitle>
                    <DialogDescription>
                      {isDemoInvite
                        ? "This demo sends no email. Invite links work only in the browser that created them."
                        : "Create an invitation with a link you can copy and share."}
                    </DialogDescription>
                  </DialogHeader>
                  {inviteShare ? (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="team-invite-link" className="[overflow-wrap:anywhere]">Invite link for {inviteShare.email}</Label>
                        <Input id="team-invite-link" ref={inviteShareRef} readOnly value={inviteShare.link} onFocus={event => event.currentTarget.select()} />
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <span role="status" className="mr-auto self-center text-sm text-muted-foreground">{inviteCopied ? "Copied" : ""}</span>
                        <Button type="button" variant="outline" onClick={() => { setInviteOpen(false); setInviteShare(null); }}>Done</Button>
                        <Button type="button" onClick={handleCopyInviteLink}>Copy Invite Link</Button>
                      </div>
                    </div>
                  ) : (
                    <form className="space-y-4 py-2" onSubmit={event => { event.preventDefault(); void handleInvite(); }}>
                      <div className="space-y-2">
                        <Label htmlFor="team-invite-name">Full Name</Label>
                        <Input id="team-invite-name" required value={inviteName} onChange={e => { setInviteName(e.target.value); setInviteError(""); }} placeholder="e.g. John Smith" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="team-invite-email">Email Address</Label>
                        <Input id="team-invite-email" type="email" required value={inviteEmail} onChange={e => { setInviteEmail(e.target.value); setInviteError(""); }} placeholder="john@company.com" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="team-invite-role">Role</Label>
                        <Select value={inviteRole} onValueChange={setInviteRole}>
                          <SelectTrigger id="team-invite-role"><SelectValue placeholder="Select role" /></SelectTrigger>
                          <SelectContent>
                            {assignableRoles.map(role => <SelectItem key={role} value={role}>{role}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      {inviteError && <p role="alert" className="text-sm text-destructive">{inviteError}</p>}
                      <Button className="w-full" type="submit" disabled={creatingInvite}>{creatingInvite ? "Creating…" : "Create Invite Link"}</Button>
                    </form>
                  )}
                </DialogContent>
              </Dialog>
              </div>
            </div>

            {addedEmployee && <div className="flex flex-wrap items-center gap-2 px-4 pb-4 sm:px-6">
              <p role="status" className="text-sm text-muted-foreground">{addedEmployee} was added without a login.</p>
              <Button asChild variant="ghost" size="sm"><RouterLink to="/payroll">Set up pay in Payroll</RouterLink></Button>
            </div>}
            <div className="grid min-w-0 gap-3 border-y border-border bg-muted/20 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,10rem)] sm:px-6">
              <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" /><Input ref={memberSearchRef} aria-label="Find a team member" placeholder="Search name, email or department" value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} className="w-full pl-9" /></div>
              <select aria-label="Filter team by role" value={memberRole} onChange={(event) => setMemberRole(event.target.value)} className="h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-sm">
                <option value="">All roles</option>
                {availableMemberRoles.map((role) => <option key={role}>{role}</option>)}
              </select>
            </div>
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-1 px-4 py-2 sm:px-6">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {filteredDirectory.length
                  ? `Showing ${Math.min(memberLimit, filteredDirectory.length)} of ${filteredDirectory.length} members`
                  : memberQuery || memberRole ? "No members match this search." : "No members to display."}
              </p>
              {(memberQuery || memberRole) && <Button type="button" variant="ghost" size="sm" onClick={() => {
                setMemberSearch("");
                setMemberRole("");
                memberSearchRef.current?.focus();
              }}>Clear team filters</Button>}
            </div>
            <div className="divide-y divide-border/60 border-t border-border/60">
              {filteredDirectory.slice(0, memberLimit).map((member) => (
                <div key={member.id} className="grid min-w-0 items-center gap-2 px-4 py-3 transition-colors hover:bg-muted/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3 sm:px-6">
                  <div className="flex min-w-0 max-w-full items-start gap-3">
                    <div className="w-10 h-10 shrink-0 rounded-full bg-primary/20 flex items-center justify-center text-primary font-medium overflow-hidden relative">
                      {member.avatarUrl ? (
                        <img src={member.avatarUrl} alt={member.name} className="w-full h-full object-cover" />
                      ) : (
                        (member.name || 'U').split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()
                      )}
                      {member.status === 'Active' && (
                         <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-background rounded-full"></div>
                      )}
                      {member.status === 'Suspended' && (
                         <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-red-500 border-2 border-background rounded-full"></div>
                      )}
                    </div>
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-sm font-medium text-foreground">{member.name}</p>
                      {member.email && <p className="text-xs text-muted-foreground">{member.email}</p>}
                      {member.department && <p className="text-xs text-muted-foreground">{member.department}</p>}
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2 pl-[3.25rem] sm:justify-end sm:pl-0">
                    {member.status === 'Pending' && (
                      <InviteStatusChip status="Pending" />
                    )}
                    {member.status === 'Suspended' && (
                      <span className="text-xs px-2 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-destructive dark:text-red-500">
                        Suspended
                      </span>
                    )}
                    <span className="text-xs px-2 py-1 rounded-full bg-background border border-border/50 text-muted-foreground">
                      {member.role}
                    </span>
                    {member.role === demoEmployeeRole && <span className="text-xs text-muted-foreground">No login</span>}
                    {manageable(member) && (
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" aria-label={`Manage ${member.name}`}>
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => {
                            setEditMemberName(member.name);
                            setEditMemberRole(member.role);
                            setMemberToDelete({ ...member, editMode: true });
                          }}>Edit Details</DropdownMenuItem>
                          
                          {member.status === 'Pending' && (
                            <>
                              <DropdownMenuItem onSelect={() => showInviteLink(member.token, member.email)}>Open Invite Link</DropdownMenuItem>
                              <DropdownMenuItem disabled={isDemoInvite} onClick={() => handleResendInvite(member)}>{isDemoInvite ? "Email unavailable in demo" : "Retry invitation email"}</DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive focus:text-destructive dark:text-red-500 dark:focus:text-red-500" onClick={() => setMemberToDelete(member)}>Revoke Invitation</DropdownMenuItem>
                            </>
                          )}
                          
                          {member.status === 'Active' && (
                            <DropdownMenuItem onClick={async () => {
                              try {
                                const { db: backendDb } = await import('@/lib/backend');
                                if (!manageable(member)) return;
                                const { error } = await backendDb.from('workspace_members').update({ status: 'Suspended' }).eq('user_id', member.id).eq('workspace_id', activeWorkspace.id);
                                if (error) throw error;
                                setTeamMembers(teamMembers.map(m => m.id === member.id ? { ...m, status: 'Suspended' } : m));
                                toast({ title: "Member Suspended", description: "User access has been suspended." });
                              } catch (e: any) {
                                toast({ title: "Error", description: e.message, variant: "destructive" });
                              }
                            }}>Suspend Access</DropdownMenuItem>
                          )}
                          
                          {member.status === 'Suspended' && (
                            <DropdownMenuItem onClick={async () => {
                              try {
                                const { db: backendDb } = await import('@/lib/backend');
                                if (!manageable(member)) return;
                                const { error } = await backendDb.from('workspace_members').update({ status: 'Active' }).eq('user_id', member.id).eq('workspace_id', activeWorkspace.id);
                                if (error) throw error;
                                setTeamMembers(teamMembers.map(m => m.id === member.id ? { ...m, status: 'Active' } : m));
                                toast({ title: "Member Reactivated", description: "User access has been restored." });
                              } catch (e: any) {
                                toast({ title: "Error", description: e.message, variant: "destructive" });
                              }
                            }}>Reactivate Access</DropdownMenuItem>
                          )}
                          
                          {verifiedRole === "Owner" && member.status === "Active" && (
                            <DropdownMenuItem disabled={backendMode !== "local"} title={backendMode !== "local" ? "Requires verified server-side ownership transfer" : undefined}
                              onSelect={() => setTransferTarget(member)}>Transfer Ownership{backendMode !== "local" ? " (unavailable)" : ""}</DropdownMenuItem>
                          )}

                          {member.status !== 'Pending' && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive dark:text-red-500 dark:focus:text-red-500" onClick={() => setMemberToDelete(member)}>Remove from Workspace</DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {filteredDirectory.length > memberLimit && <div className="border-t border-border/60 p-4 sm:px-6"><Button variant="outline" onClick={() => setMemberLimit((limit) => limit + 30)}>Show more members</Button></div>}
          </Card>)}
        </TabsContent>

        {permittedTab("permissions") && <TabsContent value="permissions" className="space-y-6">
          <Card className="min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Role Permissions</h2>
                <p className="text-sm text-muted-foreground">Edit the demo permission matrix. These preferences do not enforce server access.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => {
                  const roleName = prompt("Enter new role name:");
                  if (roleName && !rolePermissions[roleName]) {
                    setRolePermissions({...rolePermissions, [roleName]: {}});
                    toast({ title: "Role Created", description: `${roleName} role has been created.` });
                  }
                }}>Add Custom Role</Button>

              </div>
            </div>
            
            <div className="flex flex-wrap justify-between gap-2 border-y border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground sm:px-6">
              <p>Demo preferences save as you edit.</p>
              <p>Scroll the matrix to see more roles.</p>
            </div>
            <div role="region" aria-label="Role permissions matrix" tabIndex={0}
              className="max-w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <table className="w-full border-separate border-spacing-0 text-left text-sm">
                <thead className="text-[11px] text-muted-foreground uppercase tracking-[0.08em] bg-background border-b border-border/50">
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 w-28 min-w-28 border-b border-r border-border bg-card px-3 py-3 font-semibold sm:w-44 sm:min-w-44">Module / Feature</th>
                    <th scope="col" className="min-w-24 border-b border-border px-3 py-3 text-center font-semibold">Super Admin</th>
                    {Object.keys(rolePermissions).map(role => (
                      <th key={role} scope="col" className="min-w-24 border-b border-border px-3 py-3 text-center font-semibold">{role}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {[
                    "Manage Workspace",
                    "Manage Branding",
                    "Manage Members",
                    "Invite Users",
                    "Remove Members",
                    "Create Projects",
                    "Edit Projects",
                    "Delete Projects",
                    "Create Tasks",
                    "Edit Tasks",
                    "Delete Tasks",
                    "View Reports",
                    "Manage Files",
                    "Manage Meetings",
                    "Manage Integrations",
                    "Manage Billing",
                    "Manage Roles",
                    "Access AI Assistant",
                    "View Analytics"
                  ].map((feature, i) => (
                    <tr key={i} className="group/permission transition-colors hover:bg-muted/30">
                      <th scope="row" className="sticky left-0 z-10 border-b border-r border-border/60 bg-card px-3 py-3 text-xs font-medium text-foreground sm:text-sm">{feature}</th>
                      <td className="border-b border-border/60 px-3 py-3 text-center"><Switch aria-label={`Super Admin: ${feature}`} checked disabled /></td>
                      {Object.keys(rolePermissions).map(role => (
                        <td key={role} className="border-b border-border/60 px-3 py-3 text-center">
                          <Switch
                            aria-label={`${role}: ${feature}`}
                            checked={rolePermissions[role]?.[feature] ?? false} 
                            onCheckedChange={(c) => setRolePermissions({...rolePermissions, [role]: {...rolePermissions[role], [feature]: c}})} 
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>}

        <TabsContent value="profile" className="space-y-5">
          <Card className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Profile Information</h2>
                <p className="text-sm text-muted-foreground">Update the name, photo, and details your teammates can see.</p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 sm:gap-4 sm:p-4">
                {localProfile.avatarUrl ? (
                  <img src={localProfile.avatarUrl} alt="Profile" className="size-16 shrink-0 rounded-full object-cover shadow-sm border border-border/50 bg-white" />
                ) : (
                  <div className="size-16 shrink-0 rounded-full bg-primary/10 border-2 border-dashed border-primary/30 flex items-center justify-center text-primary font-bold text-xl">
                    {localProfile.name.substring(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 basis-36 space-y-1">
                  <p className="text-sm font-medium text-foreground">Profile Photo</p>
                  <p className="text-xs text-muted-foreground">Recommended size: 256x256px. PNG or JPG.</p>
                  <input type="file" ref={profileFileRef} className="hidden" accept="image/jpeg, image/png, image/webp" onChange={handleProfileUpload} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" disabled={isUploadingProfile} className="border-border/50 bg-background/50 hover:bg-accent" onClick={() => profileFileRef.current?.click()}>
                      {isUploadingProfile ? "Uploading..." : "Upload Photo"}
                    </Button>
                    {localProfile.avatarUrl && (
                      <Button variant="outline" size="sm" className="border-border/50 bg-background/50 hover:bg-red-500/10 text-destructive dark:text-red-500" onClick={async () => {
                        setLocalProfile({...localProfile, avatarUrl: undefined});
                        await updateUserProfile({ avatarUrl: undefined });
                        toast({ title: "Photo Removed", description: "Profile photo has been removed." });
                      }}>Remove Photo</Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-name">Full Name</Label>
                  <Input id="profile-name" value={localProfile.name} onChange={(e) => setLocalProfile({...localProfile, name: e.target.value})} className="bg-background/50 border-border/50 text-foreground" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-email">Email</Label>
                  <Input id="profile-email" value={localProfile.email} onChange={(e) => setLocalProfile({...localProfile, email: e.target.value})} className="bg-background/50 border-border/50 text-foreground" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-phone">Phone Number</Label>
                  <Input id="profile-phone" value={localProfile.phone || ''} onChange={(e) => setLocalProfile({...localProfile, phone: e.target.value})} className="bg-background/50 border-border/50 text-foreground" placeholder="+1 (555) 000-0000" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-job-title">Job Title</Label>
                  <Input id="profile-job-title" value={localProfile.jobTitle || ''} onChange={(e) => setLocalProfile({...localProfile, jobTitle: e.target.value})} className="bg-background/50 border-border/50 text-foreground" placeholder="e.g. Product Designer" />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="profile-bio">Bio</Label>
                  <textarea id="profile-bio"
                    value={localProfile.bio || ''} 
                    onChange={(e) => setLocalProfile({...localProfile, bio: e.target.value})} 
                    className="flex min-h-[80px] w-full rounded-md border border-input dark:border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    placeholder="A brief description about yourself"
                  />
                </div>
              </div>
          </Card>

          <Card className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Notification Center</h2>
                <p className="text-sm text-muted-foreground">Choose how you’re notified and which updates matter to you.</p>
              </div>
              <div className="grid min-w-0 items-start gap-4 md:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-border/70 px-3 sm:px-4">
                  <h3 className="py-3 text-sm font-semibold text-foreground">Delivery Methods</h3>
                  
                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Email Notifications</p>
                      <p className="text-xs text-muted-foreground">Receive notifications via email.</p>
                    </div>
                    <Switch aria-label="Email Notifications" className="shrink-0" checked={localProfile.notifications?.email ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), email: c} as any})} />
                  </div>
                  
                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Push Notifications</p>
                      <p className="text-xs text-muted-foreground">Receive push notifications on your devices.</p>
                    </div>
                    <Switch aria-label="Push Notifications" className="shrink-0" checked={localProfile.notifications?.push ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), push: c} as any})} />
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">In-App Notifications</p>
                      <p className="text-xs text-muted-foreground">Show notifications inside the app.</p>
                    </div>
                    <Switch aria-label="In-App Notifications" className="shrink-0" checked={localProfile.notifications?.inApp ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), inApp: c} as any})} />
                  </div>
                </div>

                <div className="min-w-0 rounded-xl border border-border/70 px-3 sm:px-4">
                  <h3 className="py-3 text-sm font-semibold text-foreground">Events</h3>
                  
                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Tasks</p>
                      <p className="text-xs text-muted-foreground">When tasks are assigned or updated.</p>
                    </div>
                    <Switch aria-label="Tasks" className="shrink-0" checked={localProfile.notifications?.tasks ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), tasks: c} as any})} />
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Projects</p>
                      <p className="text-xs text-muted-foreground">When projects are created or updated.</p>
                    </div>
                    <Switch aria-label="Projects" className="shrink-0" checked={localProfile.notifications?.projects ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), projects: c} as any})} />
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Meetings</p>
                      <p className="text-xs text-muted-foreground">Meeting invites and reminders.</p>
                    </div>
                    <Switch aria-label="Meetings" className="shrink-0" checked={localProfile.notifications?.meetings ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), meetings: c} as any})} />
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Messages</p>
                      <p className="text-xs text-muted-foreground">New messages in your channels.</p>
                    </div>
                    <Switch aria-label="Messages" className="shrink-0" checked={localProfile.notifications?.messages ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), messages: c} as any})} />
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Mentions</p>
                      <p className="text-xs text-muted-foreground">When you are @mentioned.</p>
                    </div>
                    <Switch aria-label="Mentions" className="shrink-0" checked={localProfile.notifications?.mentions ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), mentions: c} as any})} />
                  </div>
                  
                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">File Activity</p>
                      <p className="text-xs text-muted-foreground">When files are uploaded or shared.</p>
                    </div>
                    <Switch aria-label="File Activity" className="shrink-0" checked={localProfile.notifications?.fileActivity ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), fileActivity: c} as any})} />
                  </div>
                  
                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-border/60 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Workspace Updates</p>
                      <p className="text-xs text-muted-foreground">Important workspace announcements.</p>
                    </div>
                    <Switch aria-label="Workspace Updates" className="shrink-0" checked={localProfile.notifications?.workspaceUpdates ?? true} onCheckedChange={(c) => setLocalProfile({...localProfile, notifications: {...(localProfile.notifications || {}), workspaceUpdates: c} as any})} />
                  </div>
                </div>
              </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border/70 px-1 py-3">
            <p className="text-sm text-muted-foreground">Changes apply to your profile and notification preferences.</p>
            <Button type="button" onClick={handleSaveProfile} className="w-full sm:ml-auto sm:w-auto">Save Profile</Button>
          </div>
        </TabsContent>

        <TabsContent value="integrations" className="space-y-5">
          <Card className="min-w-0 space-y-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Zap className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-base font-semibold text-foreground">Integrations Hub</h2>
                <p className="text-sm text-muted-foreground">Find FlowSync tools and available providers in one place.</p>
              </div>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-muted/30 p-3">
                <dt className="text-sm font-semibold text-foreground">Built-in tools</dt>
                <dd className="mt-1 text-sm text-muted-foreground">Open tools that already work inside your workspace.</dd>
              </div>
              <div className="rounded-lg bg-muted/30 p-3">
                <dt className="text-sm font-semibold text-foreground">External providers</dt>
                <dd className="mt-1 text-sm text-muted-foreground">Browse the catalogue. External provider setup isn’t available here.</dd>
              </div>
            </dl>
            <div className="flex justify-end border-t border-border/60 pt-4">
              <Button type="button" className="w-full sm:w-auto" onClick={() => navigate('/integrations')}>
                Open Integrations Hub
              </Button>
            </div>
          </Card>
        </TabsContent>
        {permittedTab("appearance") && <TabsContent value="appearance" className="space-y-4 sm:space-y-5">
          <header className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Appearance</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">Customize the look and feel of your workspace. Select Save Appearance to apply your changes.</p>
          </header>
          <Card className="min-w-0 space-y-4 p-4 sm:p-6" aria-label="Interface">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">Interface</h3>
                <p className="text-sm text-muted-foreground">Choose the default theme, typeface, spacing, and sidebar width.</p>
              </div>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Default workspace theme</Label>
                  <Select value={appearance.themeMode || 'light'} onValueChange={(val) => setAppearance({ themeMode: val as "light" | "dark" | "system" })}>
                    <SelectTrigger aria-label="Default workspace theme">
                      <SelectValue placeholder="Select theme" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="light">Light Mode</SelectItem>
                      <SelectItem value="dark">Dark Mode</SelectItem>
                      <SelectItem value="system">System Mode</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Applies to people who choose Use workspace theme from the account menu.</p>
                </div>
                <div className="space-y-2">
                  <Label>Font Selection</Label>
                  <Select value={appearance.font || 'Inter'} onValueChange={(val) => setAppearance({ font: val })}>
                    <SelectTrigger aria-label="Font Selection">
                      <SelectValue placeholder="Select font" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Inter">Inter</SelectItem>
                      <SelectItem value="Geist">Geist</SelectItem>
                      <SelectItem value="Lato">Lato</SelectItem>
                      <SelectItem value="Roboto">Roboto</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Density Options</Label>
                  <Select value={appearance.density || 'Comfortable'} onValueChange={(val) => setAppearance({ density: val })}>
                    <SelectTrigger aria-label="Density Options">
                      <SelectValue placeholder="Select density" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Compact">Compact</SelectItem>
                      <SelectItem value="Comfortable">Comfortable</SelectItem>
                      <SelectItem value="Spacious">Spacious</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Sidebar Layout</Label>
                  <Select value={appearance.sidebarLayout || 'Standard'} onValueChange={(val) => setAppearance({ sidebarLayout: val })}>
                    <SelectTrigger aria-label="Sidebar Layout">
                      <SelectValue placeholder="Select layout" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Compact">Compact</SelectItem>
                      <SelectItem value="Standard">Standard</SelectItem>
                      <SelectItem value="Expanded">Expanded</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
          </Card>
          <Card className="min-w-0 space-y-4 p-4 sm:p-6" aria-label="Theme Colors & Gradients">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-foreground">Theme Colors &amp; Gradients</h3>
                  <p className="text-sm text-muted-foreground">Fine-tune brand and surface colors, or choose a preset below.</p>
                </div>
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Primary Color</Label>
                      <div className="flex flex-wrap gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input
                            type="color"
                            aria-label="Custom primary color" value={localBrandColor.startsWith('#') ? localBrandColor : '#3B82F6'}
                            onChange={(e) => {
                              setLocalBrandColor(e.target.value);
                            }}
                            className="absolute inset-[-10px] w-12 h-12 cursor-pointer"
                          />
                        </div>
                        <span className="text-xs font-mono text-muted-foreground uppercase">{localBrandColor.startsWith('#') ? localBrandColor : '#3B82F6'}</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Accent Color</Label>
                      <div className="flex flex-wrap gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input
                            type="color"
                            aria-label="Custom accent color" value={localAccentColor.startsWith('#') ? localAccentColor : '#6366F1'}
                            onChange={(e) => {
                              setLocalAccentColor(e.target.value);
                            }}
                            className="absolute inset-[-10px] w-12 h-12 cursor-pointer"
                          />
                        </div>
                        <span className="text-xs font-mono text-muted-foreground uppercase">{localAccentColor.startsWith('#') ? localAccentColor : '#6366F1'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid min-w-0 grid-cols-2 gap-3 rounded-lg border border-border/60 bg-muted/20 p-3 sm:grid-cols-3 xl:grid-cols-5">
                    <div className="space-y-2">
                      <Label>Secondary</Label>
                      <div className="flex gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Secondary" value={appearance.secondaryColor || '#64748B'} onChange={(e) => setAppearance({ secondaryColor: e.target.value })} className="absolute inset-[-10px] w-12 h-12 cursor-pointer" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Text Color</Label>
                      <div className="flex gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Text Color" value={appearance.textColor || '#0F172A'} onChange={(e) => setAppearance({ textColor: e.target.value })} className="absolute inset-[-10px] w-12 h-12 cursor-pointer" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Background</Label>
                      <div className="flex gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Background" value={appearance.backgroundColor || '#0B1020'} onChange={(e) => setAppearance({ backgroundColor: e.target.value })} className="absolute inset-[-10px] w-12 h-12 cursor-pointer" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Sidebar</Label>
                      <div className="flex gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Sidebar" value={appearance.sidebarColor || '#131B2E'} onChange={(e) => setAppearance({ sidebarColor: e.target.value })} className="absolute inset-[-10px] w-12 h-12 cursor-pointer" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Card Color</Label>
                      <div className="flex gap-2 items-center">
                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Card Color" value={appearance.cardColor || '#1A2438'} onChange={(e) => setAppearance({ cardColor: e.target.value })} className="absolute inset-[-10px] w-12 h-12 cursor-pointer" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-4">
                    <h4 className="text-sm font-semibold">Theme Presets</h4>
                    <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-2">
                      {[
                        { name: 'OneHive Default', p: '#3B82F6', a: '#6366F1' },
                        { name: 'Ocean Blue', p: '#0EA5E9', a: '#38BDF8' },
                        { name: 'Midnight Purple', p: '#9333EA', a: '#C084FC' },
                        { name: 'Emerald Green', p: '#10B981', a: '#34D399' },
                        { name: 'Sunset Orange', p: '#F97316', a: '#FB923C' },
                        { name: 'Carbon Black', p: '#52525B', a: '#A1A1AA' },
                        { name: 'Modern Gray', p: '#6B7280', a: '#9CA3AF' }
                      ].map((preset, i) => (
                        <Button
                          key={i}
                          variant="outline"
                          className="h-auto min-h-10 min-w-0 justify-start gap-2 whitespace-normal py-2 text-left"
                          onClick={() => {
                            setLocalBrandColor(preset.p);
                            setLocalAccentColor(preset.a);

                            setAppearance({
                              backgroundColor: undefined,
                              cardColor: undefined,
                              sidebarColor: undefined,
                              textColor: undefined,
                              secondaryColor: undefined,
                              gradientStart: undefined,
                              gradientEnd: undefined,
                            });
                          }}
                        >
                          <div className="size-4 shrink-0 rounded-full" style={{ backgroundColor: preset.p }} />
                          <span className="text-xs">{preset.name}</span>
                        </Button>
                      ))}
                    </div>
                  </div>

          </Card>
          <Card className="min-w-0 space-y-4 p-4 sm:p-6" aria-label="Gradient Themes">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-foreground">Gradient Themes</h3>
                      <p className="text-sm text-muted-foreground">Pick two colors and a direction, or apply a ready-made gradient.</p>
                    </div>
                    <div className="grid min-w-0 gap-4 sm:grid-cols-3">
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Start Color</Label>
                        <div className="relative w-full h-8 rounded-md overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="Start Color" value={appearance.gradientStart || '#4F8CFF'} onChange={(e) => setAppearance({ gradientStart: e.target.value })} className="absolute inset-[-10px] w-full h-12 cursor-pointer" />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">End Color</Label>
                        <div className="relative w-full h-8 rounded-md overflow-hidden border border-border/50 cursor-pointer">
                          <input type="color" aria-label="End Color" value={appearance.gradientEnd || '#6C5CE7'} onChange={(e) => setAppearance({ gradientEnd: e.target.value })} className="absolute inset-[-10px] w-full h-12 cursor-pointer" />
                        </div>
                    </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Direction</Label>
                        <Select value={appearance.gradientDirection || 'to right'} onValueChange={(val) => setAppearance({ gradientDirection: val })}>
                          <SelectTrigger aria-label="Direction">
                            <SelectValue placeholder="Direction" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="to right">Left to Right</SelectItem>
                            <SelectItem value="to bottom">Top to Bottom</SelectItem>
                            <SelectItem value="to bottom right">Diagonal</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { name: 'Cosmic', start: '#8B5CF6', end: '#3B82F6' },
                        { name: 'Sunset', start: '#F97316', end: '#EAB308' },
                        { name: 'Aurora', start: '#10B981', end: '#3B82F6' },
                        { name: 'Cherry', start: '#F43F5E', end: '#D946EF' }
                      ].map((preset, i) => (
                        <Button
                          key={i}
                          variant="outline"
                          className="h-auto min-h-10 min-w-0 justify-start gap-2 whitespace-normal py-2 text-left"
                          onClick={() => setAppearance({ gradientStart: preset.start, gradientEnd: preset.end })}
                        >
                          <div className="size-4 shrink-0 rounded-full" style={{ background: `linear-gradient(to right, ${preset.start}, ${preset.end})` }} />
                          <span className="text-xs">{preset.name}</span>
                        </Button>
                      ))}
                    </div>
          </Card>
          <div className="flex flex-wrap items-center justify-end gap-3 border-y border-border/70 px-1 py-3">
              {settingsSaveError?.section === "appearance" && <div className="w-full">{saveError("appearance")}</div>}
              <Button type="button" onClick={() => void handleSaveSettings("appearance")} disabled={savingSettings} className="w-full sm:w-auto">{savingSettings ? "Saving…" : "Save Appearance"}</Button>

              <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="w-full sm:w-auto">
                    Reset to Default
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Reset appearance settings to default?</DialogTitle>
                  </DialogHeader>
                  <div className="py-2">
                    <p className="text-sm text-muted-foreground">
                      This selects the default colors and gradients. Save Appearance to apply them. Your theme mode, font, density, and layout stay the same.
                    </p>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setResetDialogOpen(false)}>Cancel</Button>
                    <Button
                      variant="destructive"
                      onClick={() => {
                        setLocalBrandColor('bg-blue-500');
                        setLocalAccentColor('bg-indigo-500');

                        setAppearance({
                          backgroundColor: undefined,
                          cardColor: undefined,
                          sidebarColor: undefined,
                          textColor: undefined,
                          secondaryColor: undefined,
                          gradientStart: undefined,
                          gradientEnd: undefined,
                          gradientTheme: undefined,
                          gradientDirection: undefined,
                        });
                        setResetDialogOpen(false);
                        toast({ title: "Defaults selected", description: "Save Appearance to apply the default colors." });
                      }}
                    >
                      Reset
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
          </div>
        </TabsContent>}
        
        <TabsContent value="region" className="space-y-5">
          <Card className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Language & Region</h2>
                <p className="text-sm text-muted-foreground">Set your language, timezone, and formatting preferences.</p>
              </div>
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <fieldset className="min-w-0 space-y-4 rounded-xl border border-border/70 p-3 sm:p-4">
                  <legend className="px-1 text-sm font-semibold text-foreground">Regional preferences</legend>
                <div className="space-y-2">
                  <Label htmlFor="region-language">Language</Label>
                  <Select value={regionSettings.language} onValueChange={(val) => setRegionSettings({...regionSettings, language: val})}>
                    <SelectTrigger id="region-language">
                      <SelectValue placeholder="Select language" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="English US">English US</SelectItem>
                      <SelectItem value="English UK">English UK</SelectItem>
                      <SelectItem value="Urdu">Urdu</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="region-timezone">Timezone</Label>
                  <Select value={regionSettings.timezone} onValueChange={(val) => setRegionSettings({...regionSettings, timezone: val})}>
                    <SelectTrigger id="region-timezone">
                      <SelectValue placeholder="Select timezone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Auto Detect">Auto Detect</SelectItem>
                      <SelectItem value="Manual Selection">Manual Selection</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                </fieldset>
                <fieldset className="min-w-0 space-y-4 rounded-xl border border-border/70 p-3 sm:p-4">
                  <legend className="px-1 text-sm font-semibold text-foreground">Display formats</legend>
                <div className="space-y-2">
                  <Label htmlFor="region-date-format">Date Format</Label>
                  <Select value={regionSettings.dateFormat} onValueChange={(val) => setRegionSettings({...regionSettings, dateFormat: val})}>
                    <SelectTrigger id="region-date-format">
                      <SelectValue placeholder="Select date format" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                      <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="region-time-format">Time Format</Label>
                  <Select value={regionSettings.timeFormat} onValueChange={(val) => setRegionSettings({...regionSettings, timeFormat: val})}>
                    <SelectTrigger id="region-time-format">
                      <SelectValue placeholder="Select time format" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="12 Hour">12 Hour</SelectItem>
                      <SelectItem value="24 Hour">24 Hour</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                </fieldset>
              </div>
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border/70 px-1 py-3">
            <p className="text-sm text-muted-foreground">Save your choices before leaving this section.</p>
            <Button type="button" onClick={handleSaveRegion} className="w-full sm:ml-auto sm:w-auto">Save Preferences</Button>
          </div>
        </TabsContent>
        
        <TabsContent value="security" className="space-y-5">
          <Card className="min-w-0 space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Change Password</h2>
                <p className="text-sm text-muted-foreground">Password management isn’t available in this demo. The demo account has no password to change.</p>
              </div>
              <span className="rounded-md border border-border bg-muted/30 px-2 py-1 text-xs font-medium text-muted-foreground">Unavailable in demo</span>
            </div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="security-current-password">Current Password</Label>
                <Input id="security-current-password" type="password" placeholder="••••••••" disabled />
              </div>
              <div className="space-y-2">
                <Label htmlFor="security-new-password">New Password</Label>
                <Input id="security-new-password" type="password" placeholder="••••••••" disabled />
              </div>
            </div>
            <Button type="button" variant="outline" disabled>Update Password</Button>
          </Card>
          <div className="grid min-w-0 items-start gap-4 md:grid-cols-2">
            <Card className="min-w-0 space-y-4 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Two-Factor Authentication (2FA)</h2>
                <p className="text-sm text-muted-foreground">Account verification isn’t available in this demo. Don’t enter a real password or verification code.</p>
              </div>
              <Button type="button" variant="outline" disabled>Set up 2FA</Button>
            </Card>
            <Card className="min-w-0 space-y-4 p-4 sm:p-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">Active Sessions</h2>
                <p className="text-sm text-muted-foreground">This demo has no authenticated device sessions to manage. Leaving does not erase the sample changes stored in this browser.</p>
              </div>
              <Button type="button" variant="outline" onClick={() => navigate("/")}>Leave demo</Button>
            </Card>
          </div>
        </TabsContent>
        </div>
      </Tabs>
      
      <AlertDialog open={!!transferTarget} onOpenChange={open => { if (!open && !transferring) setTransferTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Transfer demo ownership?</AlertDialogTitle>
            <AlertDialogDescription>{transferTarget?.name} will become the owner and you will become an admin in this browser’s demo workspace.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={transferring}>Cancel</AlertDialogCancel>
            <Button disabled={transferring} onClick={handleTransfer}>Transfer ownership</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!memberToDelete && !memberToDelete.editMode} onOpenChange={(open) => !open && setMemberToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>{memberToDelete?.status === "Pending" ? "Revoke Invitation" : "Remove Team Member"}</AlertDialogTitle>
            <AlertDialogDescription>
              {memberToDelete?.status === "Pending"
                ? `The invite link for ${memberToDelete.name || memberToDelete.email} will stop working.`
                : `Remove ${memberToDelete?.name || memberToDelete?.email} from the workspace? This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteMember} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">{memberToDelete?.status === "Pending" ? "Revoke Invitation" : "Remove"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
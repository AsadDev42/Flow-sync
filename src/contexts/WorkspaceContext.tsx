import { appUrl, currentAppPath, isPagesDemo } from "@/lib/appRouting";
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { backendMode, db, saveWorkspaceGeneral } from '@/lib/backend';
import { db as repoDb } from '@/lib/db';
import { DEFAULT_USER_PROFILE, DEFAULT_WORKSPACE, DEFAULT_TEAM_MEMBERS } from '@/lib/backend/localData';
import { readLocalWorkspaceSettings } from "@/lib/backend/local";
import { canSaveWorkspaceGeneral, type WorkspaceGeneralValues } from "@/lib/backend/workspaceGeneral";


import { mayLoadPendingInvites, scopedWorkspaceRole, verifyWorkspaceRole, workspaceMembershipStatus, workspaceRoles, type WorkspaceRole } from "@/lib/backend/workspaceMembership";

export type UserRole = WorkspaceRole;
const canPreviewDemoRoles = isPagesDemo && backendMode === 'local';
const previewKey = (workspaceId: string) => `flowsync.demo.role.${workspaceId}`;

function readDemoRole(workspaceId: string): UserRole | null {
  if (!canPreviewDemoRoles) return null;
  try {
    const value = sessionStorage.getItem(previewKey(workspaceId));
    return workspaceRoles.find((role) => role === value) ?? null;
  } catch {
    return null;
  }
}

export interface Workspace {
  id: string;
  name: string;
  initials: string;
  color: string;
  brandColor?: string;
  accentColor?: string;
  logoUrl?: string;
  customLogin?: boolean;
  appearance?: {
    themeMode?: 'light' | 'dark' | 'system';
    font?: string;
    density?: string;
    sidebarLayout?: string;
    secondaryColor?: string;
    backgroundColor?: string;
    sidebarColor?: string;
    cardColor?: string;
    textColor?: string;
    gradientTheme?: string;
    gradientStart?: string;
    gradientEnd?: string;
    gradientDirection?: string;
  };
}

interface UserProfile {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  jobTitle?: string;
  bio?: string;
  avatarUrl?: string;
  password?: string;
  notifications?: {
    email: boolean;
    push: boolean;
    inApp: boolean;
    tasks: boolean;
    projects: boolean;
    meetings: boolean;
    messages: boolean;
    mentions: boolean;
    fileActivity: boolean;
    workspaceUpdates: boolean;
  };
  region?: {
    language: string;
    timezone: string;
    dateFormat: string;
    timeFormat: string;
  };
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  department?: string;
  role: string;
  avatarUrl?: string;
  /** Membership status (workspace_members.status): 'Active' | 'Suspended' | 'Pending'.
   *  This is NOT presence — Settings uses it for the member lifecycle. */
  status?: string;
  /** Real presence, from the profile's `status` field (profiles.status) — the
   *  field the Layout shift-status control writes via profiles.updateStatus
   *  ('Working' | 'Away' | 'In Meeting' | 'Offline' | 'Online' | …).
   *  Undefined when the profile carries no status; consumers must treat that
   *  as unknown, never as online. */
  presence?: string;
  /** Set only for pending invites: the invite row id and its join token. */
  inviteId?: string;
  token?: string;
}

export interface RolePermissions {
  [role: string]: {
    [feature: string]: boolean;
  };
}

export interface Integration {
  id: string;
  name: string;
  desc: string;
  icon: string;
  connected: boolean;
  category?: string;
  featured?: boolean;
  custom?: boolean;
}

interface WorkspaceContextType {
  userRole: UserRole;
  setUserRole: (role: UserRole) => void;
  isPreviewingRole: boolean;
  clearRolePreview: () => void;
  userProfile: UserProfile;
  setUserProfile: (profile: UserProfile) => void;
  updateUserProfile: (profile: Partial<UserProfile>) => Promise<void>;
  workspaces: Workspace[];
  isLoadingWorkspaces: boolean;
  activeWorkspace: Workspace | null;
  selectedProjectId: string | null;
  setSelectedProjectId: (id: string | null) => void;
  setActiveWorkspace: (workspace: Workspace) => void;
  addWorkspace: (workspace: { name: string }) => Promise<void>;
  updateWorkspace: (id: string, data: Partial<Workspace>) => void;
  saveGeneralSettings: (id: string, values: WorkspaceGeneralValues) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
  teamMembers: TeamMember[];
  setTeamMembers: (members: TeamMember[]) => void;
  refreshWorkspaces: () => Promise<void>;
  refreshTeamMembers: () => Promise<void>;
  rolePermissions: RolePermissions;
  setRolePermissions: (permissions: RolePermissions) => void;
  integrations: Integration[];
  setIntegrations: (integrations: Integration[]) => void;
}

export const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

const defaultRolePermissions: RolePermissions = {
  'Owner': { 'Manage Workspace': true, 'Manage Branding': true, 'Manage Members': true, 'Invite Users': true, 'Remove Members': true, 'Create Projects': true, 'Edit Projects': true, 'Delete Projects': true, 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': true, 'View Reports': true, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': true, 'Manage Billing': true, 'Manage Roles': true, 'Access AI Assistant': true, 'View Analytics': true },
  'Admin': { 'Manage Workspace': false, 'Manage Branding': false, 'Manage Members': true, 'Invite Users': true, 'Remove Members': true, 'Create Projects': true, 'Edit Projects': true, 'Delete Projects': true, 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': true, 'View Reports': true, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': true, 'Manage Billing': false, 'Manage Roles': false, 'Access AI Assistant': true, 'View Analytics': true },
  'Manager': { 'Manage Workspace': false, 'Manage Branding': false, 'Manage Members': false, 'Invite Users': true, 'Remove Members': false, 'Create Projects': true, 'Edit Projects': true, 'Delete Projects': false, 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': true, 'View Reports': true, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': false, 'Manage Billing': false, 'Manage Roles': false, 'Access AI Assistant': true, 'View Analytics': true },
  'Team Lead': { 'Manage Workspace': false, 'Manage Branding': false, 'Manage Members': false, 'Invite Users': false, 'Remove Members': false, 'Create Projects': false, 'Edit Projects': true, 'Delete Projects': false, 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': true, 'View Reports': true, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': false, 'Manage Billing': false, 'Manage Roles': false, 'Access AI Assistant': true, 'View Analytics': true },
  'Member': { 'Manage Workspace': false, 'Manage Branding': false, 'Manage Members': false, 'Invite Users': false, 'Remove Members': false, 'Create Projects': false, 'Edit Projects': false, 'Delete Projects': false, 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': false, 'View Reports': false, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': false, 'Manage Billing': false, 'Manage Roles': false, 'Access AI Assistant': false, 'View Analytics': false },
  'Client': { 'Manage Workspace': false, 'Manage Branding': false, 'Manage Members': false, 'Invite Users': false, 'Remove Members': false, 'Create Projects': false, 'Edit Projects': false, 'Delete Projects': false, 'Create Tasks': false, 'Edit Tasks': false, 'Delete Tasks': false, 'View Reports': false, 'Manage Files': true, 'Manage Meetings': true, 'Manage Integrations': false, 'Manage Billing': false, 'Manage Roles': false, 'Access AI Assistant': false, 'View Analytics': false },
};

export interface ProvisionStepFailure {
  step: string;
  error: string;
}

export interface ProvisionResult {
  success: boolean;
  failures: ProvisionStepFailure[];
}

/** Auto-provision default channels, folders, and settings for a new workspace.
 *  Reports per-step results to the caller — failures are collected, never
 *  swallowed, so onboarding can show an honest error summary and retry only
 *  the steps that failed. */
export async function provisionWorkspace(workspaceId: string, userId: string): Promise<ProvisionResult> {
  const failures: ProvisionStepFailure[] = [];
  const runStep = async (step: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err: any) {
      failures.push({ step, error: err?.message || String(err) });
    }
  };

  // 1. Default channels (+ creator membership, scoped by workspace_id)
  await runStep('Default channels', async () => {
    // Idempotent: a retry after partial provisioning must not duplicate the
    // default channels — if the workspace already has channels, skip.
    const { data: existingChannels } = await db.from('channels').select('id').eq('workspace_id', workspaceId).limit(1);
    if (existingChannels && existingChannels.length > 0) return;

    const defaultChannels = [
      { workspace_id: workspaceId, name: 'general', description: 'Company-wide discussions', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'announcements', description: 'Important updates', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'team-chat', description: 'Daily team communication', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'design', description: 'Design discussion and assets', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'development', description: 'Engineering and development', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'marketing', description: 'Marketing and growth', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'sales', description: 'Sales and conversions', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'support', description: 'Customer support', is_private: false, created_by: userId },
      { workspace_id: workspaceId, name: 'random', description: 'Casual conversations', is_private: false, created_by: userId },
    ];

    const { data: channelsData, error: channelsError } = await db.from('channels').insert(defaultChannels).select('id');
    if (channelsError) throw channelsError;

    // Add creator as member of each channel. workspace_id is required so
    // Firestore rules can scope the child docs to the workspace.
    if (channelsData && channelsData.length > 0) {
      const memberInserts = channelsData.map((ch: any) => ({ channel_id: ch.id, user_id: userId, workspace_id: workspaceId }));
      const { error: memberError } = await db.from('channel_members').insert(memberInserts);
      if (memberError) throw memberError;
    }
  });

  // 2. Default folders
  await runStep('Default folders', async () => {
    // Idempotent, same reasoning as the channels step above.
    const { data: existingFolders } = await db.from('folders').select('id').eq('workspace_id', workspaceId).limit(1);
    if (existingFolders && existingFolders.length > 0) return;

    const defaultFolders = [
      { workspace_id: workspaceId, name: 'Documents', created_by: userId },
      { workspace_id: workspaceId, name: 'Designs', created_by: userId },
      { workspace_id: workspaceId, name: 'Screen Recordings', created_by: userId },
    ];
    const { error } = await db.from('folders').insert(defaultFolders);
    if (error) throw error;
  });

  // 3. Workspace settings
  await runStep('Workspace settings', async () => {
    const { error } = await db.from('workspace_settings').upsert({
      workspace_id: workspaceId,
      settings: {
        color: 'bg-blue-500 text-white',
        brandColor: 'bg-blue-500',
        accentColor: 'bg-blue-100',
        theme_mode: 'system',
        font: 'Inter',
        density: 'Comfortable',
        sidebarLayout: 'Standard',
      }
    }, { onConflict: 'workspace_id' });
    if (error) throw error;
  });

  return { success: failures.length === 0, failures };
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [verifiedMembership, setVerifiedMembership] = useState<ReturnType<typeof verifyWorkspaceRole>>(null);
  const membershipRequest = useRef(0);
  const [sessionUserId, setSessionUserId] = useState<string>();

  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('oneflow_userProfile');
    return saved ? JSON.parse(saved) : DEFAULT_USER_PROFILE;
  });

  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => {
    const saved = localStorage.getItem('oneflow_workspaces');
    return (saved && JSON.parse(saved).length > 0) ? JSON.parse(saved) : [DEFAULT_WORKSPACE];
  });
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(false);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    return localStorage.getItem('oneflow_activeWorkspaceId') || DEFAULT_WORKSPACE.id;
  });

  const roleScope = useRef<{ workspaceId: string; userId?: string }>({ workspaceId: activeWorkspaceId, userId: sessionUserId });
  roleScope.current = { workspaceId: activeWorkspaceId, userId: sessionUserId };
  const pendingWorkspaceWrite = useRef<{ id: string; timer: ReturnType<typeof setTimeout>; start: () => Promise<void> } | null>(null);
  const workspaceWrites = useRef(new Map<string, Promise<void>>());

  const membershipRole = scopedWorkspaceRole(verifiedMembership, activeWorkspaceId, sessionUserId);
  const [rolePreview, setRolePreview] = useState<{ workspace: string; role: UserRole } | null>(null);
  const demoRole = rolePreview?.workspace === activeWorkspaceId ? rolePreview.role : readDemoRole(activeWorkspaceId);
  const userRole = demoRole ?? membershipRole;

  function setUserRole(role: UserRole) {
    if (!canPreviewDemoRoles || !activeWorkspaceId) return;
    setRolePreview({ workspace: activeWorkspaceId, role });
    try { sessionStorage.setItem(previewKey(activeWorkspaceId), role); } catch { /* Keep preview in memory. */ }
  }

  function clearRolePreview() {
    if (!canPreviewDemoRoles) return;
    setRolePreview(null);
    try { sessionStorage.removeItem(previewKey(activeWorkspaceId)); } catch { /* No stored preview. */ }
  }

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    return localStorage.getItem('oneflow_selectedProjectId') || null;
  });

  // Persist selected project ID
  useEffect(() => {
    if (selectedProjectId) {
      localStorage.setItem('oneflow_selectedProjectId', selectedProjectId);
    } else {
      localStorage.removeItem('oneflow_selectedProjectId');
    }
  }, [selectedProjectId]);

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() => {
    const saved = localStorage.getItem('oneflow_teamMembers');
    return (saved && JSON.parse(saved).length > 0) ? JSON.parse(saved) : DEFAULT_TEAM_MEMBERS;
  });

  const [rolePermissions, setRolePermissions] = useState<RolePermissions>(() => {
    const saved = localStorage.getItem('oneflow_rolePermissions');
    return saved ? JSON.parse(saved) : defaultRolePermissions;
  });

  const [integrations, setIntegrations] = useState<Integration[]>(() => {
    try {
      const saved = localStorage.getItem('oneflow_integrations');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { console.error(e); }
    return [];
  });

  const fetchWorkspaces = async (userId: string) => {
    setIsLoadingWorkspaces(true);
    try {
      // Try with workspace_settings join first, fallback to simple select
      let data: any[] | null = null;
      let error: any = null;

      const res = await db        .from('workspaces')
        .select('*, workspace_settings(settings)');
      data = res.data;
      error = res.error;

      if (error) {
        const fallback = await db.from('workspaces').select('*');
        data = fallback.data;
        if (fallback.error) {
          if (fallback.error.code === '42P01' || fallback.error.message?.includes('Could not find the table')) {
            setWorkspaces([]);
            if (!['/onboarding', '/'].includes(currentAppPath())) {
              window.location.replace(appUrl('/onboarding?db_missing=true'));
            }
            return;
          }
          throw fallback.error;
        }
      }

      if (data && data.length > 0) {
        const savedWorkspaces: any[] = JSON.parse(localStorage.getItem('oneflow_workspaces') || '[]');
        // The local query surface does not implement embedded selects.
        const localSettings = backendMode === "local"
          ? readLocalWorkspaceSettings(data.map((workspace: any) => workspace.id), userId)
          : undefined;
        const formatted: Workspace[] = data.map((w: any) => {
          const saved = savedWorkspaces.find((sw: any) => sw.id === w.id);
          const settings: Record<string, any> = localSettings?.get(w.id) ?? ((w.workspace_settings && Array.isArray(w.workspace_settings) && w.workspace_settings.length > 0
            ? w.workspace_settings[0].settings
            : w.workspace_settings?.settings) || {});
          return {
            id: w.id,
            name: w.name,
            initials: w.name ? w.name.substring(0, 2).toUpperCase() : 'WS',
            color: settings.color || 'bg-blue-500 text-white',
            brandColor: settings.brandColor || 'bg-blue-500',
            accentColor: settings.accentColor || 'bg-blue-100',
            logoUrl: settings.logoUrl,
            appearance: saved?.appearance || settings.appearance
          };
        });
        setWorkspaces(formatted);

        const savedActiveId = localStorage.getItem('oneflow_activeWorkspaceId');
        if (savedActiveId && formatted.find(w => w.id === savedActiveId)) {
          setActiveWorkspaceId(savedActiveId);
        } else {
          setActiveWorkspaceId(formatted[0].id);
          localStorage.setItem('oneflow_activeWorkspaceId', formatted[0].id);
        }
      } else {
        setWorkspaces(prev => (prev && prev.length > 0) ? prev : [DEFAULT_WORKSPACE]);
      }
    } catch (err) {
      console.error('Error fetching workspaces:', err);
      setWorkspaces(prev => (prev && prev.length > 0) ? prev : [DEFAULT_WORKSPACE]);
    } finally {
      setIsLoadingWorkspaces(false);
    }
  };

  useEffect(() => {
    let disposed = false;
    let receivedAuthEvent = false;
    const applySession = (session: { user?: { id: string; email?: string | null } } | null) => {
      if (disposed) return;
      const user = session?.user;
      if (user) {
        setSessionUserId(user.id);
        setUserProfile(prev => ({
          ...prev,
          id: user.id,
          email: user.email || prev.email,
        }));
        void fetchWorkspaces(user.id);
      } else {
        membershipRequest.current += 1;
        setSessionUserId(undefined);
        setVerifiedMembership(null);
        setTeamMembers([]);
        setUserProfile(prev => ({ ...prev, id: undefined }));
        setIsLoadingWorkspaces(false);
      }
    };

    void db.auth.getSession()
      .then(({ data: { session } }) => { if (!receivedAuthEvent) applySession(session); })
      .catch(() => { if (!receivedAuthEvent) applySession(null); });

    const { data: { subscription } } = db.auth.onAuthStateChange((_event, session) => {
      receivedAuthEvent = true;
      applySession(session);
    });

    return () => {
      disposed = true;
      subscription.unsubscribe();
    };
  }, []);

  const fetchTeamMembers = async () => {
    const workspaceId = activeWorkspaceId;
    const scopedUserId = sessionUserId;
    if (!workspaceId || !scopedUserId) return;

    const attempt = ++membershipRequest.current;
    const current = () => attempt === membershipRequest.current &&
      roleScope.current.workspaceId === workspaceId && roleScope.current.userId === scopedUserId;

    try {
      const { data: { user }, error: authError } = await db.auth.getUser();
      if (!current()) return;
      if (authError || user?.id !== scopedUserId) throw new Error("Workspace session unavailable");

      const { data: rows, error } = await db.from('workspace_members')
        .select('workspace_id, user_id, role, status, profiles(id, name, email, avatar_url, status, department)')
        .eq('workspace_id', workspaceId);

      if (!current()) return;
      if (error) throw error;
      const members = Array.isArray(rows) ? rows : [];
      const legacyDemo = backendMode === "local";
      const verified = verifyWorkspaceRole(members, workspaceId, scopedUserId, legacyDemo);
      // Membership governs advertised demo capabilities; organizational roster
      // records and browser preferences are never substitutes for workspace role.
      setVerifiedMembership(verified);
      if (!verified) {
        setTeamMembers([]);
        return;
      }

      const formatted: TeamMember[] = members.filter(row => row.workspace_id === workspaceId && row.user_id)
        .map(row => ({
          id: row.user_id,
          name: row.profiles?.name || (row.user_id === scopedUserId ? userProfile.name : "Workspace member"),
          email: row.profiles?.email,
          role: row.role,
          avatarUrl: row.profiles?.avatar_url ?? row.profiles?.avatarUrl,
          department: typeof row.profiles?.department === 'string' ? row.profiles.department : undefined,
          status: workspaceMembershipStatus(row.status, legacyDemo),
          presence: row.profiles?.status || undefined,
        }));
      setTeamMembers(formatted);
      if (!mayLoadPendingInvites(verified)) return;

      try {
        const invites = await repoDb.invites.list(workspaceId);
        if (!current()) return;
        const memberEmails = new Set(formatted.map(m => (m.email || '').toLowerCase()).filter(Boolean));
        const memberIds = new Set(formatted.map(m => m.id));
        const pendingInvites: TeamMember[] = (invites ?? [])
          .filter(invite => invite.workspace_id === workspaceId && invite.status === 'Pending')
          .filter(invite => !memberEmails.has((invite.email || '').toLowerCase()) && !memberIds.has(invite.id))
          .map(invite => ({
            id: invite.id,
            name: invite.name || 'Pending Invite',
            email: invite.email,
            role: invite.role,
            status: 'Pending',
            inviteId: invite.id,
            token: invite.token,
          }));
        setTeamMembers([...formatted, ...pendingInvites]);
      } catch (inviteErr) {
        console.error('Error fetching pending invites:', inviteErr);
      }
    } catch (err) {
      if (current()) {
        setVerifiedMembership(null);
        setTeamMembers([]);
      }
      console.error('Error fetching team members:', err);
    }
  };

  useEffect(() => {
    setVerifiedMembership(null);
    setTeamMembers([]);
    void fetchTeamMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceId, sessionUserId]);

  const refreshWorkspaces = async () => {
    const { data: { user } } = await db.auth.getUser();
    if (user) await fetchWorkspaces(user.id);
  };

  const refreshTeamMembers = async () => {
    await fetchTeamMembers();
  };

  const activeWorkspace: Workspace = workspaces.find(w => w.id === activeWorkspaceId) || workspaces[0] || (DEFAULT_WORKSPACE as any);

  // Persist to localStorage
  useEffect(() => { localStorage.setItem('oneflow_userProfile', JSON.stringify(userProfile)); }, [userProfile]);
  useEffect(() => { localStorage.setItem('oneflow_workspaces', JSON.stringify(workspaces)); }, [workspaces]);
  useEffect(() => { localStorage.setItem('oneflow_activeWorkspaceId', activeWorkspaceId); }, [activeWorkspaceId]);
  useEffect(() => { localStorage.setItem('oneflow_teamMembers', JSON.stringify(teamMembers)); }, [teamMembers]);
  useEffect(() => { localStorage.setItem('oneflow_rolePermissions', JSON.stringify(rolePermissions)); }, [rolePermissions]);
  useEffect(() => { localStorage.setItem('oneflow_integrations', JSON.stringify(integrations)); }, [integrations]);

  // NOTE (Phase 2, design system): the runtime theme-injection effect was removed.
  // Workspace branding (brandColor / appearance) survives only as data — the brand
  // colour is a token seed; all theming comes from the M3 design tokens
  // (tokens/*.json → src/styles/tokens.css), never from DOM injection.

  const handleSetActiveWorkspace = (workspace: Workspace) => {
    setActiveWorkspaceId(workspace.id);
  };

  const addWorkspace = async (workspace: { name: string }) => {
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Check if user already has an organization
      const { data: existingMember } = await db        .from('organization_members')
        .select('organization_id')
        .eq('profile_id', user.id)
        .limit(1)
        .maybeSingle();

      let organizationId = (existingMember as any)?.organization_id;

      if (!organizationId) {
        const { data: org, error: orgError } = await db.from('organizations').insert({
          name: workspace.name,
          created_by: user.id
        }).select().maybeSingle();

        if (orgError) throw new Error(`Organization Error: ${orgError.message}`);
        if (!org) throw new Error('Failed to create organization. No data returned.');

        organizationId = (org as any).id;

        await db.from('organization_members').insert({
          organization_id: organizationId,
          profile_id: user.id,
          role: 'Owner'
        });
      }

      const workspacePayload: any = {
        name: workspace.name,
        organization_id: organizationId,
      };
      // Only add created_by if the column exists in the schema
      try { workspacePayload.created_by = user.id; } catch (_) {}

      const { data: newWorkspace, error: wsError } = await db        .from('workspaces')
        .insert(workspacePayload)
        .select()
        .single();

      if (wsError) {
        console.error('Workspace creation error:', { code: wsError.code, message: wsError.message, details: wsError.details, hint: wsError.hint });
        throw new Error(`${wsError.message} (Code: ${wsError.code})`);
      }
      if (!newWorkspace) throw new Error('Failed to retrieve created workspace.');

      const workspaceId = (newWorkspace as any).id;

      // Add workspace member
      try {
        await db.from('workspace_members').insert({
          workspace_id: workspaceId,
          user_id: user.id,
          role: 'Owner'
        });
      } catch (memberErr) {
        console.warn('workspace_members insert skipped:', memberErr);
      }

      // Auto-provision default resources
      await provisionWorkspace(workspaceId, user.id);

      await fetchWorkspaces(user.id);
      setActiveWorkspaceId(workspaceId);
    } catch (error) {
      console.error('Error creating workspace:', error);
      throw error;
    }
  };

  function enqueueWorkspaceWrite(id: string, write: () => Promise<void>) {
    const previous = workspaceWrites.current.get(id);
    const next = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(write);
    workspaceWrites.current.set(id, next);
    const clear = () => { if (workspaceWrites.current.get(id) === next) workspaceWrites.current.delete(id); };
    void next.then(clear, clear);
    return next;
  }

  const saveGeneralSettings = async (id: string, values: WorkspaceGeneralValues) => {
    const actor = roleScope.current.userId;
    if (!actor || roleScope.current.workspaceId !== id || (values.name !== undefined && !values.name.trim())) {
      throw new Error("Open this workspace again before saving.");
    }
    if (backendMode === "firebase") {
      const { data: rows, error } = await db.from("workspace_members").select("workspace_id, user_id, role, status")
        .eq("workspace_id", id).eq("user_id", actor);
      const membership = !error && verifyWorkspaceRole(rows ?? [], id, actor, false);
      if (!membership || !canSaveWorkspaceGeneral(membership.role)) {
        throw new Error("You no longer have permission to change this workspace.");
      }
    }
    // Respect an earlier logo update without delaying this
    // explicit Save by the live-control debounce.
    const pending = pendingWorkspaceWrite.current;
    if (pending?.id === id) {
      clearTimeout(pending.timer);
      pendingWorkspaceWrite.current = null;
      void pending.start();
    }
    await enqueueWorkspaceWrite(id, async () => {
      if (roleScope.current.workspaceId !== id || roleScope.current.userId !== actor) {
        throw new Error("The workspace changed before the settings were saved.");
      }
      await saveWorkspaceGeneral(id, actor, values);
      setWorkspaces(prev => prev.map(w => w.id === id ? { ...w, ...values } : w));
    });
  };

  const updateWorkspace = async (id: string, data: Partial<Workspace>) => {
    setWorkspaces(prev => prev.map(w => w.id === id ? { ...w, ...data } : w));

    // Debounce to avoid spamming on color picker drag
    if (pendingWorkspaceWrite.current) clearTimeout(pendingWorkspaceWrite.current.timer);
    const start = () => enqueueWorkspaceWrite(id, async () => {
      try {
        const updateData: any = {};
        if (data.name !== undefined) updateData.name = data.name;
        if (Object.keys(updateData).length > 0) {
          await db.from('workspaces').update(updateData).eq('id', id);
        }

        // Update workspace_settings for appearance fields
        const settingsUpdate: any = {};
        if (data.appearance !== undefined) settingsUpdate.appearance = data.appearance;
        if (data.color !== undefined) settingsUpdate.color = data.color;
        if (data.brandColor !== undefined) settingsUpdate.brandColor = data.brandColor;
        if (data.accentColor !== undefined) settingsUpdate.accentColor = data.accentColor;
        if (data.logoUrl !== undefined) settingsUpdate.logoUrl = data.logoUrl;

        if (Object.keys(settingsUpdate).length > 0) {
          const { data: existingRow } = await db            .from('workspace_settings')
            .select('settings')
            .eq('workspace_id', id)
            .single();

          const currentSettings: Record<string, any> =
            (existingRow && (existingRow as any).settings && typeof (existingRow as any).settings === 'object')
              ? ((existingRow as any).settings as Record<string, any>)
              : {};
          const newSettings = { ...currentSettings, ...settingsUpdate };

          const { error: settingsError } = await db            .from('workspace_settings')
            .upsert({ workspace_id: id, settings: newSettings }, { onConflict: 'workspace_id' });

          if (settingsError) {
            console.error('Error updating workspace settings:', settingsError);
            if (settingsError.message?.includes('row-level security') || settingsError.code === '42501') {
              console.error('RLS error in settings update:', settingsError.message);
            }
          }
        }
      } catch (error: any) {
        console.error('Error updating workspace:', error);
        if (error.message?.includes('row-level security') || error.code === '42501') {
          console.error('RLS error in workspace update:', error.message);
        }
      }
    });
    const timer = setTimeout(() => {
      pendingWorkspaceWrite.current = null;
      void start();
    }, 1000);
    pendingWorkspaceWrite.current = { id, timer, start };
  };

  const deleteWorkspace = async (id: string) => {
    const { error } = await db.from('workspaces').delete().eq('id', id);
    if (error) {
      console.error('Error deleting workspace:', error);
      throw new Error(error.message || 'Failed to delete workspace');
    }
    setWorkspaces(prev => prev.filter(w => w.id !== id));
    const nextWorkspace = workspaces.find(w => w.id !== id);
    setActiveWorkspaceId(nextWorkspace?.id || '');
  };

  const updateUserProfile = async (profileUpdate: Partial<UserProfile>) => {
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;

      const updateData: any = {};
      if (profileUpdate.name !== undefined) updateData.name = profileUpdate.name;
      if (profileUpdate.phone !== undefined) updateData.phone = profileUpdate.phone;
      if (profileUpdate.jobTitle !== undefined) updateData.job_title = profileUpdate.jobTitle;
      if (profileUpdate.bio !== undefined) updateData.bio = profileUpdate.bio;
      if (profileUpdate.avatarUrl !== undefined) updateData.avatar_url = profileUpdate.avatarUrl;

      if (Object.keys(updateData).length > 0) {
        await db.from('profiles').update(updateData).eq('id', user.id);
      }

      setUserProfile(prev => ({ ...prev, ...profileUpdate }));
    } catch (err) {
      console.error('Error updating profile:', err);
    }
  };

  return (
    <WorkspaceContext.Provider value={{
      userRole,
      setUserRole,
      isPreviewingRole: demoRole !== null,
      clearRolePreview,
      userProfile,
      setUserProfile,
      updateUserProfile,
      workspaces,
      isLoadingWorkspaces,
      activeWorkspace,
      selectedProjectId,
      setSelectedProjectId,
      setActiveWorkspace: handleSetActiveWorkspace,
      addWorkspace,
      updateWorkspace,
      saveGeneralSettings,
      deleteWorkspace,
      teamMembers,
      setTeamMembers,
      refreshWorkspaces,
      refreshTeamMembers,
      rolePermissions,
      setRolePermissions,
      integrations,
      setIntegrations
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (context === undefined) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}

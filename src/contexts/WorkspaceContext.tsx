import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export type UserRole = 'Super Admin' | 'Owner' | 'Admin' | 'Manager' | 'Team Lead' | 'Member' | 'Client';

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
  role: string;
  avatarUrl?: string;
  status?: string;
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
  deleteWorkspace: (id: string) => Promise<void>;
  teamMembers: TeamMember[];
  setTeamMembers: (members: TeamMember[]) => void;
  rolePermissions: RolePermissions;
  setRolePermissions: (permissions: RolePermissions) => void;
  integrations: Integration[];
  setIntegrations: (integrations: Integration[]) => void;
}

const colorMap: Record<string, string> = {
  'bg-blue-500': '221 83% 53%',
  'bg-purple-500': '271 91% 65%',
  'bg-emerald-500': '142 71% 45%',
  'bg-orange-500': '24 95% 53%',
  'bg-rose-500': '346 87% 53%',
  'bg-slate-900': '240 5.9% 10%',
  'bg-slate-100': '240 4.8% 95.9%',
  'bg-indigo-500': '239 84% 67%',
  'bg-pink-500': '330 81% 60%',
  'bg-teal-500': '171 77% 64%',
  'bg-amber-500': '45 93% 47%',
};

function hexToHsl(hex: string): string {
  hex = hex.replace(/^#/, '');
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('');
  }
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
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

/** Auto-provision default channels, folders, and settings for a new workspace */
export async function provisionWorkspace(workspaceId: string, userId: string) {
  try {
    // 1. Default channels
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

    const { data: channelsData } = await supabase.from('channels').insert(defaultChannels).select('id');
    
    // Add creator as member of each channel
    if (channelsData && channelsData.length > 0) {
      const memberInserts = channelsData.map((ch: any) => ({ channel_id: ch.id, user_id: userId }));
      await supabase.from('channel_members').insert(memberInserts);
    }

    // 2. Default folders
    const defaultFolders = [
      { workspace_id: workspaceId, name: 'Documents', created_by: userId },
      { workspace_id: workspaceId, name: 'Designs', created_by: userId },
      { workspace_id: workspaceId, name: 'Screen Recordings', created_by: userId },
    ];
    await supabase.from('folders').insert(defaultFolders);

    // 3. Workspace settings
    await supabase.from('workspace_settings').upsert({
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

  } catch (err) {
    console.warn('Workspace provisioning partial failure (non-critical):', err);
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [userRole, setUserRole] = useState<UserRole>(() => {
    return (localStorage.getItem('oneflow_userRole') as UserRole) || 'Super Admin';
  });

  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('oneflow_userProfile');
    return saved ? JSON.parse(saved) : {
      name: '',
      email: '',
      notifications: {
        email: true, push: true, inApp: true, tasks: true,
        projects: true, meetings: true, messages: true, mentions: true,
        fileActivity: true, workspaceUpdates: true
      }
    };
  });

  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => {
    const saved = localStorage.getItem('oneflow_workspaces');
    return saved ? JSON.parse(saved) : [];
  });
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(true);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    return localStorage.getItem('oneflow_activeWorkspaceId') || '';
  });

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
    return saved ? JSON.parse(saved) : [];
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

      const res = await supabase
        .from('workspaces')
        .select('*, workspace_settings(settings)');
      data = res.data;
      error = res.error;

      if (error) {
        const fallback = await supabase.from('workspaces').select('*');
        data = fallback.data;
        if (fallback.error) {
          if (fallback.error.code === '42P01' || fallback.error.message?.includes('Could not find the table')) {
            setWorkspaces([]);
            if (window.location.pathname !== '/onboarding' && window.location.pathname !== '/') {
              window.location.href = '/onboarding?db_missing=true';
            }
            return;
          }
          throw fallback.error;
        }
      }

      if (data && data.length > 0) {
        const savedWorkspaces: any[] = JSON.parse(localStorage.getItem('oneflow_workspaces') || '[]');
        const formatted: Workspace[] = data.map((w: any) => {
          const saved = savedWorkspaces.find((sw: any) => sw.id === w.id);
          const settings = (w.workspace_settings && Array.isArray(w.workspace_settings) && w.workspace_settings.length > 0
            ? w.workspace_settings[0].settings
            : w.workspace_settings?.settings) || {};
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
        setWorkspaces([]);
        if (window.location.pathname !== '/onboarding' && window.location.pathname !== '/') {
          window.location.href = '/onboarding';
        }
      }
    } catch (err) {
      console.error('Error fetching workspaces:', err);
    } finally {
      setIsLoadingWorkspaces(false);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUserProfile(prev => ({
          ...prev,
          id: session.user.id,
          email: session.user.email || prev.email
        }));
        fetchWorkspaces(session.user.id);
      } else {
        setIsLoadingWorkspaces(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUserProfile(prev => ({
          ...prev,
          id: session.user.id,
          email: session.user.email || prev.email
        }));
        fetchWorkspaces(session.user.id);
      } else {
        setWorkspaces([]);
        setIsLoadingWorkspaces(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const fetchTeamMembers = async () => {
      if (!activeWorkspaceId) return;
      try {
        const { data: { user } } = await supabase.auth.getUser();

        // Try workspace_members first
        const membersRes = await supabase
          .from('workspace_members')
          .select('role, status, profiles(id, name, email, avatar_url)')
          .eq('workspace_id', activeWorkspaceId);

        let formatted: TeamMember[] = [];

        if (!membersRes.error && membersRes.data) {
          formatted = (membersRes.data as any[]).map((m: any) => {
            if (user && m.profiles?.id === user.id) {
              setUserRole(m.role as UserRole);
            }
            return {
              id: m.profiles?.id || 'unknown',
              name: m.profiles?.name || 'Unknown User',
              email: m.profiles?.email,
              role: m.role,
              avatarUrl: m.profiles?.avatar_url,
              status: m.status || 'Active'
            };
          });
        } else {
          // Fallback via organization_members
          const ws = await supabase.from('workspaces').select('organization_id').eq('id', activeWorkspaceId).maybeSingle();
          const orgId = ws.data?.organization_id;
          if (orgId) {
            const orgMembers = await supabase
              .from('organization_members')
              .select('role, profile_id, profiles(id, name, email, avatar_url)')
              .eq('organization_id', orgId);
            if (orgMembers.data) {
              formatted = (orgMembers.data as any[]).map((m: any) => {
                if (user && (m.profiles?.id === user.id || m.profile_id === user.id)) {
                  setUserRole(m.role as UserRole);
                }
                return {
                  id: m.profiles?.id || m.profile_id || 'unknown',
                  name: m.profiles?.name || 'Unknown User',
                  email: m.profiles?.email,
                  role: m.role,
                  avatarUrl: m.profiles?.avatar_url,
                  status: 'Active'
                };
              });
            }
          }
        }

        // Fetch pending invites
        const invitesRes = await supabase
          .from('workspace_invites')
          .select('*')
          .eq('workspace_id', activeWorkspaceId)
          .eq('status', 'Pending');

        if (!invitesRes.error && invitesRes.data) {
          const pendingInvites: TeamMember[] = (invitesRes.data as any[]).map((inv: any) => ({
            id: inv.id,
            name: inv.name || 'Pending Invite',
            email: inv.email,
            role: inv.role,
            avatarUrl: undefined,
            status: 'Pending'
          }));
          formatted = [...formatted, ...pendingInvites];
        }

        setTeamMembers(formatted);
      } catch (err) {
        console.error('Error fetching team members:', err);
      }
    };
    fetchTeamMembers();
  }, [activeWorkspaceId]);

  const activeWorkspace: Workspace | null = workspaces.find(w => w.id === activeWorkspaceId) || workspaces[0] || null;

  // Persist to localStorage
  useEffect(() => { localStorage.setItem('oneflow_userRole', userRole); }, [userRole]);
  useEffect(() => { localStorage.setItem('oneflow_userProfile', JSON.stringify(userProfile)); }, [userProfile]);
  useEffect(() => { localStorage.setItem('oneflow_workspaces', JSON.stringify(workspaces)); }, [workspaces]);
  useEffect(() => { localStorage.setItem('oneflow_activeWorkspaceId', activeWorkspaceId); }, [activeWorkspaceId]);
  useEffect(() => { localStorage.setItem('oneflow_teamMembers', JSON.stringify(teamMembers)); }, [teamMembers]);
  useEffect(() => { localStorage.setItem('oneflow_rolePermissions', JSON.stringify(rolePermissions)); }, [rolePermissions]);
  useEffect(() => { localStorage.setItem('oneflow_integrations', JSON.stringify(integrations)); }, [integrations]);

  // Apply workspace theme CSS variables
  useEffect(() => {
    if (!activeWorkspace) return;

    const styleId = 'oneflow-workspace-theme';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;

    const brandColor = activeWorkspace.brandColor;
    const accentColor = activeWorkspace.accentColor;
    const appearance = activeWorkspace.appearance;

    if (brandColor || accentColor || appearance) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }

      let lightColor = '';
      let darkColor = '';
      let lightAccent = '';
      let darkAccent = '';

      if (brandColor) {
        if (brandColor.startsWith('#')) {
          lightColor = hexToHsl(brandColor);
          darkColor = lightColor;
        } else if (colorMap[brandColor]) {
          lightColor = colorMap[brandColor];
          const isSlate = brandColor === 'bg-slate-900';
          darkColor = isSlate ? '210 40% 98%' : lightColor;
        }
      }

      if (accentColor) {
        if (accentColor.startsWith('#')) {
          lightAccent = hexToHsl(accentColor);
          darkAccent = lightAccent;
        } else if (colorMap[accentColor]) {
          lightAccent = colorMap[accentColor];
          darkAccent = lightAccent;
        }
      }

      let css = '';
      if (lightColor) {
        css += `:root { --primary: ${lightColor}; --ring: ${lightColor}; }\n.dark { --primary: ${darkColor}; --ring: ${darkColor}; }\n`;
      }
      if (lightAccent) {
        css += `:root { --accent: ${lightAccent}; --accent-foreground: 0 0% 100%; }\n.dark { --accent: ${darkAccent}; --accent-foreground: 0 0% 100%; }\n`;
      }

      if (appearance) {
        if (appearance.backgroundColor) {
          const bgHsl = hexToHsl(appearance.backgroundColor);
          css += `:root { --background: ${bgHsl}; }\n.dark { --background: ${bgHsl}; }\n`;
        }
        if (appearance.sidebarColor) {
          const sidebarHsl = hexToHsl(appearance.sidebarColor);
          css += `:root { --sidebar-bg: ${sidebarHsl}; }\n.dark { --sidebar-bg: ${sidebarHsl}; }\n`;
        }
        if (appearance.cardColor) {
          const cardHsl = hexToHsl(appearance.cardColor);
          css += `:root { --card: ${cardHsl}; }\n.dark { --card: ${cardHsl}; }\n`;
        }
        if (appearance.textColor) {
          const textHsl = hexToHsl(appearance.textColor);
          css += `:root { --foreground: ${textHsl}; }\n.dark { --foreground: ${textHsl}; }\n`;
        }
        if (appearance.secondaryColor) {
          const secHsl = hexToHsl(appearance.secondaryColor);
          css += `:root { --secondary: ${secHsl}; }\n.dark { --secondary: ${secHsl}; }\n`;
        }
        if (appearance.font) {
          document.body.style.fontFamily = appearance.font === 'System' ? 'system-ui, sans-serif' : `"${appearance.font}", sans-serif`;
        } else {
          document.body.style.fontFamily = '';
        }
        if (appearance.gradientStart && appearance.gradientEnd) {
          const dir = appearance.gradientDirection || 'to right';
          const start = appearance.gradientStart;
          const end = appearance.gradientEnd;
          css += `.bg-primary-gradient { background: linear-gradient(${dir}, ${start}, ${end}) !important; }\n`;
          css += `.bg-accent-gradient { background: linear-gradient(${dir}, ${start}, ${end}) !important; }\n`;
          css += `:root { --background-gradient: linear-gradient(${dir}, color-mix(in srgb, ${start} 5%, transparent), color-mix(in srgb, ${end} 5%, transparent)); }\n`;
          css += `.dark { --background-gradient: linear-gradient(${dir}, color-mix(in srgb, ${start} 10%, transparent), color-mix(in srgb, ${end} 10%, transparent)); }\n`;
          css += `body, .glass-panel, .bg-background { background-image: var(--background-gradient) !important; }\n`;
        } else {
          css += `body, .glass-panel, .bg-background, .bg-card, .card, .sidebar-container, .header-container, .active-nav-item { background-image: none !important; }\n`;
        }
      }

      styleEl.innerHTML = css;
    } else {
      if (styleEl) styleEl.remove();
    }
  }, [activeWorkspaceId, activeWorkspace?.brandColor, activeWorkspace?.accentColor, activeWorkspace?.appearance]);

  const handleSetActiveWorkspace = (workspace: Workspace) => {
    setActiveWorkspaceId(workspace.id);
  };

  const addWorkspace = async (workspace: { name: string }) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Check if user already has an organization
      const { data: existingMember } = await supabase
        .from('organization_members')
        .select('organization_id')
        .eq('profile_id', user.id)
        .limit(1)
        .maybeSingle();

      let organizationId = (existingMember as any)?.organization_id;

      if (!organizationId) {
        const { data: org, error: orgError } = await supabase.from('organizations').insert({
          name: workspace.name,
          created_by: user.id
        }).select().maybeSingle();

        if (orgError) throw new Error(`Organization Error: ${orgError.message}`);
        if (!org) throw new Error('Failed to create organization. No data returned.');

        organizationId = (org as any).id;

        await supabase.from('organization_members').insert({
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

      const { data: newWorkspace, error: wsError } = await supabase
        .from('workspaces')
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
        await supabase.from('workspace_members').insert({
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

  const updateWorkspace = async (id: string, data: Partial<Workspace>) => {
    setWorkspaces(prev => prev.map(w => w.id === id ? { ...w, ...data } : w));

    // Debounce to avoid spamming on color picker drag
    if ((window as any)._workspaceUpdateTimeout) {
      clearTimeout((window as any)._workspaceUpdateTimeout);
    }

    (window as any)._workspaceUpdateTimeout = setTimeout(async () => {
      try {
        const updateData: any = {};
        if (data.name !== undefined) updateData.name = data.name;
        if (Object.keys(updateData).length > 0) {
          await supabase.from('workspaces').update(updateData).eq('id', id);
        }

        // Update workspace_settings for appearance fields
        const settingsUpdate: any = {};
        if (data.appearance !== undefined) settingsUpdate.appearance = data.appearance;
        if (data.color !== undefined) settingsUpdate.color = data.color;
        if (data.brandColor !== undefined) settingsUpdate.brandColor = data.brandColor;
        if (data.accentColor !== undefined) settingsUpdate.accentColor = data.accentColor;
        if (data.logoUrl !== undefined) settingsUpdate.logoUrl = data.logoUrl;

        if (Object.keys(settingsUpdate).length > 0) {
          const { data: existingRow } = await supabase
            .from('workspace_settings')
            .select('settings')
            .eq('workspace_id', id)
            .single();

          const currentSettings: Record<string, any> =
            (existingRow && (existingRow as any).settings && typeof (existingRow as any).settings === 'object')
              ? ((existingRow as any).settings as Record<string, any>)
              : {};
          const newSettings = { ...currentSettings, ...settingsUpdate };

          const { error: settingsError } = await supabase
            .from('workspace_settings')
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
    }, 1000);
  };

  const deleteWorkspace = async (id: string) => {
    const { error } = await supabase.from('workspaces').delete().eq('id', id);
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
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const updateData: any = {};
      if (profileUpdate.name !== undefined) updateData.name = profileUpdate.name;
      if (profileUpdate.phone !== undefined) updateData.phone = profileUpdate.phone;
      if (profileUpdate.jobTitle !== undefined) updateData.job_title = profileUpdate.jobTitle;
      if (profileUpdate.bio !== undefined) updateData.bio = profileUpdate.bio;
      if (profileUpdate.avatarUrl !== undefined) updateData.avatar_url = profileUpdate.avatarUrl;

      if (Object.keys(updateData).length > 0) {
        await supabase.from('profiles').update(updateData).eq('id', user.id);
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
      deleteWorkspace,
      teamMembers,
      setTeamMembers,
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

import { useState, useRef, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Hash, Search, Info, Send, Smile, Plus, MessageSquare, Bell, BellDot, BellOff, BellRing, AlertTriangle, X, Play, Square, Pause, Mic, FileText, Image as ImageIcon, Video as VideoIcon, MoreHorizontal, Reply, Sparkles } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { motion } from "framer-motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

import { db } from "@/lib/db";
import { db as client } from "@/lib/backend";
import { copyToClipboard } from "@/lib/utils";
import { uploadFile } from "@/lib/storage";

// Full SQL fix for channels, messages, projects, tasks RLS
const FULL_SQL_FIX = `-- OneHive Full Migration: Channels + Messages + Projects + Tasks RLS Fix
-- Safe to re-run (uses IF NOT EXISTS / DROP IF EXISTS)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- CHANNELS
CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "channels_select_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_update_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_delete_policy" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can view channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can insert channels" ON public.channels;

CREATE POLICY "channels_select_policy" ON public.channels FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_insert_policy" ON public.channels FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_update_policy" ON public.channels FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_delete_policy" ON public.channels FOR DELETE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);

-- MESSAGES
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT,
  file_url TEXT,
  file_name TEXT,
  message_type TEXT DEFAULT 'text',
  parent_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  is_pinned BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_insert_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_update_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_policy" ON public.messages;

CREATE POLICY "messages_select_policy" ON public.messages FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspaces w ON w.id = c.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE c.id = messages.channel_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "messages_insert_policy" ON public.messages FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspaces w ON w.id = c.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE c.id = messages.channel_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "messages_update_policy" ON public.messages FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "messages_delete_policy" ON public.messages FOR DELETE USING (user_id = auth.uid());

-- CHANNEL_MEMBERS
CREATE TABLE IF NOT EXISTS public.channel_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(channel_id, user_id)
);
  -- Removed last_read_at to prevent schema errors
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;

-- MESSAGE_REACTIONS
CREATE TABLE IF NOT EXISTS public.message_reactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "message_reactions_policy" ON public.message_reactions;
CREATE POLICY "message_reactions_policy" ON public.message_reactions FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.messages m
    JOIN public.channels c ON c.id = m.channel_id
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE m.id = message_reactions.message_id AND om.profile_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "channel_members_policy" ON public.channel_members;
CREATE POLICY "channel_members_policy" ON public.channel_members FOR ALL USING (user_id = auth.uid());

-- PROJECTS RLS (using organization_members, not workspace_members)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can insert projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can view projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can update projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can delete projects" ON public.projects;

CREATE POLICY "projects_select_policy" ON public.projects FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_insert_policy" ON public.projects FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_update_policy" ON public.projects FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_delete_policy" ON public.projects FOR DELETE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);

-- WORKSPACE_SETTINGS
CREATE TABLE IF NOT EXISTS public.workspace_settings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE UNIQUE,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_settings_policy" ON public.workspace_settings;
CREATE POLICY "workspace_settings_policy" ON public.workspace_settings FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = workspace_settings.workspace_id AND om.profile_id = auth.uid()
  )
);

-- NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT,
  type TEXT DEFAULT 'info',
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_policy" ON public.notifications;
CREATE POLICY "notifications_policy" ON public.notifications FOR ALL USING (user_id = auth.uid());

-- KANBAN COLUMNS
CREATE TABLE IF NOT EXISTS public.kanban_columns (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.kanban_columns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "kanban_columns_select" ON public.kanban_columns;
CREATE POLICY "kanban_columns_select" ON public.kanban_columns FOR SELECT USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "kanban_columns_insert" ON public.kanban_columns;
CREATE POLICY "kanban_columns_insert" ON public.kanban_columns FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "kanban_columns_update" ON public.kanban_columns;
CREATE POLICY "kanban_columns_update" ON public.kanban_columns FOR UPDATE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "kanban_columns_delete" ON public.kanban_columns;
CREATE POLICY "kanban_columns_delete" ON public.kanban_columns FOR DELETE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()));

-- FOLDERS & FILES
CREATE TABLE IF NOT EXISTS public.folders (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "folders_select" ON public.folders;
CREATE POLICY "folders_select" ON public.folders FOR SELECT USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "folders_insert" ON public.folders;
CREATE POLICY "folders_insert" ON public.folders FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "folders_update" ON public.folders;
CREATE POLICY "folders_update" ON public.folders FOR UPDATE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "folders_delete" ON public.folders;
CREATE POLICY "folders_delete" ON public.folders FOR DELETE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.files (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    folder_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    file_url TEXT NOT NULL,
    size_bytes BIGINT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "files_select" ON public.files;
CREATE POLICY "files_select" ON public.files FOR SELECT USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "files_insert" ON public.files;
CREATE POLICY "files_insert" ON public.files FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "files_update" ON public.files;
CREATE POLICY "files_update" ON public.files FOR UPDATE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "files_delete" ON public.files;
CREATE POLICY "files_delete" ON public.files FOR DELETE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid()));

-- CALENDAR EVENTS
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    type TEXT DEFAULT 'event',
    meeting_link TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "calendar_events_select" ON public.calendar_events;
CREATE POLICY "calendar_events_select" ON public.calendar_events FOR SELECT USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "calendar_events_insert" ON public.calendar_events;
CREATE POLICY "calendar_events_insert" ON public.calendar_events FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "calendar_events_update" ON public.calendar_events;
CREATE POLICY "calendar_events_update" ON public.calendar_events FOR UPDATE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()));
DROP POLICY IF EXISTS "calendar_events_delete" ON public.calendar_events;
CREATE POLICY "calendar_events_delete" ON public.calendar_events FOR DELETE USING (EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()));

NOTIFY pgrst, 'reload schema';

SELECT 'Migration complete! Schema cache reloaded.' as status;`;

const SUPABASE_PROJECT_REF = "rfprkxtkvlvxxybqibui";

function openSQLFix() {
  const encodedSql = encodeURIComponent(FULL_SQL_FIX);
  window.open(`https://console.firebase.google.com`, '_blank');
}

export default function Channels() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const [channels, setChannels] = useState<any[]>([]);
  const [activeChat, setActiveChat] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [newChannelName, setNewChannelName] = useState("");
  const [isCreateChannelOpen, setIsCreateChannelOpen] = useState(false);
  const [channelNotifications, setChannelNotifications] = useState<Record<string, string>>({});
  const [dbError, setDbError] = useState<{ code: string; message: string; type: 'missing_table' | 'rls' | 'other' } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [workspaceTasks, setWorkspaceTasks] = useState<any[]>([]);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [channelToDelete, setChannelToDelete] = useState<any>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const formatMsg = (m: any) => ({
    id: m.id,
    created_at: m.created_at,
    user_id: m.user_id,
    user: m.profiles?.name || userProfile?.name || 'Unknown',
    time: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    content: m.content || '',
    avatar: (m.profiles?.name || 'U').substring(0, 2).toUpperCase(),
    isMe: currentUser?.id === m.user_id,
    type: m.message_type || 'text',
    fileUrl: m.file_url,
    replyTo: m.parent ? { user: m.parent.profiles?.name || 'Someone', content: m.parent.content || 'Attachment' } : null,
    attachments: m.file_url ? [{ name: m.file_name || 'Attachment', url: m.file_url }] : [],
    reactions: m.message_reactions || [],
    is_pinned: m.is_pinned
  });
  const mergeMessages = (incoming: any[]) => {
    setMessages(prev => {
      const map = new Map(prev.map((x: any) => [x.id, x]));
      for (const raw of incoming) {
        const f = raw && raw.content !== undefined && raw.user_id !== undefined && !raw.avatar ? formatMsg(raw) : raw;
        if (f && f.id) map.set(f.id, { ...map.get(f.id), ...f });
      }
      return Array.from(map.values()).sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
    });
  };
  const refreshUnread = async () => {
    if (!activeWorkspace) return;
    try {
      const fn = (db.channels as any).unreadCounts;
      if (typeof fn === 'function') {
        const counts = await fn(activeWorkspace.id);
        if (counts) setUnreadCounts(counts);
      }
    } catch (e) { console.error('unreadCounts failed', e); }
  };

  useEffect(() => {
    client.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUser(user);
    });
  }, []);

  useEffect(() => {
    if (!activeWorkspace || !currentUser) return;
    loadChannels();
  }, [activeWorkspace, currentUser]);

  useEffect(() => {
    if (activeChat) {
      loadMessages(activeChat.id);
      db.channels.updateLastRead(activeChat.id).catch(console.error);
      
      const subscription = client.channel(`public:messages:channel_id=eq.${activeChat.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChat.id}` }, (payload: any) => {
          if (payload?.eventType === 'DELETE' && payload?.old?.id) {
            setMessages(prev => prev.filter((x: any) => x.id !== payload.old.id));
          } else if (payload?.new?.id) {
            mergeMessages([payload.new]);
          } else {
            loadMessages(activeChat.id);
          }
          db.channels.updateLastRead(activeChat.id).catch(console.error);
          setUnreadCounts(prev => ({ ...prev, [activeChat.id]: 0 }));
          refreshUnread();
        })
        .subscribe();

      return () => {
        client.removeChannel(subscription);
      };
    }
  }, [activeChat]);

  const loadChannels = async () => {
    setLoading(true);
    try {
      const { data, error } = await client.from('channels')
        .select('*, channel_members(user_id, notification_pref), messages(created_at)')
        .eq('workspace_id', activeWorkspace!.id);
        
      if (error) {
        console.error("loadChannels error:", { code: error.code, message: error.message, details: error.details, hint: error.hint });
        
        setDbError({ code: error.code, message: error.message, type: 'other' });
        setLoading(false);
        return;
      }
      setDbError(null);
      
      const formattedChannels = (data || []).map((c: any) => ({ ...c }));
      try {
        const fn = (db.channels as any).unreadCounts;
        if (typeof fn === 'function') {
          const counts = await fn(activeWorkspace!.id);
          if (counts) setUnreadCounts(counts);
        }
      } catch (e) { console.error('unreadCounts failed', e); }
      
      setChannels(formattedChannels);
      const firstActive = formattedChannels.find((c: any) => !c.is_archived);
      if (firstActive && !activeChat) {
        setActiveChat(firstActive);
      }
      setLoading(false);
    } catch (error: any) {
      console.error("Failed to load channels:", error);
      setLoading(false);
    }
  };

  const loadMessages = async (channelId: string) => {
    try {
      const data = await db.messages.list(channelId);
      if (!data) return;
      
      const formatted = data.map((m: any) => ({
        id: m.id,
        user: m.profiles?.name || 'Unknown',
        time: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        content: m.content || '',
        avatar: (m.profiles?.name || 'U').substring(0, 2).toUpperCase(),
        isMe: currentUser?.id === m.user_id,
        type: m.message_type || 'text',
        fileUrl: m.file_url,
        replyTo: m.parent ? { user: m.parent.profiles?.name || 'Someone', content: m.parent.content || 'Attachment' } : null,
        attachments: m.file_url ? [{ name: m.file_name || 'Attachment', url: m.file_url }] : [],
        reactions: m.message_reactions || [],
        is_pinned: m.is_pinned
      }));
      setMessages(formatted);
    } catch (error: any) {
      console.error("Failed to load messages:", error);
    }
  };

  const handleCreateChannel = async () => {
    if (!newChannelName.trim() || !activeWorkspace) return;
    try {
      const { data: result, error } = await client.from('channels')
        .insert([{
          workspace_id: activeWorkspace.id,
          name: newChannelName.toLowerCase().replace(/\s+/g, '-'),
          description: null
        }])
        .select()
        .single();

      if (error) {
        console.error("Channel creation error:", error);
        toast.error(`Failed to create channel: ${error.message}`);
        return;
      }

      setChannels(prev => [...prev, result]);
      setActiveChat(result);
      setNewChannelName("");
      setIsCreateChannelOpen(false);
      toast.success(`#${(result as any).name} channel created`);
    } catch (error: any) {
      toast.error("Unexpected error: " + (error.message || String(error)));
    }
  };

  const handleEditChannel = async (channelId: string, newName: string) => {
    try {
      const { data, error } = await client.from('channels')
        .update({ name: newName.toLowerCase().replace(/\s+/g, '-') })
        .eq('id', channelId)
        .select()
        .single();
      if (error) throw error;
      setChannels(prev => prev.map(c => c.id === channelId ? data : c));
      if (activeChat?.id === channelId) setActiveChat(data);
      toast.success("Channel renamed");
    } catch (error: any) {
      toast.error("Failed to rename channel: " + error.message);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    try {
      const { error } = await client.from('channels').delete().eq('id', channelId);
      if (error) throw error;
      setChannels(prev => prev.filter(c => c.id !== channelId));
      if (activeChat?.id === channelId) {
        setActiveChat(channels.find(c => c.id !== channelId && !c.is_archived) || null);
      }
      setChannelToDelete(null);
      toast.success("Channel deleted");
    } catch (error: any) {
      toast.error("Failed to delete channel: " + error.message);
    }
  };

  const handleArchiveChannel = async (channelId: string, isArchived: boolean) => {
    try {
      const { data, error } = await client.from('channels')
        .update({ is_archived: !isArchived } as any)
        .eq('id', channelId)
        .select()
        .single();
      if (error) throw error;
      setChannels(prev => prev.map(c => c.id === channelId ? { ...c, ...data } : c));
      if (!isArchived && activeChat?.id === channelId) {
        const next = channels.find(c => c.id !== channelId && !c.is_archived);
        setActiveChat(next || null);
      } else if (activeChat?.id === channelId) {
        setActiveChat({ ...activeChat, ...data });
      }
      toast.success(isArchived ? "Channel unarchived" : "Channel archived");
    } catch (error: any) {
      toast.error("Failed to archive channel: " + error.message);
    }
  };

  const handleNotificationChange = async (val: 'all' | 'mentions' | 'mute') => {
    if (!activeChat) return;
    try {
      const fn = (db.channels as any).setNotificationPref;
      if (typeof fn === 'function') await fn(activeChat.id, val);
      setChannelNotifications(prev => ({ ...prev, [activeChat.id]: val }));
      setChannels(prev => prev.map((c: any) => c.id === activeChat.id ? { ...c, channel_members: (c.channel_members || []).map((m: any) => m.user_id === currentUser?.id ? { ...m, notification_pref: val } : m) } : c));
      setActiveChat((prev: any) => prev ? { ...prev, channel_members: (prev.channel_members || []).map((m: any) => m.user_id === currentUser?.id ? { ...m, notification_pref: val } : m) } : prev);
      toast(`Notifications set to ${val === 'all' ? 'All Messages' : val === 'mentions' ? 'Mentions Only' : 'Muted'} for #${activeChat.name}`);
    } catch (e: any) {
      toast.error('Failed to save notification preference: ' + (e?.message || String(e)));
    }
  };

  const myPref = activeChat?.channel_members?.find((m: any) => m.user_id === currentUser?.id)?.notification_pref;
  const currentNotif = activeChat ? (channelNotifications[activeChat.id] || myPref || 'mentions') : 'mentions';
  const activeMessages = messages;

  const [newMessage, setNewMessage] = useState("");
  const [activeTab, setActiveTab] = useState<'chat' | 'tasks' | 'files' | 'reports'>('chat');
  useEffect(() => {
    if (activeTab === 'tasks' && activeWorkspace) {
      db.tasks.listWorkspaceTasks(activeWorkspace.id).then((t: any) => setWorkspaceTasks(t || [])).catch(console.error);
    }
  }, [activeTab, activeWorkspace]);
  const [attachments, setAttachments] = useState<{name: string, type: 'file' | 'image', url: string}[]>([]);
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const [editingMessage, setEditingMessage] = useState<any>(null);
  const [messageToDelete, setMessageToDelete] = useState<any>(null);
  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'paused' | 'preview'>('idle');
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeChat, activeMessages]);

  const handleSendMessage = async (content: string = newMessage, type: string = 'text', fileUrl?: string, replyContext?: any) => {
    if (!content.trim() && type === 'text' && attachments.length === 0) return;
    if (!activeChat || !currentUser) return;
    
    try {
      if (editingMessage) {
        const updated = await db.messages.update(editingMessage.id, { content });
        if (updated) mergeMessages([{ ...updated, profiles: { name: userProfile?.name || 'You' } }]);
        setEditingMessage(null);
      } else {
        const created = await db.messages.create({
          channel_id: activeChat.id,
          user_id: currentUser.id,
          content: content,
          message_type: type,
          file_url: fileUrl || (attachments.length > 0 ? attachments[0].url : null),
          file_name: attachments.length > 0 ? attachments[0].name : null,
          parent_id: replyContext?.id || replyingTo?.id || null
        });
        if (created) {
          const row = Array.isArray(created) ? created[0] : created;
          if (row) mergeMessages([{ ...row, profiles: row.profiles || { name: userProfile?.name || 'You' }, parent: row.parent || (replyingTo ? { content: replyingTo.content, profiles: { name: replyingTo.user } } : null) }]);
        }
      }
      
      if (type === 'text') {
        setNewMessage("");
        setAttachments([]);
        setReplyingTo(null);
      }
    } catch (error: any) {
      toast.error("Failed to send message: " + error.message);
    }
  };

  const handleDeleteMessage = async () => {
    if (!messageToDelete) return;
    try {
      await db.messages.delete(messageToDelete.id);
      setMessages(prev => prev.filter((x: any) => x.id !== messageToDelete.id));
      toast.success("Message deleted");
      setMessageToDelete(null);
    } catch (error: any) {
      toast.error("Failed to delete message: " + error.message);
    }
  };

  const handlePinMessage = async (msgId: string, isPinned: boolean) => {
    try {
      const updated = await db.messages.update(msgId, { is_pinned: !isPinned });
      setMessages(prev => prev.map((x: any) => x.id === msgId ? { ...x, is_pinned: !isPinned } : x));
      toast.success(isPinned ? "Message unpinned" : "Message pinned");
    } catch (error: any) {
      toast.error("Failed to pin message: " + error.message);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setAudioBlob(audioBlob);
      };

      mediaRecorder.start();
      setRecordingState('recording');
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      toast.error("Could not access microphone");
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      setRecordingState('paused');
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
      setRecordingState('recording');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    setRecordingState('preview');
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    setAudioBlob(null);
    setRecordingState('idle');
    setRecordingTime(0);
  };

  const sendRecording = async () => {
    if (!audioBlob) return;
    toast.info("Uploading voice note...");
    try {
      const filePath = `channel-files/${activeWorkspace!.id}/voice_${Date.now()}.webm`;
      const publicUrl = await uploadFile(filePath, audioBlob, { upsert: false, contentType: 'audio/webm' });
      await handleSendMessage(`Voice note (${formatTime(recordingTime)})`, 'audio', publicUrl);
      setRecordingState('idle');
      setRecordingTime(0);
      setAudioBlob(null);
      toast.success("Voice note sent");
    } catch (err: any) {
      console.error("Voice note upload error:", err);
      toast.error("Failed to upload voice note");
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const renderMessageContent = (text: string) => {
    const parts = text.split(/(@\w+|https?:\/\/[^\s]+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('@')) {
        return <span key={i} className="text-accent font-semibold bg-accent/10 px-1 rounded">{part}</span>;
      }
      if (part.match(/^https?:\/\/[^\s]+/)) {
        return <a key={i} href={part} target="_blank" rel="noreferrer" className="text-accent hover:underline">{part}</a>;
      }
      return part;
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'file' | 'image' = 'file') => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      toast.info(`Uploading ${files.length} file(s)...`);
      const newAttachments = [];
      for (const file of files) {
        const fileExt = file.name.split('.').pop();
        const filePath = `channel-files/${activeWorkspace!.id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
        const publicUrl = await uploadFile(filePath, file, { upsert: false });
        newAttachments.push({ name: file.name, type: type, url: publicUrl });
      }
      setAttachments(prev => [...prev, ...newAttachments]);
      toast.success("Files uploaded");
    } catch (error: any) {
      console.error('Channel file upload error:', error);
      toast.error("Upload failed: " + (error.message || "Unknown error"));
    }
  };

  const handleAddReaction = async (msgId: string, emoji: string) => {
    if (!currentUser) return;
    try {
      await db.messages.addReaction(msgId, emoji);
      if (activeChat) loadMessages(activeChat.id);
    } catch (error: any) {
      console.error("Failed to add reaction:", error);
    }
  };

  const emojis = ["👍", "❤️", "🔥", "🎉", "👏", "👀", "✅"];

  const getErrorTitle = () => {
    if (!dbError) return '';
    return 'Database Error';
  };

  const getErrorDescription = () => {
    if (!dbError) return '';
    return `${dbError.message} (Code: ${dbError.code})`;
  };

  return (
    <div className="h-full flex flex-col border border-border/50 rounded-2xl overflow-hidden bg-card shadow-sm">
      {/* DB Error Banner */}
      {dbError && (
        <div className="flex items-start gap-3 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 px-4 py-3 shrink-0">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">{getErrorTitle()}</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{getErrorDescription()}</p>
            <p className="text-xs text-amber-600 dark:text-amber-500 mt-1">
              Click <strong>Run SQL Fix ↗</strong> → it opens Supabase SQL Editor with the fix pre-filled → click <strong>Run</strong> → come back and click <strong>Refresh</strong>.
            </p>
            {dbError.code === 'PGRST205' && (
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-2 bg-amber-100 dark:bg-amber-900/50 p-2 rounded">
                <strong>Note:</strong> If you already ran the SQL migration and still see this error, Supabase is caching the old schema. The SQL fix has been updated to include <code>NOTIFY pgrst, 'reload schema';</code>. Please click Run SQL Fix and run it one more time to force the cache to clear.
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white border-0"
              onClick={openSQLFix}
            >
              Run SQL Fix ↗
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/30"
              onClick={() => { setDbError(null); loadChannels(); }}
            >
              Refresh
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-amber-600"
              onClick={() => setDbError(null)}
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-64 border-r border-border/50 bg-sidebar flex flex-col hidden md:flex">
          <div className="p-4 border-b border-border/50">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search channels..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 bg-background border-border/50 h-9 text-sm text-foreground rounded-xl" />
            </div>
          </div>

          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              <div>
                <div className="flex items-center justify-between mb-2 px-2">
                  <h3 className="text-[11px] font-[600] text-muted-foreground uppercase tracking-[0.08em]">Channels</h3>
                  <Popover open={isCreateChannelOpen} onOpenChange={setIsCreateChannelOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-5 w-5 text-muted-foreground hover:bg-black/5"><Plus className="w-3 h-3" /></Button>
                    </PopoverTrigger>
                    <PopoverContent side="right" align="start" className="w-64 p-4 rounded-xl">
                      <h4 className="font-semibold mb-3">Create Channel</h4>
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground">Channel Name</label>
                          <Input 
                            value={newChannelName}
                            onChange={e => setNewChannelName(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleCreateChannel()}
                            placeholder="e.g. marketing" 
                            className="h-8 text-sm"
                          />
                        </div>
                        <Button onClick={handleCreateChannel} className="w-full h-8 text-xs bg-primary text-white">Create</Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-0.5">
                  {loading && (
                    <div className="px-3 py-2 text-xs text-muted-foreground">Loading channels...</div>
                  )}
                  {!loading && channels.length === 0 && !dbError && (
                    <div className="px-3 py-4 text-center">
                      <p className="text-xs text-muted-foreground mb-2">No channels yet</p>
                      <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setIsCreateChannelOpen(true)}>
                        <Plus className="w-3 h-3 mr-1" /> Create Channel
                      </Button>
                    </div>
                  )}
                  {channels.filter((c: any) => !c.is_archived).filter((c: any) => !searchQuery.trim() || c.name.toLowerCase().includes(searchQuery.trim().toLowerCase())).map((channel) => {
                    const unread = activeChat?.id === channel.id ? 0 : (unreadCounts[channel.id] || 0);
                    return (
                    <button
                      key={channel.id}
                      onClick={() => { setActiveChat(channel); setUnreadCounts(prev => ({ ...prev, [channel.id]: 0 })); }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all text-sm text-left ${activeChat?.id === channel.id ? 'bg-accent/10 text-accent font-[600]' : 'text-muted-foreground font-[500] hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground'}`}
                    >
                      <span className="flex items-center">
                        <Hash className={`h-4 w-4 mr-2 ${activeChat?.id === channel.id ? 'text-accent' : 'text-muted-foreground'}`} />
                        <span className={unread > 0 ? 'font-bold text-foreground' : ''}>{channel.name}</span>
                      </span>
                      {unread > 0 && (
                        <Badge variant="default" className="h-5 min-w-5 px-1 flex items-center justify-center rounded-full text-[10px] bg-accent text-white border-0">{unread}</Badge>
                      )}
                    </button>
                    );
                  })}
                  {channels.some((c: any) => c.is_archived) && (
                    <div className="pt-3">
                      <p className="px-3 pb-1 text-[11px] font-[600] text-muted-foreground uppercase tracking-[0.08em]">Archived</p>
                      {channels.filter((c: any) => c.is_archived).filter((c: any) => !searchQuery.trim() || c.name.toLowerCase().includes(searchQuery.trim().toLowerCase())).map((channel: any) => (
                        <div key={channel.id} className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm text-muted-foreground">
                          <span className="flex items-center"><Hash className="h-4 w-4 mr-2" />{channel.name}</span>
                          <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => handleArchiveChannel(channel.id, true)}>Unarchive</Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </ScrollArea>
        </div>

        {/* Main Chat Area */}
        {activeChat ? (
          <div className="flex-1 flex flex-col bg-background">
            {/* Chat Header */}
            <div className="flex flex-col border-b border-border/50 bg-card">
              <div className="h-14 flex items-center justify-between px-6">
                <div className="flex items-center">
                  <Hash className="h-5 w-5 text-muted-foreground mr-2" />
                  <h2 className="font-[700] text-foreground text-lg">{activeChat.name} {activeChat.is_archived && <Badge variant="secondary" className="ml-2 text-xs">Archived</Badge>}</h2>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" className="text-primary hover:text-primary hover:bg-primary/10 rounded-xl" onClick={async () => {
                    try {
                      toast.info("Generating channel summary...");
                      const { generateAIResponse } = await import('@/lib/ai');
                      const messagesText = messages.slice(-50).map(m => `${m.user}: ${m.content}`).join('\n');
                      const res = await generateAIResponse(`Summarize these recent channel messages:\n\n${messagesText}`, activeWorkspace?.id || '');
                      toast(res, { duration: 15000 });
                    } catch(e: any) { toast.error(e.message); }
                  }}>
                    <Sparkles className="h-4 w-4" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary rounded-xl">
                        {currentNotif === 'mute' ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56 rounded-xl">
                      <DropdownMenuItem onClick={() => handleNotificationChange('all')} className="flex items-center justify-between">
                        <div className="flex items-center"><Bell className="h-4 w-4 mr-2 text-muted-foreground" /><span>All Messages</span></div>
                        {currentNotif === 'all' && <div className="h-2 w-2 rounded-full bg-primary" />}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleNotificationChange('mentions')} className="flex items-center justify-between">
                        <div className="flex items-center"><BellDot className="h-4 w-4 mr-2 text-muted-foreground" /><span>Mentions Only</span></div>
                        {currentNotif === 'mentions' && <div className="h-2 w-2 rounded-full bg-primary" />}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleNotificationChange('mute')} className="flex items-center justify-between">
                        <div className="flex items-center"><BellOff className="h-4 w-4 mr-2 text-muted-foreground" /><span>Mute Channel</span></div>
                        {currentNotif === 'mute' && <div className="h-2 w-2 rounded-full bg-primary" />}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary rounded-xl"><MoreHorizontal className="h-4 w-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48 rounded-xl">
                      <DropdownMenuItem onClick={() => { setRenameValue(activeChat.name); setRenameOpen(true); }}>
                        Rename Channel
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleArchiveChannel(activeChat.id, activeChat.is_archived)}>
                        {activeChat.is_archived ? "Unarchive Channel" : "Archive Channel"}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setChannelToDelete(activeChat)} className="text-destructive">
                        Delete Channel
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              <div className="flex items-center gap-6 px-6 h-10">
                <button onClick={() => setActiveTab('chat')} className={`text-sm font-semibold h-full ${activeTab === 'chat' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Chat</button>
                <button onClick={() => setActiveTab('tasks')} className={`text-sm font-semibold h-full ${activeTab === 'tasks' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Tasks</button>
                <button onClick={() => setActiveTab('files')} className={`text-sm font-semibold h-full ${activeTab === 'files' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Files</button>
                <button onClick={() => setActiveTab('reports')} className={`text-sm font-semibold h-full ${activeTab === 'reports' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Reports</button>
              </div>
            </div>

            {/* Tab Content */}
            {activeTab === 'chat' && (
              <>
                <div className="flex-1 p-6 overflow-y-auto space-y-6" ref={scrollRef}>
                  {activeMessages.length === 0 && (
                    <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
                      <div className="text-center">
                        <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-4">
                          <MessageSquare className="w-8 h-8" />
                        </div>
                        <p className="font-semibold text-foreground">No messages yet</p>
                        <p className="text-muted-foreground mt-1">Start the conversation in #{activeChat?.name}!</p>
                      </div>
                    </div>
                  )}
                  {activeMessages.map((msg) => (
                    <motion.div key={msg.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 30, duration: 0.25 }} className="flex gap-4 group relative items-start">
                      <Avatar className="h-10 w-10 shrink-0 shadow-sm mt-1">
                        {msg.isMe && userProfile?.avatarUrl ? (
                          <img src={userProfile.avatarUrl} alt="Avatar" className="w-full h-full object-cover rounded-full" />
                        ) : (
                          <AvatarFallback className={`${msg.isMe ? 'bg-primary/20 text-primary' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'} font-bold text-xs`}>{msg.isMe ? (userProfile?.name?.substring(0, 2).toUpperCase() || 'ME') : msg.avatar}</AvatarFallback>
                        )}
                      </Avatar>
                      <div className="flex flex-col items-start w-full max-w-[85%]">
                        <div className="flex items-baseline gap-2 mb-1 px-1">
                          <span className="font-[600] text-foreground text-sm">{msg.isMe ? userProfile?.name || 'You' : msg.user}</span>
                          <span className="text-[11px] text-muted-foreground">{msg.time}</span>
                        </div>
                        <div className={`p-3.5 rounded-2xl shadow-sm border ${msg.isMe ? 'bg-primary/5 dark:bg-primary/10 border-primary/20 text-foreground rounded-tl-sm' : 'bg-card border-border text-foreground rounded-tl-sm'}`}>
                          {msg.is_pinned && <div className="text-[10px] uppercase font-bold text-amber-500 mb-1 flex items-center gap-1"><Info className="w-3 h-3" /> Pinned</div>}
                          {msg.replyTo && (
                            <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg border-l-2 border-primary text-xs">
                              <span className="font-semibold">{msg.replyTo.user}:</span> <span className="text-muted-foreground">{msg.replyTo.content}</span>
                            </div>
                          )}
                          
                          {msg.attachments?.map((att: any, i: number) => (
                            <div key={i} className="mb-2">
                              {att.url.match(/\.(jpeg|jpg|gif|png)$/i) ? (
                                <img src={att.url} alt="attachment" className="max-w-xs rounded-lg border border-border/50" />
                              ) : (
                                <a href={att.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 p-2 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors">
                                  <FileText className="w-4 h-4 text-primary" />
                                  <span className="text-sm underline">{att.name}</span>
                                </a>
                              )}
                            </div>
                          ))}
                          
                          {msg.type === 'audio' ? (
                            <div className="flex items-center gap-3 w-48">
                              <audio src={msg.fileUrl} controls className="w-full h-8" />
                            </div>
                          ) : (
                            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{renderMessageContent(msg.content)}</p>
                          )}
                        </div>
                        
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1 px-1">
                            {Object.entries(
                              msg.reactions.reduce((acc: any, curr: any) => {
                                acc[curr.emoji] = (acc[curr.emoji] || 0) + 1;
                                return acc;
                              }, {})
                            ).map(([emoji, count]: any) => (
                              <button 
                                key={emoji}
                                onClick={() => handleAddReaction(msg.id, emoji)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/5 border border-border/50 hover:bg-primary/10 hover:border-primary/30 transition-colors text-xs"
                              >
                                <span>{emoji}</span>
                                <span className="text-muted-foreground">{count}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      
                      {/* Hover Actions */}
                      <div className="absolute right-0 top-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-card border border-border/50 rounded-xl shadow-sm p-1 z-10">
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Smile className="h-4 w-4" /></Button>
                          </PopoverTrigger>
                          <PopoverContent side="top" align="end" className="w-auto p-2 flex gap-1 rounded-xl">
                            {emojis.map(e => (
                              <button key={e} onClick={() => handleAddReaction(msg.id, e)} className="w-8 h-8 flex items-center justify-center hover:bg-muted rounded-lg text-lg transition-colors">{e}</button>
                            ))}
                          </PopoverContent>
                        </Popover>
                        <Button variant="ghost" size="icon" onClick={() => setReplyingTo(msg)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Reply className="h-4 w-4" /></Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="rounded-xl">
                            <DropdownMenuItem onClick={() => { copyToClipboard(`${window.location.origin}/channels?msg=${msg.id}`).then(() => toast.success("Link copied to clipboard")); }}>Copy Link</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handlePinMessage(msg.id, msg.is_pinned)}>
                              {msg.is_pinned ? "Unpin Message" : "Pin Message"}
                            </DropdownMenuItem>
                            {msg.isMe && msg.type === 'text' && (
                              <DropdownMenuItem onClick={() => {
                                setEditingMessage(msg);
                                setNewMessage(msg.content);
                              }}>
                                Edit
                              </DropdownMenuItem>
                            )}
                            {msg.isMe && <DropdownMenuItem onClick={() => setMessageToDelete(msg)} className="text-destructive">Delete</DropdownMenuItem>}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </motion.div>
                  ))}
                </div>

                <div className="p-4 bg-card border-t border-border/50">
                  {editingMessage ? (
                    <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg flex items-center justify-between border-l-4 border-primary">
                      <div className="flex flex-col text-sm overflow-hidden">
                        <span className="font-semibold text-primary">Editing message</span>
                        <span className="truncate text-muted-foreground">{editingMessage.content}</span>
                      </div>
                      <Button variant="ghost" size="icon" onClick={() => { setEditingMessage(null); setNewMessage(""); }} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                    </div>
                  ) : replyingTo ? (
                    <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg flex items-center justify-between border-l-4 border-primary">
                      <div className="flex flex-col text-sm overflow-hidden">
                        <span className="font-semibold text-primary">Replying to {replyingTo.user}</span>
                        <span className="truncate text-muted-foreground">{replyingTo.content}</span>
                      </div>
                      <Button variant="ghost" size="icon" onClick={() => setReplyingTo(null)} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                    </div>
                  ) : null}
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {attachments.map((att, i) => (
                        <div key={i} className="flex items-center gap-1 bg-muted rounded-lg px-2 py-1 text-xs">
                          <span>📎 {att.name}</span>
                          <button onClick={() => setAttachments(attachments.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive ml-1"><X className="w-3 h-3" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col bg-background border border-border/50 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary transition-all overflow-hidden">
                    {recordingState === 'idle' ? (
                      <Input 
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                        placeholder={`Message #${activeChat.name}...`}
                        className="w-full border-0 bg-transparent focus-visible:ring-0 shadow-none px-4 py-3 h-auto min-h-[44px] text-[15px] resize-none"
                      />
                    ) : (
                      <div className="flex-1 flex items-center justify-between px-4 h-12 bg-primary/5 border-b border-primary/10">
                        <div className="flex items-center gap-3">
                          <div className={`w-2 h-2 rounded-full ${recordingState === 'recording' ? 'bg-red-500 animate-pulse' : 'bg-amber-500'}`} />
                          <span className="text-sm font-medium text-primary">
                            {recordingState === 'recording' ? 'Recording...' : recordingState === 'paused' ? 'Paused' : 'Preview'} ({formatTime(recordingTime)})
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {recordingState === 'recording' ? (
                            <>
                              <Button variant="ghost" size="icon" onClick={pauseRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Pause className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" onClick={stopRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Square className="w-4 h-4" /></Button>
                            </>
                          ) : recordingState === 'paused' ? (
                            <>
                              <Button variant="ghost" size="icon" onClick={resumeRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Play className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" onClick={stopRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Square className="w-4 h-4" /></Button>
                            </>
                          ) : (
                            <>
                              <Button variant="ghost" size="icon" onClick={() => { cancelRecording(); startRecording(); }} className="h-8 w-8 text-primary hover:bg-primary/10"><Mic className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" onClick={() => {
                                if (!audioBlob) return;
                                if (isPlayingPreview && previewAudioRef.current) { previewAudioRef.current.pause(); setIsPlayingPreview(false); return; }
                                const url = URL.createObjectURL(audioBlob);
                                const audio = new Audio(url);
                                previewAudioRef.current = audio;
                                audio.onended = () => { setIsPlayingPreview(false); URL.revokeObjectURL(url); };
                                audio.play().then(() => setIsPlayingPreview(true)).catch(() => toast.error('Could not play voice note'));
                              }} className="h-8 w-8 text-primary hover:bg-primary/10">{isPlayingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</Button>
                            </>
                          )}
                          <Button variant="ghost" size="icon" onClick={cancelRecording} className="h-8 w-8 text-destructive hover:bg-destructive/10"><X className="w-4 h-4" /></Button>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between px-2 py-2 bg-card border-t border-border/50">
                      <div className="flex items-center gap-0.5">
                        {recordingState === 'idle' && (
                          <>
                            <input type="file" multiple ref={fileInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'file')} />
                            <input type="file" multiple accept="image/*" ref={imageInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'image')} />
                            
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="rounded-xl w-48 shadow-lg">
                                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                                  <FileText className="w-4 h-4 mr-2" /> Upload Document
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => imageInputRef.current?.click()}>
                                  <ImageIcon className="w-4 h-4 mr-2" /> Upload Image
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>

                            <Popover>
                              <PopoverTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
                                  <Smile className="h-4 w-4" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent side="top" align="start" className="w-64 p-2 grid grid-cols-5 gap-1 rounded-xl">
                                {emojis.map(e => (
                                  <button key={e} onClick={() => setNewMessage(prev => prev + e)} className="w-10 h-10 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xl transition-colors">
                                    {e}
                                  </button>
                                ))}
                              </PopoverContent>
                            </Popover>
                            
                            <Button variant="ghost" size="icon" onClick={() => { setRecordingState('recording'); setRecordingTime(0); }} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
                              <Mic className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                      
                      {recordingState === 'preview' ? (
                        <Button onClick={sendRecording} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4">
                          Send Voice Note <Send className="h-3 w-3 ml-2" />
                        </Button>
                      ) : (
                        <Button onClick={() => handleSendMessage()} disabled={!newMessage.trim() && attachments.length === 0} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4 disabled:opacity-50">
                          Send <Send className="h-3 w-3 ml-2" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'tasks' && (
              <div className="flex-1 p-6 overflow-y-auto bg-background">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-[700] text-foreground">Channel Tasks</h3>
                  <Button onClick={() => toast.info("Go to Tasks page to create tasks for this workspace")} className="bg-primary hover:bg-primary/90 text-white rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Create Task</Button>
                </div>
                {workspaceTasks.length === 0 ? (
                  <div className="p-12 text-center text-muted-foreground border border-dashed border-border/50 rounded-2xl">No tasks in this workspace yet.</div>
                ) : (
                  <div className="space-y-2">
                    {workspaceTasks.map((t: any) => (
                      <div key={t.id} className="flex items-center justify-between p-3 rounded-xl border border-border/50 bg-card">
                        <div><p className="text-sm font-medium text-foreground">{t.title}</p><p className="text-xs text-muted-foreground">{t.projects?.name || ''}{t.profiles?.name ? ` · ${t.profiles.name}` : ''}</p></div>
                        <Badge variant="secondary" className="text-xs">{t.status || 'To Do'}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'files' && (
              <div className="flex-1 p-6 overflow-y-auto bg-background">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-[700] text-foreground">Shared Files</h3>
                  <Button onClick={() => fileInputRef.current?.click()} className="bg-primary hover:bg-primary/90 text-white rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Upload File</Button>
                </div>
                {(() => {
                  const files = messages.flatMap((m: any) => (m.attachments || []).map((a: any) => ({ ...a, from: m.user, time: m.time })));
                  return files.length === 0 ? (
                    <div className="p-12 text-center text-muted-foreground border border-dashed border-border/50 rounded-2xl">No files shared in this channel yet. Use the + button in the chat to attach files.</div>
                  ) : (
                    <div className="space-y-2">
                      {files.map((f: any, i: number) => (
                        <a key={i} href={f.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-card hover:bg-muted/50 transition-colors">
                          <FileText className="w-4 h-4 text-primary" /><span className="text-sm font-medium text-foreground">{f.name}</span><span className="text-xs text-muted-foreground ml-auto">{f.from} · {f.time}</span>
                        </a>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeTab === 'reports' && (
              <div className="flex-1 p-6 overflow-y-auto bg-background">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-[700] text-foreground">Channel Reports</h3>
                </div>
                {(() => {
                  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
                  const thisWeek = messages.filter((m: any) => m.created_at && new Date(m.created_at).getTime() >= weekAgo).length;
                  const memberCount = activeChat?.channel_members?.length || 0;
                  const pinned = messages.filter((m: any) => m.is_pinned).length;
                  return (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{messages.length}</p><p className="text-xs text-muted-foreground mt-1">Total messages</p></div>
                      <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{memberCount}</p><p className="text-xs text-muted-foreground mt-1">Members</p></div>
                      <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{thisWeek}</p><p className="text-xs text-muted-foreground mt-1">Messages this week</p></div>
                      <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{pinned}</p><p className="text-xs text-muted-foreground mt-1">Pinned messages</p></div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground bg-background gap-4">
            <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
              <Hash className="w-8 h-8 text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="font-semibold text-foreground">No channel selected</p>
              <p className="text-sm mt-1">
                {channels.length === 0 && !loading && !dbError
                  ? "Create your first channel using the + button"
                  : "Select a channel from the sidebar to start messaging"
                }
              </p>
            </div>
            {channels.length === 0 && !loading && !dbError && (
              <Button variant="outline" onClick={() => setIsCreateChannelOpen(true)}>
                <Plus className="w-4 h-4 mr-2" /> Create First Channel
              </Button>
            )}
          </div>
        )}
      </div>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader><DialogTitle>Rename Channel</DialogTitle></DialogHeader>
          <div className="py-2">
            <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && renameValue.trim() && activeChat) { handleEditChannel(activeChat.id, renameValue); setRenameOpen(false); } }} placeholder="Channel name" className="h-9 text-sm" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button onClick={() => { if (renameValue.trim() && activeChat) { handleEditChannel(activeChat.id, renameValue); setRenameOpen(false); } }}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!channelToDelete} onOpenChange={(open) => !open && setChannelToDelete(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Channel</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete #{channelToDelete?.name}? All messages will be lost. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => channelToDelete && handleDeleteChannel(channelToDelete.id)} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!messageToDelete} onOpenChange={(open) => !open && setMessageToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Message</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this message? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteMessage} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

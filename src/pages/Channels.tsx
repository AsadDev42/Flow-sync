import { ComposerGif } from "@/components/chat/ComposerGif";
import { normalizeComposerGif } from "@/components/chat/composerGifFile";
import { ComposerMention } from "@/components/chat/ComposerMention";
import { composerMentionTargets } from "@/components/chat/composerMentionTargets";
import { ConversationPins } from "@/components/chat/ConversationPins";
import { MessageActionBar } from "@/components/chat/MessageActionBar";
import { useConversationComposer, type MediaSend } from "@/components/chat/useConversationComposer";
import { ChatCatchUp } from "@/components/chat/ChatCatchUp";
import { newReplyCount, newestReply } from "@/components/chat/followedThreads";
import { useFollowedThreads } from "@/components/chat/useFollowedThreads";
import { MessageReactionPicker, MessageReactionChips } from "@/components/chat/MessageReactions";
import { useMessageReactionActions } from "@/components/chat/useMessageReactionActions";
import { ChannelThreadDrawer } from "@/components/chat/ChannelThreadDrawer";
import { indexThreads, isThreadOnlyReply } from "@/components/chat/channelThread";
import { ChatFocus, ChatSidebarHeading, useChatLater } from "@/components/chat/ChatFocus";
import { canOpenSavedMessage } from "@/components/chat/openSavedMessage";
import { savedMessagePath, type SavedChatMessage } from "@/components/chat/later";
import { MessageTaskDialog } from "@/components/MessageTaskDialog";
import type { MessageTaskSource } from "@/components/messageTaskSource";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { appUrl } from "@/lib/appRouting";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowLeft, Hash, Paperclip, Search, Info, Send, Smile, Plus, MessageSquare, Bell, BellDot, BellOff, BellRing, X, Play, Square, Pause, Mic, FileText, Image as ImageIcon, Video as VideoIcon, MoreHorizontal, Reply, Sparkles } from "lucide-react";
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
import { backendMode, db as client } from "@/lib/backend";
import { copyToClipboard } from "@/lib/utils";
import { uploadFile } from "@/lib/storage";
import { messageAttachmentPath, uniqueFileName } from "@/lib/storagePaths";
import { useDisplayUrl } from "@/hooks/useDisplayUrl";


// ── Attachment media resolved through useDisplayUrl (Phase 4d) ─────────────
function ResolvedImage({ value, alt, className }: { value?: string | null; alt: string; className?: string }) {
  const url = useDisplayUrl(value);
  if (!url) return null;
  return <img src={url} alt={alt} className={className} />;
}
function ResolvedVideo({ value, className }: { value?: string | null; className?: string }) {
  const url = useDisplayUrl(value);
  if (!url) return null;
  return <video src={url} controls className={className} />;
}
function ResolvedAudio({ value, className }: { value?: string | null; className?: string }) {
  const url = useDisplayUrl(value);
  if (!url) return null;
  return <audio src={url} controls className={className} />;
}
function ResolvedAnchor({ value, className, children }: { value?: string | null; className?: string; children: React.ReactNode }) {
  const url = useDisplayUrl(value);
  return <a href={url || undefined} target="_blank" rel="noreferrer" className={className}>{children}</a>;
}

export default function Channels() {
  const { activeWorkspace, userProfile, teamMembers } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const channelParam = params.get("channel");
  const messageParam = params.get("msg");
  const threadLink = params.get("thread") === "1";
  const openedThreadLink = useRef<string | null>(null);
  const [showChannel, setShowChannel] = useState(!!channelParam);
  const activeChannelId = useRef<string | undefined>(undefined);
  const [channels, setChannels] = useState<any[]>([]);
  const [activeChat, setActiveChat] = useState<any>(null);
  activeChannelId.current = activeChat?.id;
  const currentWorkspaceId = useRef(activeWorkspace?.id);
  currentWorkspaceId.current = activeWorkspace?.id;
  const [messages, setMessages] = useState<any[]>([]);
  const [thread, setThread] = useState<{ workspaceId: string; channelId: string; rootId: string; focusedMessageId?: string } | null>(null);
  const threadRequest = useRef(0);
  const threadSending = useRef(false);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [newChannelName, setNewChannelName] = useState("");
  const [isCreateChannelOpen, setIsCreateChannelOpen] = useState(false);
  const [channelNotifications, setChannelNotifications] = useState<Record<string, string>>({});
  const [dbError, setDbError] = useState<{ code: string; message: string; type: 'missing_table' | 'rls' | 'other' } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [channelLimit, setChannelLimit] = useState(40);
  const [messageLimit, setMessageLimit] = useState(60);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState("");
  useEffect(() => setChannelLimit(40), [searchQuery, activeWorkspace?.id]);
  useEffect(() => {
    setMessageLimit(60);
    setMessageSearchOpen(false);
    setMessageSearch("");
  }, [activeChat?.id]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const navigate = useNavigate();
  const later = useChatLater(activeWorkspace?.id ?? "", currentUser?.id === userProfile?.id ? currentUser?.id ?? "" : "", "channel");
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
    filePath: m.file_path ?? null,
    parentId: m.parent_id ?? null,
    threadOnly: m.thread_only === true,
    replyTo: m.parent ? { user: m.parent.profiles?.name || 'Someone', content: m.parent.content || 'Attachment' } : null,
    attachments: m.file_url ? [{ name: m.file_name || 'Attachment', url: m.file_url, path: m.file_path ?? null }] : [],
    reactions: m.message_reactions || [],
    is_pinned: m.is_pinned
  });
  const mergeMessages = (incoming: any[]) => {
    setMessages(prev => {
      const map = new Map(prev.map((x: any) => [x.id, x]));
      for (const raw of incoming) {
        const f = raw && raw.content !== undefined && raw.user_id !== undefined && !raw.avatar ? formatMsg(raw) : raw;
        if (f && f.id) {
          const existing = map.get(f.id);
          // Message realtime/edit payloads lack embedded reactions.
          map.set(f.id, { ...existing, ...f, threadOnly: raw.thread_only ?? raw.threadOnly ?? existing?.threadOnly ?? false, reactions: raw.message_reactions ?? raw.reactions ?? existing?.reactions ?? [] });
        }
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
    if (!activeWorkspace?.id || !currentUser?.id) return;
    setChannels([]);
    setActiveChat(null);
    setMessages([]);
    loadChannels();
  }, [activeWorkspace?.id, currentUser?.id]);

  useEffect(() => {
    if (!channelParam) {
      setShowChannel(false);
      return;
    }
    const linked = channels.find((channel) => channel.id === channelParam && channel.workspace_id === activeWorkspace?.id && !channel.is_archived);
    if (!linked) {
      if (!loading && !dbError) {
        setActiveChat(null);
        setMessages([]);
        setShowChannel(false);
      }
      return;
    }
    if (linked.id !== activeChannelId.current) {
      setMessages([]);
      setActiveChat(linked);
    }
    setShowChannel(true);
  }, [channels, channelParam, activeWorkspace?.id, loading, dbError]);

  useEffect(() => {
    if (!channelParam || !messageParam) return;
    setActiveTab("chat");
    setMessageSearch("");
    setMessageSearchOpen(false);
    setShowChannel(true);
  }, [channelParam, messageParam]);

  useEffect(() => {
    if (activeChat) {
      loadMessages(activeChat.id);
      db.channels.updateLastRead(activeChat.id).catch(console.error);
      
      const subscription = client.channel(`public:messages:channel_id=eq.${activeChat.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChat.id}` }, (payload: any) => {
          if (activeChannelId.current !== activeChat.id) return;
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
    const workspaceId = activeWorkspace?.id;
    if (!workspaceId) return;
    setLoading(true);
    try {
      const { data, error } = await client.from('channels')
        .select('*, channel_members(user_id, notification_pref)')
        .eq('workspace_id', workspaceId);
      if (currentWorkspaceId.current !== workspaceId) return;
        
      if (error) {
        console.error("loadChannels error:", { code: error.code, message: error.message, details: error.details, hint: error.hint });
        
        setDbError({ code: error.code, message: error.message, type: 'other' });
        setLoading(false);
        return;
      }
      setDbError(null);
      
      const formattedChannels = (data || []).filter((channel: any) => !channel.is_direct);
      try {
        const fn = (db.channels as any).unreadCounts;
        if (typeof fn === 'function') {
          const counts = await fn(activeWorkspace!.id);
          if (counts) setUnreadCounts(counts);
        }
      } catch (e) { console.error('unreadCounts failed', e); }
      
      if (currentWorkspaceId.current !== workspaceId) return;
      setChannels(formattedChannels);
      setLoading(false);
    } catch (error: any) {
      console.error("Failed to load channels:", error);
      setLoading(false);
    }
  };

  const loadMessages = async (channelId: string) => {
    try {
      const data = await db.messages.list(channelId);
      if (activeChannelId.current !== channelId || !data) return;

      const formatted = data.map(formatMsg);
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
          description: null,
          is_private: false,
          is_direct: false,
        }])
        .select()
        .single();

      if (error) {
        console.error("Channel creation error:", error);
        toast.error(`Failed to create channel: ${error.message}`);
        return;
      }

      setChannels(prev => [...prev, result]);
      openChannel(result);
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

  const clearSelectedChannel = () => {
    activeChannelId.current = undefined;
    setActiveChat(null);
    setMessages([]);
    setShowChannel(false);
    setParams({}, { replace: true });
  };

  const handleDeleteChannel = async (channelId: string) => {
    try {
      const { error } = await client.from('channels').delete().eq('id', channelId);
      if (error) throw error;
      setChannels(prev => prev.filter(c => c.id !== channelId));
      if (activeChannelId.current === channelId) clearSelectedChannel();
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
      if (!isArchived && activeChannelId.current === channelId) clearSelectedChannel();
      toast.success(isArchived ? "Channel restored" : "Channel archived. You can restore it from Archived.");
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
  const reactionUser = currentUser?.id === userProfile?.id ? currentUser?.id : undefined;
  const follows = useFollowedThreads(activeWorkspace?.id, activeChat?.id, reactionUser);
  const activeMessages = messages;
  const threadIndex = useMemo(() => indexThreads(activeMessages), [activeMessages]);
  const activeThread = thread && thread.workspaceId === activeWorkspace?.id && thread.channelId === activeChat?.id && showChannel
    ? threadIndex.byId.get(thread.rootId) : null;
  const followedHere = Object.entries(follows.rows).map(([rootId, mark]) => {
    const root = threadIndex.byId.get(rootId);
    const replies = threadIndex.repliesByRoot.get(rootId) ?? [];
    return { rootId, root, unread: newReplyCount(replies, mark, reactionUser), newest: newestReply(replies).time };
  }).sort((a, b) => b.unread - a.unread || b.newest - a.newest);
  const followedUnread = followedHere.reduce((count, entry) => count + entry.unread, 0);
  const openRootId = activeThread?.id;
  const openNewest = newestReply(openRootId ? threadIndex.repliesByRoot.get(openRootId) ?? [] : []);
  const saveFollow = follows.save;
  useEffect(() => {
    if (openRootId) saveFollow(openRootId, { time: openNewest.time, id: openNewest.id });
  }, [openRootId, openNewest.time, openNewest.id, saveFollow]);

  useEffect(() => {
    threadRequest.current += 1;
    setThread(null);
  }, [activeChat?.id, activeWorkspace?.id, currentUser?.id, showChannel]);
  const feedMessages = useMemo(() => activeMessages.filter((message) => !isThreadOnlyReply(message)), [activeMessages]);
  const naturalStart = Math.max(0, feedMessages.length - messageLimit);
  const linkedIndex = messageParam ? feedMessages.findIndex((message) => message.id === messageParam) : -1;
  const viewingOlderLink = linkedIndex >= 0 && linkedIndex < naturalStart;
  const transcriptStart = viewingOlderLink ? Math.max(0, linkedIndex - 10) : naturalStart;
  const transcriptEnd = viewingOlderLink ? Math.min(feedMessages.length, transcriptStart + messageLimit) : feedMessages.length;
  const messageQuery = messageSearch.trim().toLowerCase();
  const messageMatches = useMemo(() => messageQuery
    ? activeMessages.filter((message) => String(message.content || "").toLowerCase().includes(messageQuery))
    : [], [activeMessages, messageQuery]);
  const shownMessages = messageQuery ? messageMatches.slice(-messageLimit) : feedMessages.slice(transcriptStart, transcriptEnd);

  const composerScope = activeChat?.id && currentUser?.id && activeWorkspace?.id &&
    activeChat.workspace_id === activeWorkspace.id && currentUser.id === userProfile?.id && !activeChat.is_archived
    ? { workspaceId: activeWorkspace.id, conversationId: activeChat.id, userId: currentUser.id } : undefined;
  const {
    newMessage, setNewMessage, attachments, setAttachments, replyingTo, setReplyingTo,
    editingMessage, setEditingMessage, send, sending, sendError, isCurrentScope,
  } = useConversationComposer(composerScope);
  const composerInputRef = useRef<HTMLInputElement>(null);
  const [invalidGif, setInvalidGif] = useState<{ workspaceId: string; channelId: string } | null>(null);
  const mentionWorkspace = composerScope?.workspaceId;
  const mentionActor = composerScope?.userId;
  const mentionTargets = useMemo(() => {
    if (!mentionWorkspace || !mentionActor) return [];
    const members = new Set<string>((activeChat.channel_members ?? [])
      .filter((row: { workspace_id?: string }) => row.workspace_id == null || row.workspace_id === mentionWorkspace)
      .map((row: { user_id: string }) => row.user_id));
    const isPublic = activeChat.is_private === false && (activeChat.is_direct === false || activeChat.is_direct == null);
    if (!isPublic && !members.has(mentionActor)) return [];
    return composerMentionTargets(teamMembers, mentionActor, isPublic ? undefined : members);
  }, [activeChat, mentionWorkspace, mentionActor, teamMembers]);
  const [activeTab, setActiveTab] = useState<'chat' | 'following' | 'tasks' | 'files' | 'pins' | 'reports'>('chat');
  useEffect(() => {
    if (activeTab === 'tasks' && activeWorkspace) {
      db.tasks.listWorkspaceTasks(activeWorkspace.id).then((t: any) => setWorkspaceTasks(t || [])).catch(console.error);
    }
  }, [activeTab, activeWorkspace]);
  const [taskSource, setTaskSource] = useState<MessageTaskSource | null>(null);
  const [messageToDelete, setMessageToDelete] = useState<any>(null);
  const [recordingState, setRecordingState] = useState<'idle' | 'starting' | 'recording' | 'paused' | 'preview'>('idle');
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingRequest = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const recordingIdentity = JSON.stringify([activeWorkspace?.id, activeChat?.id, currentUser?.id, userProfile?.id, showChannel, activeTab]);

  const disposeRecording = useCallback(() => {
    recordingRequest.current += 1;
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    recordingIntervalRef.current = null;
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach(track => track.stop());
    }
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  }, []);

  useEffect(() => {
    setRecordingState("idle");
    setRecordingTime(0);
    setAudioBlob(null);
    setIsPlayingPreview(false);
    return disposeRecording;
  }, [recordingIdentity, disposeRecording]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current && !messageQuery) {
      const target = activeChat?.id === channelParam && messageParam
        ? document.getElementById(`channel-message-${messageParam}`) : null;
      if (target) target.scrollIntoView({ block: "center" });
      else scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeChat, activeMessages, channelParam, messageParam, messageQuery, showChannel, activeTab]);

  const handleSendMessage = async (media?: MediaSend) => {
    if (!composerScope) return false;
    const { workspaceId, userId, conversationId } = composerScope;
    const inConversation = () => isCurrentScope() && activeChannelId.current === conversationId && currentWorkspaceId.current === workspaceId;
    if (!inConversation()) return false;
    return send(async (draft) => {
      if (!media && draft.editingMessage) {
        const updated = await db.messages.update(draft.editingMessage.id, { content: draft.newMessage });
        if (!updated) throw new Error("The message was not updated. Try again.");
        if (inConversation()) mergeMessages([{ ...updated, profiles: { name: userProfile?.name || 'You' } }]);
        return;
      }
      const uploaded = media ? await media.upload() : undefined;
      if (!inConversation()) throw new Error("The conversation changed. Open it again to send this message.");
      const attachment = media ? undefined : draft.attachments[0];
      const created = await db.messages.create({
        channel_id: conversationId,
        user_id: userId,
        content: media?.content ?? draft.newMessage,
        message_type: media?.type ?? 'text',
        file_url: uploaded?.url ?? attachment?.url ?? null,
        file_name: attachment?.name ?? null,
        file_path: uploaded?.path ?? attachment?.path ?? null,
        parent_id: draft.replyingTo?.id ?? null,
      });
      const row = Array.isArray(created) ? created[0] : created;
      if (!row) throw new Error("The message was not sent. Try again.");
      if (inConversation()) mergeMessages([{
        ...row,
        profiles: row.profiles || { name: userProfile?.name || 'You' },
        parent: row.parent || (draft.replyingTo
          ? { content: draft.replyingTo.content, profiles: { name: draft.replyingTo.user } }
          : null),
      }]);
    }, !!media);
  };

  const openThread = useCallback(async (messageId: string, focusMessage = false) => {
    const root = threadIndex.rootsById.get(messageId);
    const workspaceId = activeWorkspace?.id;
    const channelId = activeChat?.id;
    const userId = currentUser?.id;
    if (!root || !workspaceId || !channelId || !userId || userProfile?.id !== userId) return;
    const request = ++threadRequest.current;
    const allowed = await canOpenSavedMessage(workspaceId, userId, "channel", { conversationId: channelId, messageId: root.id });
    if (request !== threadRequest.current || currentWorkspaceId.current !== workspaceId || activeChannelId.current !== channelId) return;
    if (!allowed) {
      toast.error("This thread is no longer available to you.");
      return;
    }
    setThread({ workspaceId, channelId, rootId: root.id, focusedMessageId: focusMessage ? messageId : undefined });
  }, [activeWorkspace?.id, activeChat?.id, currentUser?.id, userProfile?.id, threadIndex]);

  useEffect(() => {
    if (!channelParam || !messageParam) {
      openedThreadLink.current = null;
      return;
    }
    if (activeChat?.id !== channelParam || !showChannel || !reactionUser) return;
    const target = threadIndex.byId.get(messageParam);
    if (!target || (!threadLink && !isThreadOnlyReply(target))) return;
    const link = JSON.stringify([activeWorkspace?.id, channelParam, messageParam]);
    if (openedThreadLink.current === link) return;
    openedThreadLink.current = link;
    void openThread(messageParam, true);
  }, [activeChat?.id, activeWorkspace?.id, channelParam, messageParam, openThread, reactionUser, showChannel, threadIndex, threadLink]);

  const sendThreadReply = async (content: string, broadcast: boolean) => {
    if (threadSending.current || !thread || !activeThread || !currentUser?.id || userProfile?.id !== currentUser.id) return false;
    const { workspaceId, channelId, rootId } = thread;
    const userId = currentUser.id;
    const request = threadRequest.current;
    threadSending.current = true;
    try {
      const allowed = await canOpenSavedMessage(workspaceId, userId, "channel", { conversationId: channelId, messageId: rootId });
      if (request !== threadRequest.current || workspaceId !== currentWorkspaceId.current || channelId !== activeChannelId.current) return false;
      if (!allowed) {
        setThread(null);
        toast.error("This thread is no longer available to you.");
        return false;
      }
      const row = await db.messages.create({
        channel_id: channelId, user_id: userId, content, message_type: "text", parent_id: rootId,
        ...(backendMode === "local" && !broadcast ? { thread_only: true } : {}),
      });
      if (!row?.id) throw new Error("Missing reply");
      if (workspaceId === currentWorkspaceId.current && channelId === activeChannelId.current) {
        mergeMessages([{ ...row, profiles: { name: userProfile?.name || "You" }, parent: { content: activeThread.content, profiles: { name: activeThread.user } } }]);
      }
      return true;
    } catch {
      toast.error("Couldn’t send the reply. Try again.");
      return false;
    } finally {
      threadSending.current = false;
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
    if (!composerScope || mediaRecorderRef.current) return;
    const request = ++recordingRequest.current;
    const { workspaceId, conversationId } = composerScope;
    setRecordingState("starting");
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Audio capture unsupported");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (request !== recordingRequest.current || !isCurrentScope()
        || currentWorkspaceId.current !== workspaceId || activeChannelId.current !== conversationId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        if (mediaRecorderRef.current !== recorder) return;
        mediaRecorderRef.current = null;
        recorder.stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "audio/webm" });
        if (!blob.size) {
          toast.error("No audio was captured. Try again.");
          setRecordingState("idle");
          return;
        }
        setAudioBlob(blob);
        setRecordingState("preview");
      };
      recorder.start();
      setRecordingState("recording");
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (request !== recordingRequest.current) return;
      mediaRecorderRef.current = null;
      setRecordingState("idle");
      toast.error("Could not access microphone. Check your browser permissions and try again.");
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current?.state !== "recording") return;
    mediaRecorderRef.current.pause();
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    setRecordingState("paused");
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current?.state !== "paused") return;
    mediaRecorderRef.current.resume();
    recordingIntervalRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    setRecordingState("recording");
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    recordingIntervalRef.current = null;
    recorder.stop();
  };

  const cancelRecording = () => {
    disposeRecording();
    setAudioBlob(null);
    setRecordingState("idle");
    setRecordingTime(0);
    setIsPlayingPreview(false);
  };

  const playRecordingPreview = async () => {
    if (!audioBlob) return;
    if (previewAudioRef.current && !previewAudioRef.current.paused) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
      return;
    }
    if (!previewAudioRef.current) {
      const url = URL.createObjectURL(audioBlob);
      previewUrlRef.current = url;
      previewAudioRef.current = new Audio(url);
      previewAudioRef.current.onended = () => setIsPlayingPreview(false);
    }
    const preview = previewAudioRef.current;
    try {
      await preview.play();
      if (previewAudioRef.current === preview) setIsPlayingPreview(true);
    } catch {
      if (previewAudioRef.current === preview) toast.error("Could not play voice note.");
    }
  };

  const sendRecording = async () => {
    if (!audioBlob || !composerScope) return;
    const { workspaceId, conversationId } = composerScope;
    const extension = audioBlob.type.includes("mp4") ? "m4a" : audioBlob.type.includes("ogg") ? "ogg" : "webm";
    const request = recordingRequest.current;
    if (await handleSendMessage({
      type: 'audio',
      content: `Voice note (${formatTime(recordingTime)})`,
      upload: () => uploadFile(messageAttachmentPath(workspaceId, conversationId, uniqueFileName(`voice.${extension}`)),
        audioBlob, { upsert: false, contentType: audioBlob.type.split(";")[0] }),
    }) && request === recordingRequest.current) {
      cancelRecording();
      toast.success("Voice note sent");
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
        return <span key={i} className="text-primary font-semibold bg-primary/10 px-1 rounded">{part}</span>;
      }
      if (part.match(/^https?:\/\/[^\s]+/)) {
        return <a key={i} href={part} target="_blank" rel="noreferrer" className="fs-link hover:underline">{part}</a>;
      }
      return part;
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'file' | 'image' = 'file', gifOnly = false) => {
    const files = Array.from(e.target.files || []);
    const channelId = activeChat?.id;
    const workspaceId = activeWorkspace?.id;
    e.target.value = "";
    if (!files.length || !channelId || !workspaceId) return;
    if (gifOnly) setInvalidGif(null);
    if (files.length > 1 || attachments.length > 0) {
      toast.info("One attachment per message. Send or remove your current attachment first.");
      return;
    }

    try {
      const gif = gifOnly ? await normalizeComposerGif(files[0]) : null;
      if (gifOnly && !gif) {
        setInvalidGif({ workspaceId, channelId });
        return;
      }
      toast.info(`Uploading ${files.length} file(s)...`);
      const newAttachments = [];
      for (const file of gif ? [gif] : files) {
        const filePath = messageAttachmentPath(workspaceId, channelId, uniqueFileName(file.name));
        const { path, url } = await uploadFile(filePath, file, { upsert: false });
        newAttachments.push({ name: file.name, type: type, url, path });
      }
      // The attachment belongs to the draft that started the upload,
      // even if another conversation is shown by the time it finishes.
      setAttachments((previous) => previous.length ? previous : newAttachments);
      if (activeChannelId.current === channelId && currentWorkspaceId.current === workspaceId) {
        setActiveTab("chat");
        toast.success("Files attached. Send your message to share them.");
      }
    } catch (error: any) {
      console.error('Channel file upload error:', error);
      toast.error("Upload failed: " + (error.message || "Unknown error"));
    }
  };

  const reactionActions = useMessageReactionActions({
    workspaceId: activeWorkspace?.id,
    channelId: activeChat?.id,
    userId: reactionUser,
  }, (id, emoji, userId, row) => {
    setMessages((previous) => previous.map((message) => message.id === id ? {
      ...message,
      reactions: [...(message.reactions ?? []).filter((item: { emoji: string; user_id: string }) => item.emoji !== emoji || item.user_id !== userId),
        ...(row ? [row] : [])],
    } : message));
  });
  const reactionProps = (message: { id: string; reactions?: { emoji: string; user_id: string }[] }) => ({
    reactions: message.reactions ?? [],
    userId: reactionUser,
    pending: reactionActions.pending(message.id),
    onChange: (emoji: string, enabled: boolean) => reactionActions.change(message.id, emoji, enabled),
  });

  const emojis = ["👍", "❤️", "🔥", "🎉", "👏", "👀", "✅"];
  const openChannel = (channel: any) => {
    if (!channel?.id) return false;
    if (activeChat?.id !== channel.id) {
      if (recordingState !== "idle") {
        toast.info("Finish or cancel your recording before switching channels.");
        return false;
      }
      activeChannelId.current = channel.id;
      setActiveChat(channel);
      setMessages([]);
      setMessageSearch("");
      setMessageSearchOpen(false);
    }
    setActiveTab("chat");
    setShowChannel(true);
    setUnreadCounts((prev) => ({ ...prev, [channel.id]: 0 }));
    setParams({ channel: channel.id });
    return true;
  };

  const isUnreadChannel = (channel: any) => !channel.is_archived && channel.id !== activeChat?.id && (unreadCounts[channel.id] || 0) > 0;
  const visibleChannels = channels.filter((channel) => !channel.is_archived &&
    (!unreadOnly || isUnreadChannel(channel)) && channel.name.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const openSaved = async (row: SavedChatMessage) => {
    const workspaceId = activeWorkspace?.id;
    if (recordingState !== "idle") {
      toast.info("Finish or cancel your recording before opening a saved message.");
      return false;
    }
    if (!workspaceId || !await canOpenSavedMessage(workspaceId, currentUser?.id, row.kind, row)) {
      toast.error("This saved message is no longer available to you.");
      return false;
    }
    if (currentWorkspaceId.current !== workspaceId) return false;
    if (row.kind !== "channel") {
      navigate(savedMessagePath(row));
      return true;
    }
    const channel = channels.find((item) => item.id === row.conversationId && !item.is_archived);
    if (!channel) {
      toast.error("This saved message is no longer available to you.");
      return false;
    }
    if (!openChannel(channel)) return false;
    setMessageSearch("");
    setMessageSearchOpen(false);
    setParams({ channel: row.conversationId, msg: row.messageId });
    return true;
  };

  const closeThread = () => {
    threadRequest.current += 1;
    setThread(null);
    if (thread?.focusedMessageId === messageParam && channelParam === activeChat?.id) {
      openedThreadLink.current = null;
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("msg");
        next.delete("thread");
        return next;
      }, { replace: true });
    }
  };
  const renderMessageActions = (msg: any, inThread = false) => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button aria-label={inThread ? "Thread reply actions" : "Message actions"} variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><MoreHorizontal className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={inThread ? "pointer-events-auto z-[60] rounded-xl" : "rounded-xl"}>
        {!inThread && <DropdownMenuItem onSelect={() => void openThread(msg.id, isThreadOnlyReply(msg))}>Reply in thread</DropdownMenuItem>}
        <DropdownMenuItem onClick={() => { copyToClipboard(appUrl(`/channels?${new URLSearchParams({ channel: activeChat.id, msg: msg.id, ...(inThread ? { thread: "1" } : {}) })}`)).then(() => toast.success("Link copied to clipboard"), () => toast.error("Couldn’t copy this link.")); }}>Copy Link</DropdownMenuItem>
        {currentUser?.id && currentUser.id === userProfile?.id && <DropdownMenuItem onSelect={() => later.toggle({ conversationId: activeChat.id, messageId: msg.id })}>
          {later.has({ conversationId: activeChat.id, messageId: msg.id }) ? "Remove from Later" : "Save for later"}
        </DropdownMenuItem>}
        {activeWorkspace?.id && <DropdownMenuItem onSelect={() => {
          if (inThread) closeThread();
          setTaskSource({ workspaceId: activeWorkspace.id, conversationId: activeChat.id, messageId: msg.id, kind: "channel", scope: activeChat.is_private === false && activeChat.is_direct === false ? "shared" : "personal" });
        }}>Create task</DropdownMenuItem>}
        {(backendMode === "local" || msg.isMe) && <DropdownMenuItem onClick={() => handlePinMessage(msg.id, msg.is_pinned)}>
          {msg.is_pinned ? "Unpin Message" : "Pin Message"}
        </DropdownMenuItem>}
        {msg.isMe && msg.type === 'text' && (
          <DropdownMenuItem onClick={() => {
            if (inThread) { closeThread(); setActiveTab("chat"); }
            setEditingMessage(msg);
            setNewMessage(msg.content);
          }}>
            Edit
          </DropdownMenuItem>
        )}
        {msg.isMe && <DropdownMenuItem onClick={() => { if (inThread) closeThread(); setMessageToDelete(msg); }} className="text-destructive">Delete</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const missingChannel = Boolean(channelParam && !loading && !dbError &&
    !channels.some(channel => channel.id === channelParam && channel.workspace_id === activeWorkspace?.id && !channel.is_archived));

  return (
    <div className="chat-layout flex h-full min-h-[430px] min-w-0 flex-col overflow-hidden rounded-2xl border border-border/50 bg-card" data-chat-view={showChannel && activeChat ? "conversation" : "list"}>
      <input type="file" multiple ref={fileInputRef} className="hidden" onChange={(event) => handleFileUpload(event, "file")} />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside aria-label="Channel list" className="chat-list flex min-w-0 flex-1 flex-col border-border/50 bg-sidebar">
          <div className="shrink-0 space-y-3 border-b border-border/50 px-3 py-3 sm:px-4">
            <ChatSidebarHeading title="Channels" to="/messages" label="Direct messages" />
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search channels..." aria-label="Find a channel" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 bg-background border-input dark:border-border/50 h-9 text-sm text-foreground rounded-xl" />
            </div>
            {missingChannel && <div className="space-y-1 rounded-lg border border-border bg-card p-2 text-sm">
              <p role="status">This channel isn’t available in this workspace.</p>
              <Button type="button" variant="ghost" size="sm" onClick={clearSelectedChannel}>Back to channel list</Button>
            </div>}
            <ChatFocus unreadOnly={unreadOnly} onFilter={(value) => { setUnreadOnly(value); setChannelLimit(40); }} unread={channels.filter(isUnreadChannel).length} later={later} openMessage={openSaved} />
          </div>

          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              <div>
                <div className="flex items-center justify-between mb-2 px-2">
                  <h3 className="text-[11px] font-[600] text-muted-foreground uppercase tracking-[0.08em]">Channels</h3>
                  <Popover open={isCreateChannelOpen} onOpenChange={setIsCreateChannelOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="New channel" className="h-9 w-9 rounded-full text-muted-foreground"><Plus className="h-4 w-4" /></Button>
                    </PopoverTrigger>
                    <PopoverContent side="bottom" align="end" className="w-64 p-4 rounded-xl">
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
                        <Button onClick={handleCreateChannel} className="w-full h-8 text-xs bg-primary text-primary-foreground">Create</Button>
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
                  {!loading && (!!searchQuery.trim() || unreadOnly) && !visibleChannels.length && <p className="px-3 py-2 text-sm text-muted-foreground">{searchQuery.trim() ? "No matching channels." : "You’re caught up on channels."}</p>}
                  {visibleChannels.slice(0, channelLimit).map((channel) => {
                    const unread = activeChat?.id === channel.id ? 0 : (unreadCounts[channel.id] || 0);
                    return (
                    <button
                      key={channel.id}
                      aria-current={activeChat?.id === channel.id ? "true" : undefined}
                      onClick={() => openChannel(channel)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all text-sm text-left ${activeChat?.id === channel.id ? 'bg-accent text-accent-foreground font-[600]' : 'text-muted-foreground font-[500] hover:bg-accent hover:text-foreground'}`}
                    >
                      <span className="flex items-center">
                        <Hash className={`h-4 w-4 mr-2 ${activeChat?.id === channel.id ? 'text-primary' : 'text-muted-foreground'}`} />
                        <span className={unread > 0 ? 'font-bold text-foreground' : ''}>{channel.name}</span>
                      </span>
                      {unread > 0 && (
                        <Badge variant="default" className="h-5 min-w-5 px-1 flex items-center justify-center rounded-full text-[10px] bg-primary text-primary-foreground border-0">{unread}</Badge>
                      )}
                    </button>
                    );
                  })}
                  {visibleChannels.length > channelLimit && <Button variant="ghost" className="w-full rounded-lg" onClick={() => setChannelLimit((limit) => limit + 40)}>Show more channels ({visibleChannels.length - channelLimit})</Button>}
                  {!unreadOnly && channels.some((c: any) => c.is_archived) && (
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
        </aside>

        {activeChat ? (
          <div className="chat-pane flex min-w-0 flex-1 flex-col bg-background">
            {/* Chat Header */}
            <div className="flex flex-col border-b border-border/50 bg-card">
              <div className="h-14 flex items-center justify-between gap-2 px-2 sm:px-5">
                <div className="min-w-0 flex items-center gap-1">
                  <Button aria-label="Back to channels" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full chat-single-only" onClick={() => { setShowChannel(false); setParams({}); }}><ArrowLeft className="h-4 w-4" /></Button>
                  <Hash className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
                  <h2 className="truncate font-bold text-foreground text-base sm:text-lg">{activeChat.name} {activeChat.is_archived && <Badge variant="secondary" className="ml-2 text-xs">Archived</Badge>}</h2>
                </div>
                <div className="flex items-center gap-1">
                  <div className="chat-single-only"><ChatCatchUp /></div>
                  <Button variant="ghost" size="icon" aria-label="Search this channel" aria-pressed={messageSearchOpen} className="rounded-xl" onClick={() => {
                    setActiveTab("chat");
                    if (messageSearchOpen) setMessageSearch("");
                    setMessageSearchOpen(!messageSearchOpen);
                  }}><Search className="h-4 w-4" /></Button>
                  {backendMode !== "local" && <Button variant="ghost" size="icon" aria-label="Summarize channel" className="text-primary hover:text-primary hover:bg-primary/10 rounded-xl" onClick={async () => {
                    try {
                      toast.info("Generating channel summary...");
                      const { generateAIResponse } = await import('@/lib/ai');
                      const messagesText = messages.slice(-50).map(m => `${m.user}: ${m.content}`).join('\n');
                      const res = await generateAIResponse(`Summarize these recent channel messages:\n\n${messagesText}`, activeWorkspace?.id || '');
                      toast(res, { duration: 15000 });
                    } catch(e: any) { toast.error(e.message); }
                  }}>
                    <Sparkles className="h-4 w-4" />
                  </Button>}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="Channel notifications" className="text-muted-foreground hover:text-primary rounded-xl">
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
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="Channel options" className="text-muted-foreground hover:text-primary rounded-xl"><MoreHorizontal className="h-4 w-4" /></Button>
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
              {messageSearchOpen && <div className="space-y-1 px-3 pb-2 sm:px-5">
                <Input autoFocus aria-label="Search channel messages" placeholder="Find text in this channel" value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} />
                {messageQuery && <p className="text-xs text-muted-foreground" aria-live="polite">{messageMatches.length} matching {messageMatches.length === 1 ? "message" : "messages"}</p>}
              </div>}
              <div className="flex h-10 items-center gap-4 overflow-x-auto px-3 sm:gap-6 sm:px-5">
                <button onClick={() => setActiveTab('chat')} className={`text-sm font-semibold h-full ${activeTab === 'chat' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Chat</button>
                {follows.enabled && <button onClick={() => setActiveTab("following")} aria-pressed={activeTab === "following"} className={`h-full shrink-0 whitespace-nowrap text-sm font-semibold ${activeTab === "following" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                  Following{followedUnread > 0 && <span className="ml-1 rounded-full bg-primary/10 px-1.5 text-xs text-primary">{followedUnread} new</span>}
                </button>}
                <button onClick={() => setActiveTab('tasks')} className={`text-sm font-semibold h-full ${activeTab === 'tasks' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Tasks</button>
                <button onClick={() => setActiveTab('files')} className={`text-sm font-semibold h-full ${activeTab === 'files' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Files</button>
                <button type="button" aria-pressed={activeTab === "pins"} onClick={() => setActiveTab("pins")} className={`h-full shrink-0 whitespace-nowrap text-sm font-semibold ${activeTab === "pins" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground"}`}>Pins</button>
                <button onClick={() => setActiveTab('reports')} className={`text-sm font-semibold h-full ${activeTab === 'reports' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Reports</button>
              </div>
            </div>

            {/* Tab Content */}
            {activeTab === 'chat' && (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto space-y-4 p-3 sm:p-5" ref={scrollRef}>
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
                  {(!messageQuery && (transcriptStart > 0 || viewingOlderLink)) && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {!viewingOlderLink && transcriptStart > 0 && <Button variant="outline" size="sm" onClick={() => setMessageLimit((limit) => limit + 60)}>Show earlier messages</Button>}
                      {viewingOlderLink && <Button variant="outline" size="sm" onClick={() => setParams({ channel: activeChat.id })}>Jump to newest messages</Button>}
                    </div>
                  )}
                  {messageQuery && messageMatches.length > messageLimit && <Button variant="outline" size="sm" onClick={() => setMessageLimit((limit) => limit + 60)}>Show more matches</Button>}
                  {messageQuery && !shownMessages.length && <p className="p-4 text-sm text-muted-foreground">No matching messages in this channel.</p>}
                  {shownMessages.map((msg) => (
                    <motion.div key={msg.id} id={`channel-message-${msg.id}`} data-linked-message={channelParam === activeChat.id && messageParam === msg.id ? "true" : undefined} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 30, duration: 0.25 }} className="group relative flex items-start gap-4 rounded-lg data-[linked-message=true]:ring-2 data-[linked-message=true]:ring-primary/70">
                      <Avatar className="h-10 w-10 shrink-0 shadow-sm mt-1">
                        {msg.isMe && userProfile?.avatarUrl ? (
                          <img src={userProfile.avatarUrl} alt="Avatar" className="w-full h-full object-cover rounded-full" />
                        ) : (
                          <AvatarFallback className={`${msg.isMe ? 'bg-primary/20 text-primary' : 'bg-secondary text-secondary-foreground'} font-bold text-xs`}>{msg.isMe ? (userProfile?.name?.substring(0, 2).toUpperCase() || 'ME') : msg.avatar}</AvatarFallback>
                        )}
                      </Avatar>
                      <div className="flex w-fit min-w-0 max-w-full flex-col items-start sm:max-w-[85%]">
                        <div className="mb-1 flex min-h-9 w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 px-1">
                            <span className="font-[600] text-foreground text-sm break-words [overflow-wrap:anywhere]">{msg.isMe ? userProfile?.name || 'You' : msg.user}</span>
                            <span className="text-xs dark:text-[11px] text-muted-foreground">{msg.time}</span>
                          </div>
                          <MessageActionBar>
                            <MessageReactionPicker {...reactionProps(msg)} />
                            <Button aria-label="Reply in channel" variant="ghost" size="icon" onClick={() => setReplyingTo(msg)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Reply className="h-4 w-4" /></Button>
                            {renderMessageActions(msg)}
                          </MessageActionBar>
                        </div>
                        <div data-message-bubble className={`max-w-full w-full p-3.5 rounded-2xl shadow-sm border [overflow-wrap:anywhere] ${msg.isMe ? 'bg-primary/5 dark:bg-primary/10 border-primary/20 text-foreground rounded-tl-sm' : 'bg-card border-border text-foreground rounded-tl-sm'}`}>
                          {msg.is_pinned && <div className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-500 mb-1 flex items-center gap-1"><Info className="w-3 h-3" /> Pinned</div>}
                          {msg.replyTo && (
                            <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg border-l-2 border-primary text-xs">
                              <span className="font-semibold">{msg.replyTo.user}:</span> <span className="text-muted-foreground">{msg.replyTo.content}</span>
                            </div>
                          )}
                          
                          {msg.attachments?.map((att: any, i: number) => (
                            <div key={i} className="mb-2">
                              {/\.(jpeg|jpg|gif|png|webp)$/i.test(att.name || '') ? (
                                <ResolvedImage value={att.path ?? att.url} alt="attachment" className="max-w-xs rounded-lg border border-border/50" />
                              ) : (
                                <ResolvedAnchor value={att.path ?? att.url} className="flex items-center gap-2 p-2 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors">
                                  <FileText className="w-4 h-4 text-primary" />
                                  <span className="text-sm underline">{att.name}</span>
                                </ResolvedAnchor>
                              )}
                            </div>
                          ))}
                          
                          {msg.type === 'audio' ? (
                            <div className="flex items-center gap-3 w-48">
                              <ResolvedAudio value={msg.filePath ?? msg.fileUrl} className="w-full h-8" />
                            </div>
                          ) : (
                            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{renderMessageContent(msg.content)}</p>
                          )}
                        </div>
                        
                        {messageQuery && isThreadOnlyReply(msg) && (
                          <Button variant="ghost" size="sm" className="mt-1 h-9 rounded-full text-primary" onClick={() => void openThread(msg.id, true)}>
                            <MessageSquare aria-hidden="true" className="size-4" /> Open thread reply
                          </Button>
                        )}
                        {threadIndex.repliesByRoot.has(msg.id) && (
                          <Button variant="ghost" size="sm" className="mt-1 h-9 rounded-full text-primary" onClick={() => void openThread(msg.id)}>
                            <MessageSquare aria-hidden="true" className="size-4" />
                            {threadIndex.repliesByRoot.get(msg.id)?.length === 1 ? "1 reply" : `${threadIndex.repliesByRoot.get(msg.id)?.length} replies`}
                          </Button>
                        )}
                        <MessageReactionChips {...reactionProps(msg)} />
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
                          <button type="button" aria-label={`Remove attachment ${att.name}`} onClick={() => setAttachments(current => current.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive ml-1"><X className="w-3 h-3" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  {sendError && <p role="alert" className="mb-2 text-sm text-destructive dark:text-destructive-foreground">{sendError}</p>}
                  {invalidGif && invalidGif.workspaceId === composerScope?.workspaceId && invalidGif.channelId === composerScope?.conversationId &&
                    <p role="alert" className="mb-2 text-sm text-destructive dark:text-destructive-foreground">Choose a valid .gif image.</p>}
                  <div className="flex flex-col bg-background border border-input dark:border-border/50 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-ring dark:focus-within:ring-primary/20 focus-within:border-primary dark:focus-within:border-primary transition-all overflow-hidden">
                    {recordingState === 'idle' ? (
                      <Input 
                        ref={composerInputRef}
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void handleSendMessage();
                          }
                        }}
                        aria-label="Channel message" placeholder={`Message #${activeChat.name}...`}
                        className="w-full border-0 bg-transparent focus-visible:ring-0 shadow-none px-4 py-3 h-auto min-h-[44px] text-[15px] resize-none"
                      />
                    ) : (
                      <div className="flex-1 flex items-center justify-between px-4 h-12 bg-primary/5 border-b border-primary/10">
                        <div className="flex items-center gap-3">
                          <div className={`w-2 h-2 rounded-full ${recordingState === 'recording' ? 'bg-red-500 animate-pulse' : 'bg-amber-500'}`} />
                          <span className="text-sm font-medium text-primary">
                            {recordingState === 'starting' ? 'Waiting for microphone…' : `${recordingState === 'recording' ? 'Recording...' : recordingState === 'paused' ? 'Paused' : 'Preview'} (${formatTime(recordingTime)})`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {recordingState === 'recording' ? (
                            <>
                              <Button variant="ghost" size="icon" aria-label="Pause recording" onClick={pauseRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Pause className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" aria-label="Stop recording" onClick={stopRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Square className="w-4 h-4" /></Button>
                            </>
                          ) : recordingState === 'paused' ? (
                            <>
                              <Button variant="ghost" size="icon" aria-label="Resume recording" onClick={resumeRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Play className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" aria-label="Stop recording" onClick={stopRecording} className="h-8 w-8 text-primary hover:bg-primary/10"><Square className="w-4 h-4" /></Button>
                            </>
                          ) : recordingState === 'preview' ? (
                            <>
                              <Button variant="ghost" size="icon" aria-label="Record again" onClick={() => { cancelRecording(); void startRecording(); }} className="h-8 w-8 text-primary hover:bg-primary/10"><Mic className="w-4 h-4" /></Button>
                              <Button variant="ghost" size="icon" aria-label={isPlayingPreview ? "Pause recording preview" : "Play recording preview"} onClick={playRecordingPreview} className="h-8 w-8 text-primary hover:bg-primary/10">{isPlayingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</Button>
                            </>
                          ) : null}
                          <Button variant="ghost" size="icon" aria-label="Cancel recording" onClick={cancelRecording} className="h-8 w-8 text-destructive hover:bg-destructive/10"><X className="w-4 h-4" /></Button>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between px-2 py-2 bg-card border-t border-border/50">
                      <div className="flex items-center gap-0.5">
                        {recordingState === 'idle' && (
                          <>
                            <input type="file" multiple accept="image/*" ref={imageInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'image')} />
                            
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="Attach files" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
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
                            <Button type="button" variant="ghost" size="icon" aria-label="Choose attachment" title="Choose attachment"
                              className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                              onClick={() => fileInputRef.current?.click()}>
                              <Paperclip className="size-4" aria-hidden="true" />
                            </Button>

                            <Popover>
                              <PopoverTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="Add emoji" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
                                  <Smile className="h-4 w-4" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent side="top" align="start" className="w-64 p-2 grid grid-cols-5 gap-1 rounded-xl">
                                {emojis.map(e => (
                                  <button key={e} onClick={() => setNewMessage(prev => prev + e)} className="w-10 h-10 flex items-center justify-center hover:bg-accent rounded-lg text-xl transition-colors">
                                    {e}
                                  </button>
                                ))}
                              </PopoverContent>
                            </Popover>
                            <ComposerGif onSelect={event => void handleFileUpload(event, "image", true)} />
                            <ComposerMention key={composerScope?.conversationId} inputRef={composerInputRef} targets={mentionTargets} onChange={setNewMessage} />
                            
                            <Button variant="ghost" size="icon" aria-label="Record voice note" onClick={startRecording} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10">
                              <Mic className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                      
                      {recordingState === 'preview' ? (
                        <Button onClick={sendRecording} disabled={sending} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4">
                          Send Voice Note <Send className="h-3 w-3 ml-2" />
                        </Button>
                      ) : (
                        <Button onClick={() => handleSendMessage()} aria-label="Send channel message" disabled={sending || (!newMessage.trim() && attachments.length === 0)} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4 disabled:opacity-50">
                          Send <Send className="h-3 w-3 ml-2" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === "following" && (
              <section aria-label="Followed threads" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-background p-4 sm:p-6">
                <h3 className="text-lg font-semibold">Followed threads</h3>
                <p className="text-sm text-muted-foreground">Follow threads in this channel to find new replies here. Follows stay in this browser; they don’t send push alerts.</p>
                {followedHere.length ? <ul className="space-y-2">{followedHere.map(({ rootId, root, unread }) => (
                  <li key={rootId} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
                    {root ? <Button variant="ghost" className="h-auto min-h-10 min-w-0 flex-1 justify-start gap-2 rounded-lg text-left" onClick={() => void openThread(rootId)}>
                      <span className="min-w-0 flex-1 truncate">{root.content || "Attachment thread"}</span>
                      {unread > 0 && <Badge variant="secondary" className="shrink-0">{unread} new</Badge>}
                    </Button> : <p className="mr-auto px-2 text-sm text-muted-foreground">Thread unavailable</p>}
                    <Button variant="ghost" size="sm" aria-label={`Unfollow ${root?.content || "thread"}`} onClick={() => follows.save(rootId, null, true)}>Unfollow</Button>
                  </li>
                ))}</ul> : <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No followed threads. In Chat, open a message’s actions and choose Reply in thread, then Follow thread.</p>}
              </section>
            )}

            {activeTab === 'tasks' && (
              <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
                  <h3 className="text-lg font-[700] text-foreground">Workspace tasks</h3>
                  <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl shadow-sm"><Link to="/tasks?new=1"><Plus className="w-4 h-4 mr-2" /> Create Task</Link></Button>
                </div>
                {workspaceTasks.length === 0 ? (
                  <div className="p-12 text-center text-muted-foreground border border-dashed border-border/50 rounded-2xl">No tasks in this workspace yet.</div>
                ) : (
                  <div className="space-y-2">
                    {workspaceTasks.slice(0, 8).map((t: any) => (
                      <Link to={`/tasks?task=${encodeURIComponent(t.id)}`} key={t.id} className="flex gap-2 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary items-center justify-between p-3 rounded-xl border border-border/50 bg-card">
                        <div><p className="text-sm font-medium text-foreground">{t.title}</p><p className="text-xs text-muted-foreground">{t.projects?.name || ''}{t.profiles?.name ? ` · ${t.profiles.name}` : ''}</p></div>
                        <Badge variant="secondary" className="text-xs">{t.status || 'To Do'}</Badge>
                      </Link>
                    ))}
                    <Button asChild variant="ghost" size="sm"><Link to="/tasks">View all workspace tasks</Link></Button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'files' && (
              <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
                  <h3 className="text-lg font-[700] text-foreground">Shared Files</h3>
                  <Button onClick={() => fileInputRef.current?.click()} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Attach to message</Button>
                </div>
                {(() => {
                  const files = messages.flatMap((m: any) => (m.attachments || []).map((a: any) => ({ ...a, from: m.user, time: m.time })));
                  return files.length === 0 ? (
                    <div className="p-12 text-center text-muted-foreground border border-dashed border-border/50 rounded-2xl">No files shared in this channel yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {files.map((f: any, i: number) => (
                        <ResolvedAnchor key={i} value={f.path ?? f.url} className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-card hover:bg-muted/50 transition-colors">
                          <FileText className="w-4 h-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 break-all text-sm font-medium text-foreground">{f.name}</span><span className="ml-auto max-w-[35%] shrink-0 break-words text-right text-xs text-muted-foreground">{f.from} · {f.time}</span>
                        </ResolvedAnchor>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeTab === "pins" && (
              <ConversationPins ownMessagesOnly={backendMode !== "local"} messages={activeMessages} onOpen={(id) => { setActiveTab("chat"); setMessageSearch(""); setMessageSearchOpen(false); setParams({ channel: activeChat.id, msg: id }); }} />
            )}

            {activeTab === 'reports' && (
              <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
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
          <div className="chat-empty hidden min-w-0 flex-1 flex-col items-center justify-center gap-4 bg-background px-4 text-muted-foreground">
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
            <AlertDialogDescription>Delete #{channelToDelete?.name} from this workspace? This can’t be undone here.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => channelToDelete && handleDeleteChannel(channelToDelete.id)} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {activeThread && (
        <ChannelThreadDrawer key={activeThread.id} channelName={activeChat.name} original={activeThread}
          replies={threadIndex.repliesByRoot.get(activeThread.id) ?? []}
          originalUnavailable={isThreadOnlyReply(activeThread)}
          threadOnlySupported={backendMode === "local"}
          focusedMessageId={thread?.focusedMessageId}
          renderReplyActions={(message, isOriginal) => (
            <MessageActionBar alwaysVisible>
              <MessageReactionPicker {...reactionProps(message)} />
              {(!isOriginal || isThreadOnlyReply(message)) && renderMessageActions(message, true)}
            </MessageActionBar>
          )}
          onClose={closeThread}
          onSend={sendThreadReply}
          follow={follows.enabled ? {
            selected: Object.prototype.hasOwnProperty.call(follows.rows, activeThread.id),
            toggle: () => follows.save(activeThread.id, Object.prototype.hasOwnProperty.call(follows.rows, activeThread.id) ? null : openNewest, true),
          } : undefined}
          renderReactions={(message) => <MessageReactionChips {...reactionProps(message)} />}
          renderContent={(message) => (
            <div className="min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere]">
              {message.content && <p className="whitespace-pre-wrap">{renderMessageContent(message.content)}</p>}
              {message.attachments.map((file: any, index: number) => (
                <ResolvedAnchor key={index} value={file.path ?? file.url} className="block fs-link underline">{file.name}</ResolvedAnchor>
              ))}
            </div>
          )}
        />
      )}
      {taskSource && <MessageTaskDialog key={taskSource.messageId} source={taskSource} onClose={() => setTaskSource(null)} />}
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

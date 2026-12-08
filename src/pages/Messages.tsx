import { ComposerGif } from "@/components/chat/ComposerGif";
import { normalizeComposerGif } from "@/components/chat/composerGifFile";
import { ComposerMention } from "@/components/chat/ComposerMention";
import { composerMentionTargets } from "@/components/chat/composerMentionTargets";
import { ConversationPins } from "@/components/chat/ConversationPins";
import { MessageActionBar } from "@/components/chat/MessageActionBar";
import { useConversationComposer, type MediaSend } from "@/components/chat/useConversationComposer";
import { ChatCatchUp } from "@/components/chat/ChatCatchUp";
import { MessageReactionPicker, MessageReactionChips } from "@/components/chat/MessageReactions";
import { useMessageReactionActions } from "@/components/chat/useMessageReactionActions";
import { ChatFocus, ChatSidebarHeading, useChatLater } from "@/components/chat/ChatFocus";
import { canOpenSavedMessage } from "@/components/chat/openSavedMessage";
import { savedMessagePath, type SavedChatMessage } from "@/components/chat/later";
import { MessageTaskDialog } from "@/components/MessageTaskDialog";
import type { MessageTaskSource } from "@/components/messageTaskSource";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { appUrl } from "@/lib/appRouting";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Hash, Search, Phone, Video, Info, Paperclip, Send, Smile, Plus, MoreHorizontal, Reply, Mic, Image as ImageIcon, FileText, X, Play, Square, Pause, MessageSquare, MonitorPlay, Video as VideoIcon, Users, CheckSquare, ArrowLeft } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { motion } from "framer-motion";

import { db } from "@/lib/db";
import { localDateKey } from "@/lib/time";
import { copyToClipboard } from "@/lib/utils";
import { backendMode, db as client } from "@/lib/backend";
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

export default function Messages() {
  const { activeWorkspace, userProfile, teamMembers } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedChatId = searchParams.get("chat");
  const linkedMessageId = searchParams.get("msg");
  const [dms, setDms] = useState<any[]>([]);
  const [activeChat, setActiveChat] = useState<any>(null);
  const currentChatId = useRef<string | null>(null);
  const currentWorkspaceId = useRef<string | undefined>(undefined);
  const [showConversation, setShowConversation] = useState(false);
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [listError, setListError] = useState(false);
  const [threadError, setThreadError] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [taskSource, setTaskSource] = useState<MessageTaskSource | null>(null);
  const [messageToDelete, setMessageToDelete] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isCreateDmOpen, setIsCreateDmOpen] = useState(false);
  const [newDmName, setNewDmName] = useState("");
  const [creatingDm, setCreatingDm] = useState(false);
  const [createDmError, setCreateDmError] = useState("");
  const pendingDm = useRef(false);
  const availableDmMembers = teamMembers.filter(member =>
    member.id !== currentUser?.id && member.status !== "Pending" && member.status !== "Suspended");
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const navigate = useNavigate();
  const later = useChatLater(activeWorkspace?.id ?? "", currentUser?.id === userProfile?.id ? currentUser?.id ?? "" : "", "dm");
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [workspaceTasks, setWorkspaceTasks] = useState<any[]>([]);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  // SOD / EOD (B18)
  const [sodOpen, setSodOpen] = useState(false);
  const [eodOpen, setEodOpen] = useState(false);
  const [sodData, setSodData] = useState({ goals: '', priorities: '', blockers: '' });
  const [eodData, setEodData] = useState({ completed: '', pending: '', challenges: '' });
  const [reportSubmitting, setReportSubmitting] = useState(false);
  // Video recording (B19)
  const [videoState, setVideoState] = useState<'idle' | 'recording' | 'preview'>('idle');
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  const formatMsg = (m: any) => ({
    id: m.id, created_at: m.created_at, user_id: m.user_id,
    user: m.profiles?.name || 'Unknown',
    time: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    content: m.content || '',
    avatar: (m.profiles?.name || 'U').substring(0, 2).toUpperCase(),
    isMe: currentUser?.id === m.user_id,
    type: m.message_type || 'text', fileUrl: m.file_url, filePath: m.file_path ?? null,
    replyTo: m.parent ? { user: m.parent.profiles?.name || 'Someone', content: m.parent.content || 'Attachment' } : null,
    attachments: m.file_url ? [{ name: m.file_name || 'Attachment', url: m.file_url, path: m.file_path ?? null }] : [],
    reactions: m.message_reactions || [], is_pinned: m.is_pinned
  });
  const mergeMessages = (incoming: any[]) => {
    setMessages(prev => {
      const map = new Map(prev.map((x: any) => [x.id, x]));
      for (const raw of incoming) {
        const f = raw && raw.user_id !== undefined && !raw.avatar ? formatMsg(raw) : raw;
        if (f && f.id) {
          const existing = map.get(f.id);
          // Message realtime/edit payloads lack embedded reactions.
          map.set(f.id, { ...existing, ...f, reactions: raw.message_reactions ?? raw.reactions ?? existing?.reactions ?? [] });
        }
      }
      return Array.from(map.values()).sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
    });
  };
  const refreshUnread = async () => {
    if (!activeWorkspace) return;
    try {
      const fn = (db.channels as any).unreadCounts;
      if (typeof fn === 'function') { const c = await fn(activeWorkspace.id); if (c) setUnreadCounts(c); }
    } catch (e) { console.error('unreadCounts failed', e); }
  };
  const presenceFor = (dm: any) => {
    const otherId = dm.channel_members?.find((m: any) => m.user_id !== currentUser?.id)?.user_id;
    const member = teamMembers.find((m: any) => m.id === otherId);
    // Presence comes from the profile's status field (TeamMember.presence,
    // populated from profiles.status in WorkspaceContext) — NOT from
    // TeamMember.status, which is workspace membership status ('Active' /
    // 'Suspended' / 'Pending') and made this dot render muted for everyone.
    // No stored presence = unknown: muted dot, honest label, never "online".
    const status = (member as any)?.presence as string | undefined;
    if (!status) return { status: 'Status unknown', cls: 'bg-muted-foreground' };
    const cls = status === 'Online' || status === 'Working' ? 'bg-emerald-500' : status === 'In Meeting' || status === 'Away' ? 'bg-amber-500' : 'bg-muted-foreground';
    return { status, cls };
  };

  useEffect(() => {
    client.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUser(user);
    });
  }, []);

  useEffect(() => {
    if (!activeWorkspace?.id || !currentUser?.id) return;
    currentWorkspaceId.current = activeWorkspace.id;
    currentChatId.current = null;
    setActiveChat(null);
    setDms([]);
    setMessages([]);
    setShowConversation(false);
    loadDms();
    return () => { currentWorkspaceId.current = undefined; currentChatId.current = null; };
  }, [activeWorkspace?.id, currentUser?.id]);

  useEffect(() => {
    if (activeChat) {
      loadMessages(activeChat.id);
      db.channels.updateLastRead(activeChat.id).catch(console.error);
      
      const subscription = client        .channel(`public:messages:channel_id=eq.${activeChat.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChat.id}` }, (payload: any) => {
          if (currentChatId.current !== activeChat.id) return;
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

  const loadDms = async () => {
    const workspaceId = activeWorkspace?.id;
    if (!workspaceId) return;
    setListError(false);
    setLoading(true);
    try {
      const data = await db.channels.listDirect(workspaceId);
      if (currentWorkspaceId.current !== workspaceId) return;
      
      const formattedDms = data.map((dm: any) => {
        const otherMember = dm.channel_members?.find((m: any) => m.user_id !== currentUser?.id);
        const name = otherMember?.profiles?.name || dm.name || 'Unknown User';
        return {
          ...dm,
          displayName: name,
          avatar: name.substring(0, 2).toUpperCase()
        };
      });
      
      setDms(formattedDms);
      try {
        const fn = (db.channels as any).unreadCounts;
        if (typeof fn === 'function') { const c = await fn(activeWorkspace.id); if (c) setUnreadCounts(c); }
      } catch (e) { console.error('unreadCounts failed', e); }
    } catch (error: any) {
      if (currentWorkspaceId.current === workspaceId) setListError(true);
      console.error("Failed to load DMs:", error);
    } finally {
      if (currentWorkspaceId.current === workspaceId) setLoading(false);
    }
  };

  const loadMessages = async (channelId: string) => {
    try {
      const data = await db.messages.list(channelId);
      if (currentChatId.current !== channelId) return;
      setThreadError(false);
      
      const formatted = (data ?? []).map(formatMsg);
      setMessages(formatted);
    } catch (error: any) {
      if (currentChatId.current === channelId) setThreadError(true);
      console.error("Failed to load messages:", error);
    } finally {
      if (currentChatId.current === channelId) setLoadingMessages(false);
    }
  };

  const handleCreateDm = async () => {
    if (!newDmName.trim() || !activeWorkspace || !currentUser || pendingDm.current) return;
    const workspaceId = activeWorkspace.id;
    const selectedUserId = newDmName;
    const selectedUser = availableDmMembers.find(m => m.id === selectedUserId);
    if (!selectedUser) return;
    pendingDm.current = true;
    setCreatingDm(true);
    setCreateDmError("");
    try {
      const existingDm = dms.find(dm => dm.workspace_id === workspaceId && !dm.is_archived && dm.channel_members?.some((m: any) => m.user_id === selectedUserId));
      if (existingDm) {
        if (openConversation(existingDm)) setSearchParams({ chat: existingDm.id });
        setNewDmName("");
        setIsCreateDmOpen(false);
        return;
      }

      const newDm = await db.channels.create({
        workspace_id: activeWorkspace.id,
        name: `DM: ${currentUser.id}-${selectedUserId}`,
        is_private: true,
        is_direct: true
      });
      
      await db.channels.addMember(newDm.id, currentUser.id);
      await db.channels.addMember(newDm.id, selectedUserId);
      if (currentWorkspaceId.current !== workspaceId) return;
      
      const formattedDm = {
        ...newDm,
        channel_members: [{ user_id: currentUser.id }, { user_id: selectedUserId, profiles: { name: selectedUser.name } }],
        displayName: selectedUser.name,
        avatar: selectedUser.name.substring(0, 2).toUpperCase()
      };
      
      setDms((current) => [...current, formattedDm]);
      if (openConversation(formattedDm)) setSearchParams({ chat: formattedDm.id });
      setNewDmName("");
      setIsCreateDmOpen(false);
    } catch {
      if (currentWorkspaceId.current === workspaceId) setCreateDmError("Couldn’t start this conversation. Please try again.");
    } finally {
      pendingDm.current = false;
      setCreatingDm(false);
    }
  };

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
    if (!members.has(mentionActor)) return [];
    return composerMentionTargets(teamMembers, mentionActor, members);
  }, [activeChat, mentionWorkspace, mentionActor, teamMembers]);
  const [activeTab, setActiveTab] = useState<'chat' | 'tasks' | 'files' | 'pins' | 'reports'>('chat');
  useEffect(() => {
    if (activeTab === 'tasks' && activeWorkspace) {
      db.tasks.listWorkspaceTasks(activeWorkspace.id).then((t: any) => setWorkspaceTasks(t || [])).catch(console.error);
    }
  }, [activeTab, activeWorkspace]);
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
    if (!scrollRef.current || threadSearch.trim()) return;
    const linkedMessage = activeChat?.id === linkedChatId && linkedMessageId
      ? document.getElementById(`dm-${linkedMessageId}`) : null;
    if (linkedMessage) linkedMessage.scrollIntoView({ block: "center" });
    else scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [activeChat, messages, linkedChatId, linkedMessageId, threadSearch, showConversation, activeTab]);

  const handleSendMessage = async (media?: MediaSend) => {
    if (!composerScope) return false;
    const { workspaceId, userId, conversationId } = composerScope;
    const inConversation = () => isCurrentScope() && currentChatId.current === conversationId && currentWorkspaceId.current === workspaceId;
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
      await db.messages.update(msgId, { is_pinned: !isPinned });
      setMessages(prev => prev.map((x: any) => x.id === msgId ? { ...x, is_pinned: !isPinned } : x));
      toast.success(isPinned ? "Message unpinned" : "Message pinned");
    } catch (error: any) {
      toast.error("Failed to pin message: " + error.message);
    }
  };

  const submitSod = async () => {
    if (!activeWorkspace || !currentUser) return;
    setReportSubmitting(true);
    try {
      await db.dailyLogs.submitSod(activeWorkspace.id, currentUser.id, localDateKey(new Date()), { goals: sodData.goals, priorities: sodData.priorities, blockers: sodData.blockers });
      toast.success('SOD Report submitted!');
      setSodData({ goals: '', priorities: '', blockers: '' });
      setSodOpen(false);
    } catch (e: any) {
      toast.error('Failed to submit SOD report: ' + (e?.message || String(e)));
    } finally { setReportSubmitting(false); }
  };
  const submitEod = async () => {
    if (!activeWorkspace || !currentUser) return;
    setReportSubmitting(true);
    try {
      await db.dailyLogs.submitEod(activeWorkspace.id, currentUser.id, localDateKey(new Date()), { completed: eodData.completed, pending: eodData.pending, challenges: eodData.challenges });
      toast.success('EOD Report submitted!');
      setEodData({ completed: '', pending: '', challenges: '' });
      setEodOpen(false);
    } catch (e: any) {
      toast.error('Failed to submit EOD report: ' + (e?.message || String(e)));
    } finally { setReportSubmitting(false); }
  };
  // B19 real video recording
  const startVideoRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      videoStreamRef.current = stream;
      videoChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      videoRecorderRef.current = rec;
      rec.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(videoChunksRef.current, { type: 'video/webm' });
        setVideoBlob(blob);
        setVideoUrl(URL.createObjectURL(blob));
        setVideoState('preview');
      };
      setVideoState('recording');
      setTimeout(() => { if (liveVideoRef.current) { liveVideoRef.current.srcObject = stream; liveVideoRef.current.play().catch(() => {}); } }, 50);
      rec.start();
    } catch (err) {
      console.error('Camera access failed', err);
      toast.error('Could not access camera');
      setVideoState('idle');
    }
  };
  const stopVideoRecording = () => {
    if (videoRecorderRef.current && videoRecorderRef.current.state !== 'inactive') videoRecorderRef.current.stop();
    videoStreamRef.current?.getTracks().forEach(t => t.stop());
  };
  const cancelVideo = () => {
    stopVideoRecording();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoBlob(null); setVideoUrl(null); setVideoState('idle');
  };
  const sendVideo = async () => {
    if (!videoBlob || !composerScope) return;
    const { workspaceId, conversationId } = composerScope;
    if (await handleSendMessage({
      type: 'video',
      content: 'Video message',
      upload: () => uploadFile(messageAttachmentPath(workspaceId, conversationId, uniqueFileName('video.webm')),
        videoBlob, { upsert: false, contentType: 'video/webm' }),
    })) {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      setVideoBlob(null); setVideoUrl(null); setVideoState('idle');
      toast.success('Video message sent');
    }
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
      if (currentChatId.current === channelId && currentWorkspaceId.current === workspaceId) {
        setActiveTab("chat");
        toast.success("Files attached. Send your message to share them.");
      }
    } catch (error: any) {
      console.error('DM file upload error:', error);
      toast.error("Upload failed: " + (error.message || "Unknown error"));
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
    if (!audioBlob || !composerScope) return;
    const { workspaceId, conversationId } = composerScope;
    if (await handleSendMessage({
      type: 'audio',
      content: `Voice note (${formatTime(recordingTime)})`,
      upload: () => uploadFile(messageAttachmentPath(workspaceId, conversationId, uniqueFileName('voice.webm')),
        audioBlob, { upsert: false, contentType: 'audio/webm' }),
    })) {
      setRecordingState('idle');
      setRecordingTime(0);
      setAudioBlob(null);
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

  const reactionUser = currentUser?.id === userProfile?.id ? currentUser?.id : undefined;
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

  const openConversation = useCallback((conversation: any) => {
    if (currentChatId.current !== conversation.id) {
      if (recordingState !== "idle" || videoState !== "idle") {
        toast.info("Finish or cancel your recording before switching conversations.");
        return false;
      }
      currentChatId.current = conversation.id;
      setMessages([]);
      setLoadingMessages(true);
      setThreadError(false);
      setThreadSearch("");
      setThreadSearchOpen(false);
      setActiveTab("chat");
      setActiveChat(conversation);
      setUnreadCounts((prev) => ({ ...prev, [conversation.id]: 0 }));
    }
    setShowConversation(true);
    return true;
  }, [recordingState, videoState]);

  // Header entry points may navigate from one DM directly to another.
  useEffect(() => {
    if (!linkedChatId) {
      setShowConversation(false);
      return;
    }
    if (!activeWorkspace?.id) return;
    const linked = dms.find((dm) => dm.id === linkedChatId && dm.workspace_id === activeWorkspace.id && !dm.is_archived);
    if (!linked && !loading && !listError) {
      currentChatId.current = null;
      setActiveChat(null);
      setMessages([]);
      setShowConversation(false);
      return;
    }
    if (linked && openConversation(linked) && linkedMessageId) {
      setActiveTab("chat");
      setThreadSearch("");
      setThreadSearchOpen(false);
    }
  }, [dms, linkedChatId, linkedMessageId, activeWorkspace?.id, openConversation, loading, listError]);

  const isUnreadDm = (dm: any) => dm.id !== activeChat?.id && (unreadCounts[dm.id] || 0) > 0;
  const visibleDms = dms.filter((dm) => (!unreadOnly || isUnreadDm(dm)) && dm.displayName.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const openSaved = async (row: SavedChatMessage) => {
    const workspaceId = activeWorkspace?.id;
    if (recordingState !== "idle" || videoState !== "idle") {
      toast.info("Finish or cancel your recording before opening a saved message.");
      return false;
    }
    if (!workspaceId || !await canOpenSavedMessage(workspaceId, currentUser?.id, row.kind, row)) {
      toast.error("This saved message is no longer available to you.");
      return false;
    }
    if (currentWorkspaceId.current !== workspaceId) return false;
    if (row.kind !== "dm") {
      navigate(savedMessagePath(row));
      return true;
    }
    const conversation = dms.find((dm) => dm.id === row.conversationId);
    if (!conversation) {
      toast.error("This saved message is no longer available to you.");
      return false;
    }
    if (!openConversation(conversation)) return false;
    setActiveTab("chat");
    setThreadSearch("");
    setThreadSearchOpen(false);
    setSearchParams({ chat: row.conversationId, msg: row.messageId });
    return true;
  };
  const query = threadSearch.trim().toLowerCase();
  const visibleMessages = query
    ? messages.filter((message) => message.content.toLowerCase().includes(query))
    : messages;

  const missingConversation = Boolean(linkedChatId && !loading && !listError &&
    !dms.some(dm => dm.id === linkedChatId && dm.workspace_id === activeWorkspace?.id && !dm.is_archived));

  return (
    <div className="chat-layout chat-layout-dm flex h-full min-h-[460px] min-w-0 overflow-hidden rounded-2xl border border-border/50 bg-background shadow-sm" data-chat-view={showConversation && activeChat ? "conversation" : "list"}>
      <input type="file" multiple ref={fileInputRef} className="hidden" onChange={(event) => handleFileUpload(event, "file")} />
      <aside aria-label="Conversations" className="chat-list flex min-w-0 flex-1 flex-col border-border/50 bg-sidebar">
        <div className="shrink-0 space-y-3 border-b border-border/50 px-3 py-3 sm:px-4">
          <ChatSidebarHeading title="Messages" to="/channels" label="Channels" />
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Find a conversation…" aria-label="Find a conversation" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 bg-background border-input dark:border-border/50 h-9 text-sm text-foreground rounded-xl" />
          </div>
          {missingConversation && <div className="space-y-1 rounded-lg border border-border bg-card p-2 text-sm">
            <p role="status">This conversation isn’t available in this workspace.</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSearchParams({}, { replace: true })}>Back to conversation list</Button>
          </div>}
          <ChatFocus unreadOnly={unreadOnly} onFilter={setUnreadOnly} unread={dms.filter(isUnreadDm).length} later={later} openMessage={openSaved} />
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-2 px-2">
                <h3 className="text-[11px] font-[600] text-muted-foreground uppercase tracking-[0.08em]">Direct Messages</h3>
                <Dialog open={isCreateDmOpen} onOpenChange={(open) => {
                  if (pendingDm.current && !open) return;
                  if (open) { setCreateDmError(""); setNewDmName(""); }
                  setIsCreateDmOpen(open);
                }}>
                  <DialogTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="New direct message" className="h-8 w-8 rounded-full text-muted-foreground hover:bg-muted"><Plus className="w-3 h-3" /></Button>
                  </DialogTrigger>
                  <DialogContent className="glass">
                    <DialogHeader>
                      <DialogTitle>New Direct Message</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <label htmlFor="new-dm-member" className="text-sm font-medium">Select Team Member</label>
                        <select
                          id="new-dm-member"
                          disabled={creatingDm}
                          className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          value={newDmName}
                          onChange={e => setNewDmName(e.target.value)}
                        >
                          <option value="">Select someone...</option>
                          {availableDmMembers.map(m => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                          ))}
                        </select>
                      </div>
                      {createDmError && <p role="alert" className="text-sm text-destructive">{createDmError}</p>}
                      <Button className="w-full" onClick={handleCreateDm} disabled={!newDmName || creatingDm}>
                        {creatingDm ? "Starting conversation…" : "Start Conversation"}
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              <div className="space-y-0.5">
                {loading ? <p className="px-2 py-4 text-sm text-muted-foreground">Loading conversations…</p> :
                  listError ? <Button variant="outline" size="sm" onClick={loadDms}>Retry loading conversations</Button> :
                  !visibleDms.length ? <p className="px-2 py-4 text-sm text-muted-foreground">{searchQuery.trim() ? "No matching conversations." : unreadOnly ? "You’re caught up on direct messages." : "No conversations yet. Start a direct message above."}</p> :
                  visibleDms.map((dm) => {
                  const unread = activeChat?.id === dm.id ? 0 : (unreadCounts[dm.id] || 0);
                  const presence = presenceFor(dm);
                  return (
                  <button
                    key={dm.id}
                    aria-current={activeChat?.id === dm.id ? "true" : undefined}
                    onClick={() => { if (openConversation(dm)) setSearchParams({ chat: dm.id }); }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all text-sm text-left ${activeChat?.id === dm.id ? 'bg-accent text-accent-foreground font-[600]' : 'text-muted-foreground font-[500] hover:bg-accent hover:text-foreground'}`}
                  >
                    <span className="flex items-center">
                      <div className="relative mr-2">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[8px] bg-accent/20 text-primary">{dm.avatar}</AvatarFallback>
                        </Avatar>
                        <span title={presence.status} className={`absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full border border-background ${presence.cls}`} />
                      </div>
                      <span className={unread > 0 ? 'font-bold text-foreground' : ''}>{dm.displayName}</span>
                    </span>
                    {unread > 0 && (
                      <Badge variant="default" className="h-5 min-w-5 px-1 flex items-center justify-center rounded-full text-[10px] bg-primary text-primary-foreground border-0">{unread}</Badge>
                    )}
                  </button>
                  );
                })}
              </div>
            </div>
          </div>
        </ScrollArea>
      </aside>

      {activeChat ? (
        <section aria-label="Conversation" className="chat-pane flex min-w-0 flex-1 flex-col bg-background">
          <div className="flex flex-col border-b border-border/50 bg-card">
            <div className="flex min-h-14 items-center justify-between gap-2 px-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <Button variant="ghost" size="icon" aria-label="Back to conversations" className="shrink-0 rounded-full chat-single-only" onClick={() => { setShowConversation(false); setSearchParams({}); }}><ArrowLeft className="h-4 w-4" /></Button>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold sm:text-lg">{activeChat.displayName || activeChat.name}</h2>
                  <p className="text-xs text-muted-foreground">{presenceFor(activeChat).status}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <div className="chat-single-only"><ChatCatchUp /></div>
              <Button variant="ghost" size="icon" aria-label="Search this conversation" aria-pressed={threadSearchOpen} className="shrink-0 rounded-full text-muted-foreground" onClick={() => { setActiveTab("chat"); setThreadSearchOpen(!threadSearchOpen); if (threadSearchOpen) setThreadSearch(""); }}><Search className="h-4 w-4" /></Button>
              </div>
            </div>
            {threadSearchOpen && <div className="px-3 pb-2 sm:px-5"><Input autoFocus value={threadSearch} onChange={(e) => setThreadSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setThreadSearch(""); setThreadSearchOpen(false); } }} aria-label="Search conversation messages" placeholder="Search the loaded messages…" /></div>}
            <div className="flex h-10 items-center gap-4 overflow-x-auto px-3 sm:gap-6 sm:px-5">
              <button onClick={() => setActiveTab('chat')} className={`text-sm font-semibold h-full ${activeTab === 'chat' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Chat</button>
              <button onClick={() => setActiveTab('tasks')} className={`text-sm font-semibold h-full ${activeTab === 'tasks' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Tasks</button>
              <button onClick={() => setActiveTab('files')} className={`text-sm font-semibold h-full ${activeTab === 'files' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Files</button>
              <button type="button" aria-pressed={activeTab === "pins"} onClick={() => setActiveTab("pins")} className={`h-full shrink-0 whitespace-nowrap text-sm font-semibold ${activeTab === "pins" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground"}`}>Pins</button>
              <button onClick={() => setActiveTab('reports')} className={`text-sm font-semibold h-full ${activeTab === 'reports' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Reports</button>
            </div>
          </div>

          {activeTab === 'chat' && (
            <>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-5" ref={scrollRef}>
              {loadingMessages ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading messages…</p>
                : threadError ? <Button variant="outline" size="sm" onClick={() => loadMessages(activeChat.id)}>Retry loading messages</Button>
                : query && !visibleMessages.length ? <p className="p-4 text-sm text-muted-foreground">No messages match your search.</p>
                : messages.length === 0 && (
                <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
                  <div className="text-center">
                    <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-4">
                      <MessageSquare className="w-8 h-8" />
                    </div>
                    <p className="font-semibold text-foreground">No messages yet</p>
                    <p className="text-muted-foreground mt-1">Start the conversation with {activeChat?.displayName || activeChat?.name}!</p>
                  </div>
                </div>
              )}
              {visibleMessages.map((msg) => (
                <motion.div key={msg.id} id={`dm-${msg.id}`} data-linked-message={linkedChatId === activeChat.id && linkedMessageId === msg.id ? "true" : undefined} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 30, duration: 0.25 }} className="group relative flex items-start gap-2 rounded-lg data-[linked-message=true]:ring-2 data-[linked-message=true]:ring-primary/70 sm:gap-4">
                  <Avatar className="mt-1 h-8 w-8 shrink-0 sm:h-10 sm:w-10">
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
                        <Button aria-label="Reply to message" variant="ghost" size="icon" onClick={() => setReplyingTo(msg)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Reply className="h-4 w-4" /></Button>
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button aria-label="Message actions" variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="rounded-xl">
                            <DropdownMenuItem onClick={() => { copyToClipboard(appUrl(`/messages?${new URLSearchParams({ chat: activeChat.id, msg: msg.id })}`)).then(() => toast.success("Link copied to clipboard"), () => toast.error("Couldn’t copy this link.")); }}>Copy Link</DropdownMenuItem>
                            {currentUser?.id && currentUser.id === userProfile?.id && <DropdownMenuItem onSelect={() => later.toggle({ conversationId: activeChat.id, messageId: msg.id })}>
                              {later.has({ conversationId: activeChat.id, messageId: msg.id }) ? "Remove from Later" : "Save for later"}
                            </DropdownMenuItem>}
                            {activeWorkspace?.id && <DropdownMenuItem onSelect={() => {
                              setTaskSource({ workspaceId: activeWorkspace.id, conversationId: activeChat.id, messageId: msg.id, kind: "dm", scope: "personal" });
                            }}>Create task</DropdownMenuItem>}
                            {(backendMode === "local" || msg.isMe) && <DropdownMenuItem onClick={() => handlePinMessage(msg.id, msg.is_pinned)}>
                              {msg.is_pinned ? "Unpin Message" : "Pin Message"}
                            </DropdownMenuItem>}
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
                      </MessageActionBar>
                    </div>
                    <div data-message-bubble className={`w-full p-3.5 rounded-2xl shadow-sm border ${msg.isMe ? 'bg-primary/5 dark:bg-primary/10 border-primary/20 text-foreground rounded-tl-sm' : 'bg-card border-border text-foreground rounded-tl-sm'}`}>
                      {msg.is_pinned && <div className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-500 mb-1 flex items-center gap-1"><Info className="w-3 h-3" /> Pinned</div>}
                      {msg.replyTo && (
                        <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg border-l-2 border-accent text-xs">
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
                      ) : msg.type === 'video' && msg.fileUrl ? (
                        <ResolvedVideo value={msg.filePath ?? msg.fileUrl} className="max-w-xs rounded-lg border border-border/50" />
                      ) : (
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] leading-relaxed">{renderMessageContent(msg.content)}</p>
                      )}
                    </div>

                    <MessageReactionChips {...reactionProps(msg)} />
                  </div>

                </motion.div>
              ))}
            </div>

            {videoState !== 'idle' && (
              <div className="mx-4 mt-4 p-3 rounded-2xl border border-border/50 bg-card space-y-3">
                {videoState === 'recording' ? (
                  <>
                    <video ref={liveVideoRef} autoPlay muted playsInline className="w-full max-w-sm rounded-xl bg-black aspect-video" />
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-destructive animate-pulse" />
                      <span className="text-sm font-medium text-foreground">Recording video…</span>
                      <Button size="sm" onClick={stopVideoRecording} className="ml-auto rounded-lg"><Square className="w-3 h-3 mr-2" /> Stop</Button>
                      <Button size="sm" variant="ghost" onClick={cancelVideo} className="rounded-lg">Cancel</Button>
                    </div>
                  </>
                ) : (
                  <>
                    {videoUrl && <video src={videoUrl} controls className="w-full max-w-sm rounded-xl bg-black aspect-video" />}
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={sendVideo} disabled={sending} className="rounded-lg bg-primary text-primary-foreground">Send Video <Send className="h-3 w-3 ml-2" /></Button>
                      <Button size="sm" variant="ghost" onClick={cancelVideo} className="rounded-lg">Discard</Button>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="p-4 bg-card border-t border-border/50">
              {editingMessage ? (
                <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg flex items-center justify-between border-l-4 border-accent">
                  <div className="flex flex-col text-sm overflow-hidden">
                    <span className="font-semibold text-primary">Editing message</span>
                    <span className="truncate text-muted-foreground">{editingMessage.content}</span>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => { setEditingMessage(null); setNewMessage(""); }} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                </div>
              ) : replyingTo ? (
                <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg flex items-center justify-between border-l-4 border-accent">
                  <div className="flex flex-col text-sm overflow-hidden">
                    <span className="font-semibold text-primary">Replying to {replyingTo.user}</span>
                    <span className="truncate text-muted-foreground">{replyingTo.content}</span>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => setReplyingTo(null)} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                </div>
              ) : null}
              {sendError && <p role="alert" className="mb-2 text-sm text-destructive dark:text-destructive-foreground">{sendError}</p>}
              {invalidGif && invalidGif.workspaceId === composerScope?.workspaceId && invalidGif.channelId === composerScope?.conversationId &&
                <p role="alert" className="mb-2 text-sm text-destructive dark:text-destructive-foreground">Choose a valid .gif image.</p>}
              <div className="flex flex-col bg-background border border-input dark:border-border/50 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-ring dark:focus-within:ring-primary/20 focus-within:border-primary dark:focus-within:border-primary transition-all overflow-hidden">
                
              {attachments.length > 0 && <ul aria-label="Message attachments" className="mb-2 flex flex-wrap gap-2">
                {attachments.map((file, index) => <li key={file.path || file.name} className="flex min-w-0 items-center gap-1 rounded-lg bg-muted px-2 py-1 text-xs">
                  <Paperclip aria-hidden className="size-3 shrink-0" /><span className="break-all">{file.name}</span>
                  <Button variant="ghost" size="icon" type="button" aria-label={`Remove attachment ${file.name}`}
                    className="size-8 shrink-0" onClick={() => setAttachments(items => items.filter((_, i) => i !== index))}><X aria-hidden className="size-4" /></Button>
                </li>)}
              </ul>}
                {recordingState === 'idle' ? (
                  <Input
                    aria-label="Message"
                    ref={composerInputRef}
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void handleSendMessage();
                          }
                        }}
                    placeholder={`Message ${activeChat.displayName || activeChat.name}...`}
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
                        <input type="file" multiple accept="image/*" ref={imageInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'image')} />
                        
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Attach files" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-accent/10">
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
                            <Button variant="ghost" size="icon" aria-label="Add emoji" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-accent/10">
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
                        <Button type="button" variant="ghost" size="icon" aria-label="Record video" title="Record video"
                          className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                          onClick={() => void startVideoRecording()}>
                          <VideoIcon className="size-4" aria-hidden="true" />
                        </Button>

                      </>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {recordingState === 'preview' ? (
                      <Button onClick={sendRecording} disabled={sending} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4">
                        Send <Send className="h-3 w-3 ml-2" />
                      </Button>
                    ) : (
                      <Button onClick={() => handleSendMessage()} aria-label="Send direct message" disabled={sending || (!newMessage.trim() && attachments.length === 0)} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground shadow-sm hover:shadow-md transition-all px-4 disabled:opacity-50">
                        Send <Send className="h-3 w-3 ml-2" />
                      </Button>
                    )}
                    {recordingState === 'idle' && !newMessage.trim() && attachments.length === 0 && (
                      <Button variant="ghost" size="icon" aria-label="Record voice note" onClick={startRecording} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-accent/10">
                        <Mic className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex justify-between items-center mt-2 px-2">
                <p className="text-[11px] text-muted-foreground">
                  <span className="font-semibold">Return</span> to send <span className="mx-1">•</span> <span className="font-semibold">Shift + Return</span> to add a new line
                </p>
              </div>
            </div>
            </>
          )}

          {activeTab === 'tasks' && (
            <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6 flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
                <h3 className="text-lg font-[700] text-foreground">Workspace tasks</h3>
                <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl shadow-sm"><Link to="/tasks?new=1"><Plus className="w-4 h-4 mr-2" /> Create Task</Link></Button>
              </div>
              
              {workspaceTasks.length === 0 ? (
                <div className="flex-1 flex items-center justify-center"><div className="text-center text-muted-foreground"><CheckSquare className="w-12 h-12 mx-auto mb-4 opacity-20" /><p>No tasks in this workspace yet.</p></div></div>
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
            <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6 flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
                <h3 className="text-lg font-[700] text-foreground">Shared Files</h3>
                <Button onClick={() => fileInputRef.current?.click()} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Attach to message</Button>
              </div>
              
              {(() => {
                const files = messages.flatMap((m: any) => (m.attachments || []).map((a: any) => ({ ...a, from: m.user, time: m.time })));
                return files.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center"><div className="text-center text-muted-foreground"><FileText className="w-12 h-12 mx-auto mb-4 opacity-20" /><p>No files shared in this conversation yet.</p></div></div>
                ) : (
                  <div className="space-y-2">
                    {files.map((f: any, i: number) => (
                      <ResolvedAnchor key={i} value={f.path ?? f.url} className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-card hover:bg-muted/50 transition-colors"><FileText className="w-4 h-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 break-all text-sm font-medium text-foreground">{f.name}</span><span className="ml-auto max-w-[35%] shrink-0 break-words text-right text-xs text-muted-foreground">{f.from} · {f.time}</span></ResolvedAnchor>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === "pins" && (
            <ConversationPins ownMessagesOnly={backendMode !== "local"} messages={messages} onOpen={(id) => { setActiveTab("chat"); setThreadSearch(""); setThreadSearchOpen(false); setSearchParams({ chat: activeChat.id, msg: id }); }} />
          )}

          {activeTab === 'reports' && (
            <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6 flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
                <h3 className="text-lg font-[700] text-foreground">Conversation Reports</h3>
                <div className="flex flex-wrap gap-2">
                  <Dialog open={sodOpen} onOpenChange={setSodOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="rounded-xl shadow-sm">SOD Report</Button>
                    </DialogTrigger>
                    <DialogContent className="glass">
                      <DialogHeader>
                        <DialogTitle>Start of Day Report</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 py-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Today's Goals</label>
                          <Input value={sodData.goals} onChange={(e) => setSodData({ ...sodData, goals: e.target.value })} placeholder="What are you working on today?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Priorities</label>
                          <Input value={sodData.priorities} onChange={(e) => setSodData({ ...sodData, priorities: e.target.value })} placeholder="Top priorities?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Blockers</label>
                          <Input value={sodData.blockers} onChange={(e) => setSodData({ ...sodData, blockers: e.target.value })} placeholder="Any blockers?" className="bg-background/50" />
                        </div>
                        <Button className="w-full" disabled={reportSubmitting} onClick={submitSod}>Submit SOD Report</Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                  
                  <Dialog open={eodOpen} onOpenChange={setEodOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="rounded-xl shadow-sm">EOD Report</Button>
                    </DialogTrigger>
                    <DialogContent className="glass">
                      <DialogHeader>
                        <DialogTitle>End of Day Report</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 py-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Completed Tasks</label>
                          <Input value={eodData.completed} onChange={(e) => setEodData({ ...eodData, completed: e.target.value })} placeholder="What did you complete?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Pending Tasks</label>
                          <Input value={eodData.pending} onChange={(e) => setEodData({ ...eodData, pending: e.target.value })} placeholder="What's left for tomorrow?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Challenges</label>
                          <Input value={eodData.challenges} onChange={(e) => setEodData({ ...eodData, challenges: e.target.value })} placeholder="Any challenges?" className="bg-background/50" />
                        </div>
                        <Button className="w-full" disabled={reportSubmitting} onClick={submitEod}>Submit EOD Report</Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{messages.length}</p><p className="text-xs text-muted-foreground mt-1">Messages in this conversation</p></div>
                <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{messages.filter((m: any) => m.created_at && new Date(m.created_at).getTime() >= Date.now() - 7 * 24 * 60 * 60 * 1000).length}</p><p className="text-xs text-muted-foreground mt-1">Messages this week</p></div>
                <div className="p-4 rounded-2xl border border-border/50 bg-card"><p className="text-2xl font-bold text-foreground">{messages.filter((m: any) => m.is_pinned).length}</p><p className="text-xs text-muted-foreground mt-1">Pinned messages</p></div>
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="chat-empty hidden min-w-0 flex-1 flex-col items-center justify-center gap-2 bg-background p-6 text-center">
          <MessageSquare aria-hidden className="h-8 w-8 text-primary" />
          <p className="font-semibold">Open a conversation</p>
          <p className="text-sm text-muted-foreground">Choose a person on the left or start a new direct message.</p>
        </div>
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

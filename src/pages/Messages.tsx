import { appUrl } from "@/lib/appRouting";
import { useState, useRef, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Hash, Search, Phone, Video, Info, Paperclip, Send, Smile, Plus, MoreHorizontal, Reply, Mic, Image as ImageIcon, FileText, X, Play, Square, Pause, MessageSquare, MonitorPlay, Video as VideoIcon, Users, CheckSquare } from "lucide-react";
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
import { db as client } from "@/lib/backend";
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
  const [dms, setDms] = useState<any[]>([]);
  const [activeChat, setActiveChat] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [messageToDelete, setMessageToDelete] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isCreateDmOpen, setIsCreateDmOpen] = useState(false);
  const [newDmName, setNewDmName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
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
        if (f && f.id) map.set(f.id, { ...map.get(f.id), ...f });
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
    if (!activeWorkspace || !currentUser) return;
    loadDms();
  }, [activeWorkspace, currentUser]);

  useEffect(() => {
    if (activeChat) {
      loadMessages(activeChat.id);
      db.channels.updateLastRead(activeChat.id).catch(console.error);
      
      const subscription = client        .channel(`public:messages:channel_id=eq.${activeChat.id}`)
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

  const loadDms = async () => {
    try {
      const data = await db.channels.listDirect(activeWorkspace.id);
      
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
      if (formattedDms.length > 0 && !activeChat) {
        setActiveChat(formattedDms[0]);
      }
      setLoading(false);
    } catch (error: any) {
      console.error("Failed to load DMs:", error);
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
        filePath: m.file_path ?? null,
        replyTo: m.parent ? { user: m.parent.profiles?.name || 'Someone', content: m.parent.content || 'Attachment' } : null,
        attachments: m.file_url ? [{ name: m.file_name || 'Attachment', url: m.file_url, path: m.file_path ?? null }] : [],
        reactions: m.message_reactions || [],
        is_pinned: m.is_pinned
      }));
      setMessages(formatted);
    } catch (error: any) {
      console.error("Failed to load messages:", error);
    }
  };

  const handleCreateDm = async () => {
    if (!newDmName.trim() || !activeWorkspace || !currentUser) return;
    
    const selectedUserId = newDmName;
    const selectedUser = teamMembers.find(m => m.id === selectedUserId);
    if (!selectedUser) return;
    
    try {
      const existingDm = dms.find(dm => dm.channel_members?.some((m: any) => m.user_id === selectedUserId));
      if (existingDm) {
        setActiveChat(existingDm);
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
      
      const formattedDm = {
        ...newDm,
        displayName: selectedUser.name,
        avatar: selectedUser.name.substring(0, 2).toUpperCase()
      };
      
      setDms([...dms, formattedDm]);
      setActiveChat(formattedDm);
      setNewDmName("");
      setIsCreateDmOpen(false);
      toast.success("Direct message started");
    } catch (error: any) {
      toast.error("Failed to start DM: " + error.message);
    }
  };

  const [newMessage, setNewMessage] = useState("");
  const [activeTab, setActiveTab] = useState<'chat' | 'tasks' | 'files' | 'reports'>('chat');
  useEffect(() => {
    if (activeTab === 'tasks' && activeWorkspace) {
      db.tasks.listWorkspaceTasks(activeWorkspace.id).then((t: any) => setWorkspaceTasks(t || [])).catch(console.error);
    }
  }, [activeTab, activeWorkspace]);
  const [attachments, setAttachments] = useState<{name: string, type: 'file' | 'image', url: string, path?: string}[]>([]);
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const [editingMessage, setEditingMessage] = useState<any>(null);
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
  }, [activeChat, messages]);

  const handleSendMessage = async (content: string = newMessage, type: string = 'text', fileUrl?: string, replyContext?: any, filePath?: string) => {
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
          file_path: filePath ?? (attachments.length > 0 ? attachments[0].path ?? null : null),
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
    if (!videoBlob || !activeWorkspace) return;
    try {
      // No silent fallback: if the upload fails we keep the preview so the
      // user can retry — the session object URL is never sent as a message.
      const filePath = messageAttachmentPath(activeWorkspace.id, activeChat?.id ?? 'dm', uniqueFileName('video.webm'));
      const { path, url } = await uploadFile(filePath, videoBlob, { upsert: false, contentType: 'video/webm' });
      await handleSendMessage('Video message', 'video', url, undefined, path);
      setVideoBlob(null); setVideoUrl(null); setVideoState('idle');
      toast.success('Video message sent');
    } catch (e: any) {
      toast.error('Failed to send video: ' + (e?.message || String(e)));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'file' | 'image' = 'file') => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      toast.info(`Uploading ${files.length} file(s)...`);
      const newAttachments = [];
      for (const file of files) {
        const filePath = messageAttachmentPath(activeWorkspace!.id, activeChat?.id ?? 'dm', uniqueFileName(file.name));
        const { path, url } = await uploadFile(filePath, file, { upsert: false });
        newAttachments.push({ name: file.name, type: type, url, path });
      }
      setAttachments(prev => [...prev, ...newAttachments]);
      toast.success("Files uploaded");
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
    if (!audioBlob) return;
    toast.info("Uploading voice note...");
    try {
      const filePath = messageAttachmentPath(activeWorkspace!.id, activeChat?.id ?? 'dm', uniqueFileName('voice.webm'));
      const { path, url: publicUrl } = await uploadFile(filePath, audioBlob, { upsert: false, contentType: 'audio/webm' });
      await handleSendMessage(`Voice note (${formatTime(recordingTime)})`, 'audio', publicUrl, undefined, path);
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

  return (
    <div className="h-full flex border border-border/50 rounded-2xl overflow-hidden bg-background shadow-sm">
      <div className="w-64 border-r border-border/50 bg-sidebar flex flex-col hidden md:flex">
        <div className="p-4 border-b border-border/50">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search messages..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 bg-background border-border/50 h-9 text-sm text-foreground rounded-xl" />
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-2 px-2">
                <h3 className="text-[11px] font-[600] text-muted-foreground uppercase tracking-[0.08em]">Direct Messages</h3>
                <Dialog open={isCreateDmOpen} onOpenChange={setIsCreateDmOpen}>
                  <DialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-5 w-5 text-muted-foreground hover:bg-black/5"><Plus className="w-3 h-3" /></Button>
                  </DialogTrigger>
                  <DialogContent className="glass">
                    <DialogHeader>
                      <DialogTitle>New Direct Message</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium">Select Team Member</label>
                        <select 
                          className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          value={newDmName}
                          onChange={e => setNewDmName(e.target.value)}
                        >
                          <option value="">Select someone...</option>
                          {teamMembers.filter(m => m.id !== currentUser?.id).map(m => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                          ))}
                        </select>
                      </div>
                      <Button className="w-full" onClick={handleCreateDm} disabled={!newDmName}>Start Conversation</Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              <div className="space-y-0.5">
                {dms.filter((dm: any) => !searchQuery.trim() || (dm.displayName || '').toLowerCase().includes(searchQuery.trim().toLowerCase())).map((dm) => {
                  const unread = activeChat?.id === dm.id ? 0 : (unreadCounts[dm.id] || 0);
                  const presence = presenceFor(dm);
                  return (
                  <button
                    key={dm.id}
                    onClick={() => { setActiveChat(dm); setUnreadCounts(prev => ({ ...prev, [dm.id]: 0 })); }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all text-sm text-left ${activeChat?.id === dm.id ? 'bg-accent/10 text-accent font-[600]' : 'text-muted-foreground font-[500] hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground'}`}
                  >
                    <span className="flex items-center">
                      <div className="relative mr-2">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[8px] bg-accent/20 text-accent">{dm.avatar}</AvatarFallback>
                        </Avatar>
                        <span title={presence.status} className={`absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full border border-background ${presence.cls}`} />
                      </div>
                      <span className={unread > 0 ? 'font-bold text-foreground' : ''}>{dm.displayName}</span>
                    </span>
                    {unread > 0 && (
                      <Badge variant="default" className="h-5 min-w-5 px-1 flex items-center justify-center rounded-full text-[10px] bg-accent text-white border-0">{unread}</Badge>
                    )}
                  </button>
                  );
                })}
              </div>
            </div>
          </div>
        </ScrollArea>
      </div>

      {activeChat ? (
        <div className="flex-1 flex flex-col bg-background">
          <div className="flex flex-col border-b border-border/50 bg-card">
            <div className="h-14 flex items-center justify-between px-6">
              <div className="flex items-center">
                <h2 className="font-[700] text-foreground text-lg">{activeChat.displayName || activeChat.name}</h2>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary rounded-xl"><Search className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary rounded-xl"><Info className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="flex items-center gap-6 px-6 h-10">
              <button onClick={() => setActiveTab('chat')} className={`text-sm font-semibold h-full ${activeTab === 'chat' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Chat</button>
              <button onClick={() => setActiveTab('tasks')} className={`text-sm font-semibold h-full ${activeTab === 'tasks' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Tasks</button>
              <button onClick={() => setActiveTab('files')} className={`text-sm font-semibold h-full ${activeTab === 'files' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Files</button>
              <button onClick={() => setActiveTab('reports')} className={`text-sm font-semibold h-full ${activeTab === 'reports' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground transition-colors'}`}>Reports</button>
            </div>
          </div>

          {activeTab === 'chat' && (
            <>
            <div className="flex-1 p-6 overflow-y-auto space-y-6" ref={scrollRef}>
              {messages.length === 0 && (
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
              {messages.map((msg) => (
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
                              <FileText className="w-4 h-4 text-accent" />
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
                            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/5 border border-border/50 hover:bg-accent/10 hover:border-accent/30 transition-colors text-xs"
                          >
                            <span>{emoji}</span>
                            <span className="text-muted-foreground">{count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  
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
                        <DropdownMenuItem onClick={() => { copyToClipboard(appUrl(`/messages?msg=${msg.id}`)).then(() => toast.success("Link copied to clipboard")); }}>Copy Link</DropdownMenuItem>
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
                      <Button size="sm" onClick={sendVideo} className="rounded-lg bg-accent text-white">Send Video <Send className="h-3 w-3 ml-2" /></Button>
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
                    <span className="font-semibold text-accent">Editing message</span>
                    <span className="truncate text-muted-foreground">{editingMessage.content}</span>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => { setEditingMessage(null); setNewMessage(""); }} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                </div>
              ) : replyingTo ? (
                <div className="mb-2 p-2 bg-black/5 dark:bg-white/5 rounded-lg flex items-center justify-between border-l-4 border-accent">
                  <div className="flex flex-col text-sm overflow-hidden">
                    <span className="font-semibold text-accent">Replying to {replyingTo.user}</span>
                    <span className="truncate text-muted-foreground">{replyingTo.content}</span>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => setReplyingTo(null)} className="h-6 w-6"><X className="w-4 h-4" /></Button>
                </div>
              ) : null}
              <div className="flex flex-col bg-background border border-border/50 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary transition-all overflow-hidden">
                
                {recordingState === 'idle' ? (
                  <Input 
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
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
                        <input type="file" multiple ref={fileInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'file')} />
                        <input type="file" multiple accept="image/*" ref={imageInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'image')} />
                        
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-accent hover:bg-accent/10">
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
                            <DropdownMenuItem onClick={() => startVideoRecording()}>
                              <VideoIcon className="w-4 h-4 mr-2" /> Record Video
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>

                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-accent hover:bg-accent/10">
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

                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-accent hover:bg-accent/10">
                          <span className="font-bold text-lg">@</span>
                        </Button>
                      </>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {recordingState === 'preview' ? (
                      <Button onClick={sendRecording} size="sm" className="h-8 rounded-lg bg-accent text-white shadow-sm hover:shadow-md transition-all px-4">
                        Send <Send className="h-3 w-3 ml-2" />
                      </Button>
                    ) : (
                      <Button onClick={() => handleSendMessage()} disabled={!newMessage.trim() && attachments.length === 0} size="sm" className="h-8 rounded-lg bg-accent text-white shadow-sm hover:shadow-md transition-all px-4 disabled:opacity-50">
                        Send <Send className="h-3 w-3 ml-2" />
                      </Button>
                    )}
                    {recordingState === 'idle' && !newMessage.trim() && attachments.length === 0 && (
                      <Button variant="ghost" size="icon" onClick={startRecording} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-accent hover:bg-accent/10">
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
            <div className="flex-1 p-6 overflow-y-auto bg-background flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-[700] text-foreground">Channel Tasks</h3>
                <Button onClick={() => window.location.href = '/tasks'} className="bg-accent hover:bg-accent/90 text-white rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Create Task</Button>
              </div>
              
              {workspaceTasks.length === 0 ? (
                <div className="flex-1 flex items-center justify-center"><div className="text-center text-muted-foreground"><CheckSquare className="w-12 h-12 mx-auto mb-4 opacity-20" /><p>No tasks in this workspace yet.</p></div></div>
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
            <div className="flex-1 p-6 overflow-y-auto bg-background flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-[700] text-foreground">Shared Files</h3>
                <Button onClick={() => fileInputRef.current?.click()} className="bg-accent hover:bg-accent/90 text-white rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Upload File</Button>
              </div>
              
              {(() => {
                const files = messages.flatMap((m: any) => (m.attachments || []).map((a: any) => ({ ...a, from: m.user, time: m.time })));
                return files.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center"><div className="text-center text-muted-foreground"><FileText className="w-12 h-12 mx-auto mb-4 opacity-20" /><p>No files shared in this conversation yet.</p></div></div>
                ) : (
                  <div className="space-y-2">
                    {files.map((f: any, i: number) => (
                      <ResolvedAnchor key={i} value={f.path ?? f.url} className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-card hover:bg-muted/50 transition-colors"><FileText className="w-4 h-4 text-accent" /><span className="text-sm font-medium text-foreground">{f.name}</span><span className="text-xs text-muted-foreground ml-auto">{f.from} · {f.time}</span></ResolvedAnchor>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === 'reports' && (
            <div className="flex-1 p-6 overflow-y-auto bg-background flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-[700] text-foreground">Channel Reports</h3>
                <div className="flex gap-2">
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
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-muted-foreground bg-background">
          Select a conversation to start messaging
        </div>
      )}
      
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

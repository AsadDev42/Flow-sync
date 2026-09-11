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

import { db } from "@/lib/db";
import { copyToClipboard } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { uploadFile } from "@/lib/storage";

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

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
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
      
      const subscription = supabase
        .channel(`public:messages:channel_id=eq.${activeChat.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChat.id}` }, payload => {
          loadMessages(activeChat.id);
          db.channels.updateLastRead(activeChat.id).catch(console.error);
        })
        .subscribe();

      return () => {
        supabase.removeChannel(subscription);
      };
    }
  }, [activeChat]);

  const loadDms = async () => {
    try {
      const data = await db.channels.listDirect(activeWorkspace.id);
      
      const formattedDms = data.map((dm: any) => {
        const otherMember = dm.channel_members?.find((m: any) => m.user_id !== currentUser?.id);
        const name = otherMember?.profiles?.name || dm.name || 'Unknown User';
        const myMember = dm.channel_members?.find((m: any) => m.user_id === currentUser?.id);
        const lastRead = 0;
        const unreadCount = 0;
        return {
          ...dm,
          displayName: name,
          avatar: name.substring(0, 2).toUpperCase(),
          unreadCount
        };
      });
      
      setDms(formattedDms);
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
  const [attachments, setAttachments] = useState<{name: string, type: 'file' | 'image', url: string}[]>([]);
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

  const handleSendMessage = async (content: string = newMessage, type: string = 'text', fileUrl?: string, replyContext?: any) => {
    if (!content.trim() && type === 'text' && attachments.length === 0) return;
    if (!activeChat || !currentUser) return;
    
    try {
      if (editingMessage) {
        await db.messages.update(editingMessage.id, { content });
        setEditingMessage(null);
      } else {
        await db.messages.create({
          channel_id: activeChat.id,
          user_id: currentUser.id,
          content: content,
          message_type: type,
          file_url: fileUrl || (attachments.length > 0 ? attachments[0].url : null),
          file_name: attachments.length > 0 ? attachments[0].name : null,
          parent_id: replyContext?.id || replyingTo?.id || null
        });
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
      toast.success("Message deleted");
      if (activeChat) loadMessages(activeChat.id);
      setMessageToDelete(null);
    } catch (error: any) {
      toast.error("Failed to delete message: " + error.message);
    }
  };

  const handlePinMessage = async (msgId: string, isPinned: boolean) => {
    try {
      await db.messages.update(msgId, { is_pinned: !isPinned });
      toast.success(isPinned ? "Message unpinned" : "Message pinned");
      if (activeChat) loadMessages(activeChat.id);
    } catch (error: any) {
      toast.error("Failed to pin message: " + error.message);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'file' | 'image' = 'file') => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      toast.info(`Uploading ${files.length} file(s)...`);
      const newAttachments = [];
      for (const file of files) {
        const fileExt = file.name.split('.').pop();
        const filePath = `dm-files/${activeWorkspace!.id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
        const publicUrl = await uploadFile(filePath, file, { upsert: false });
        newAttachments.push({ name: file.name, type: type, url: publicUrl });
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
      const filePath = `dm-files/${activeWorkspace!.id}/voice_${Date.now()}.webm`;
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
            <Input placeholder="Search messages..." onChange={() => {}} className="pl-9 bg-background border-border/50 h-9 text-sm text-foreground rounded-xl" />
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
                {dms.map((dm) => (
                  <button 
                    key={dm.id} 
                    onClick={() => setActiveChat(dm)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all text-sm text-left ${activeChat?.id === dm.id ? 'bg-accent/10 text-accent font-[600]' : 'text-muted-foreground font-[500] hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground'}`}
                  >
                    <span className="flex items-center">
                      <div className="relative mr-2">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[8px] bg-accent/20 text-accent">{dm.avatar}</AvatarFallback>
                        </Avatar>
                        <span className={`absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full border border-background bg-green-500`} />
                      </div>
                      <span className={dm.unreadCount > 0 && activeChat?.id !== dm.id ? 'font-bold text-foreground' : ''}>
                        {dm.displayName}
                      </span>
                    </span>
                    {dm.unreadCount > 0 && activeChat?.id !== dm.id && (
                      <Badge variant="default" className="h-5 min-w-5 px-1 flex items-center justify-center rounded-full text-[10px] bg-accent text-white border-0">
                        {dm.unreadCount}
                      </Badge>
                    )}
                  </button>
                ))}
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
                <div key={msg.id} className="flex gap-4 group relative items-start">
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
                          {att.url.match(/\.(jpeg|jpg|gif|png)$/i) ? (
                            <img src={att.url} alt="attachment" className="max-w-xs rounded-lg border border-border/50" />
                          ) : (
                            <a href={att.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 p-2 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors">
                              <FileText className="w-4 h-4 text-accent" />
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
                    <Button variant="ghost" size="icon" onClick={() => setReplyingTo(msg)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Reply className="h-4 w-4" /></Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-xl">
                        <DropdownMenuItem onClick={() => { copyToClipboard(`${window.location.origin}/messages?msg=${msg.id}`).then(() => toast.success("Link copied to clipboard")); }}>Copy Link</DropdownMenuItem>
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
                </div>
              ))}
            </div>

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
                          <Button variant="ghost" size="icon" onClick={() => { setRecordingState('recording'); setRecordingTime(0); }} className="h-8 w-8 text-primary hover:bg-primary/10"><Mic className="w-4 h-4" /></Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-primary hover:bg-primary/10"><Play className="w-4 h-4" /></Button>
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
                            <DropdownMenuItem onClick={() => { setRecordingState('recording'); setRecordingTime(0); }}>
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
              
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <CheckSquare className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>No tasks for this channel yet.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'files' && (
            <div className="flex-1 p-6 overflow-y-auto bg-background flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-[700] text-foreground">Shared Files</h3>
                <Button onClick={() => fileInputRef.current?.click()} className="bg-accent hover:bg-accent/90 text-white rounded-xl shadow-sm"><Plus className="w-4 h-4 mr-2" /> Upload File</Button>
              </div>
              
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>No files shared in this channel yet.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'reports' && (
            <div className="flex-1 p-6 overflow-y-auto bg-background flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-[700] text-foreground">Channel Reports</h3>
                <div className="flex gap-2">
                  <Dialog>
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
                          <Input placeholder="What are you working on today?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Priorities</label>
                          <Input placeholder="Top priorities?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Blockers</label>
                          <Input placeholder="Any blockers?" className="bg-background/50" />
                        </div>
                        <Button className="w-full" onClick={() => toast.success("SOD Report submitted!")}>Submit SOD Report</Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                  
                  <Dialog>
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
                          <Input placeholder="What did you complete?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Pending Tasks</label>
                          <Input placeholder="What's left for tomorrow?" className="bg-background/50" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Hours Worked</label>
                          <Input type="number" placeholder="e.g. 8" className="bg-background/50" />
                        </div>
                        <Button className="w-full" onClick={() => toast.success("EOD Report submitted!")}>Submit EOD Report</Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
              
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>No reports submitted yet.</p>
                </div>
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

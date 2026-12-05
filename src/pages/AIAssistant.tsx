import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bot, Sparkles, Send, FileText, Zap, Search, Plus, MessageSquare, MoreHorizontal, Edit2, Trash2, Settings2, CheckCircle2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { useWorkspace } from "@/contexts/WorkspaceContext";

interface ChatMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
}

interface Chat {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: Date;
}

interface AIProvider {
  id: string;
  name: string;
  connected: boolean;
  apiKey: string;
  enabled: boolean;
}

export default function AIAssistant() {
  const { toast } = useToast();
  const { activeWorkspace } = useWorkspace();
  
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  
  const [providers, setProviders] = useState<AIProvider[]>([
    { id: "openai", name: "OpenAI (GPT)", connected: false, apiKey: "", enabled: true },
    { id: "claude", name: "Claude", connected: false, apiKey: "", enabled: false },
    { id: "gemini", name: "Gemini", connected: false, apiKey: "", enabled: false },
    { id: "grok", name: "Grok", connected: false, apiKey: "", enabled: false },
    { id: "deepseek", name: "DeepSeek", connected: false, apiKey: "", enabled: false },
    { id: "perplexity", name: "Perplexity", connected: false, apiKey: "", enabled: false },
    { id: "custom", name: "Custom Provider", connected: false, apiKey: "", enabled: false }
  ]);
  const [defaultProviderId, setDefaultProviderId] = useState("openai");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<any>(null);
  const [isActionDialogOpen, setIsActionDialogOpen] = useState(false);

  useEffect(() => {
    if (!activeWorkspace?.id) return;
    fetchChats();
  }, [activeWorkspace?.id]);

  const fetchChats = async () => {
    try {
      setLoading(true);
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user || !activeWorkspace) {
        loadLocalChats();
        return;
      }

      const { data: conversations, error } = await backendDb.from('ai_conversations')
        .select('*')
        .eq('workspace_id', activeWorkspace.id)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        // Table may not exist yet — fall back to localStorage
        console.warn('ai_conversations table not available, using localStorage:', error.message);
        loadLocalChats();
        return;
      }

      if (conversations && conversations.length > 0) {
        const formatted = conversations.map((c: any) => ({
          id: c.id,
          title: c.title,
          updatedAt: new Date(c.created_at),
          messages: []
        }));
        setChats(formatted);
        if (!activeChatId) {
          setActiveChatId(formatted[0].id);
        }
      } else {
        handleNewChat();
      }
    } catch (err: any) {
      console.warn('AI conversations fetch error, falling back to localStorage:', err);
      loadLocalChats();
    } finally {
      setLoading(false);
    }
  };

  const loadLocalChats = () => {
    const saved = localStorage.getItem('onehive_ai_chats');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setChats(parsed.map((c: any) => ({ ...c, updatedAt: new Date(c.updatedAt) })));
        if (parsed.length > 0 && !activeChatId) setActiveChatId(parsed[0].id);
        return;
      } catch (e) {
        // ignore parse errors
      }
    }
    // Create a default local chat
    const newChat: Chat = {
      id: `local-${Date.now()}`,
      title: "New Chat",
      updatedAt: new Date(),
      messages: [{ role: "assistant", content: "Hi! How can I help you today?" }]
    };
    setChats([newChat]);
    setActiveChatId(newChat.id);
  };

  const saveLocalChats = (updatedChats: Chat[]) => {
    localStorage.setItem('onehive_ai_chats', JSON.stringify(updatedChats));
  };

  useEffect(() => {
    if (activeChatId) {
      fetchMessages(activeChatId);
    }
  }, [activeChatId]);

  const fetchMessages = async (chatId: string) => {
    // Skip local chats — messages are already in state
    if (chatId.startsWith('local-')) return;
    try {
      const { db: backendDb } = await import('@/lib/backend');
      const { data, error } = await backendDb.from('ai_messages')
        .select('*')
        .eq('conversation_id', chatId)
        .order('created_at', { ascending: true });

      if (error) {
        console.warn('ai_messages not available:', error.message);
        return;
      }

      if (data) {
        setChats(prev => prev.map(c => {
          if (c.id === chatId) {
            return {
              ...c,
              messages: data.length ? data.map((m: any) => ({ id: m.id, role: m.role as any, content: m.content })) : [{ role: "assistant", content: "Hi! How can I help you today?" }]
            };
          }
          return c;
        }));
      }
    } catch (err) {
      console.warn('fetchMessages error:', err);
    }
  };

  const activeChat = chats.find(c => c.id === activeChatId) || chats[0] || null;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeChat?.messages]);

  const suggestions = [
    { icon: FileText, text: "Summarize today's marketing meeting" },
    { icon: Zap, text: "Find Overdue Tasks" },
    { icon: Search, text: "Generate Team Summary" },
    { icon: Sparkles, text: "Find Delayed Projects" }
  ];

  const handleNewChat = async () => {
    const newChat: Chat = {
      id: `local-${Date.now()}`,
      title: "New Chat",
      updatedAt: new Date(),
      messages: [{ role: "assistant", content: "Hi! How can I help you today?" }]
    };

    // Try the backend first, fall back to local
    try {
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();
      if (user && activeWorkspace) {
        const { data, error } = await backendDb.from('ai_conversations').insert({
          workspace_id: activeWorkspace.id,
          user_id: user.id,
          title: "New Chat"
        }).select().single();
        if (!error && data) {
          newChat.id = (data as any).id;
          newChat.title = (data as any).title;
          newChat.updatedAt = new Date((data as any).created_at);
        }
      }
    } catch (err) {
      // silently use local chat
    }

    const updated = [newChat, ...chats];
    setChats(updated);
    setActiveChatId(newChat.id);
    saveLocalChats(updated);
  };

  const handleRenameChat = async (id: string) => {
    const newTitle = prompt("Enter new chat name:");
    if (!newTitle) return;
    const updated = chats.map(c => c.id === id ? { ...c, title: newTitle } : c);
    setChats(updated);
    saveLocalChats(updated);
    try {
      const { db: backendDb } = await import('@/lib/backend');
      await backendDb.from('ai_conversations').update({ title: newTitle }).eq('id', id);
    } catch (err) {
      // silently ignore if table doesn't exist
    }
  };

  const handleDeleteChat = async (id: string) => {
    if (!confirm("Are you sure you want to delete this chat?")) return;
    const remaining = chats.filter(c => c.id !== id);
    if (remaining.length === 0) {
      handleNewChat();
    } else {
      setChats(remaining);
      saveLocalChats(remaining);
      if (activeChatId === id) setActiveChatId(remaining[0]?.id || null);
    }
    try {
      const { db: backendDb } = await import('@/lib/backend');
      await backendDb.from('ai_conversations').delete().eq('id', id);
    } catch (err) {
      // silently ignore
    }
  };

  const handleSend = async (text: string) => {
    if (!text.trim() || !activeChat) return;
    
    const isFirstUserMessage = activeChat.messages.filter(m => m.role === 'user').length === 0;
    const newTitle = isFirstUserMessage ? text.substring(0, 40) + (text.length > 40 ? '...' : '') : activeChat.title;
    const userMsg: ChatMessage = { role: "user", content: text };
    
    const updatedChats = chats.map(c => {
      if (c.id === activeChat.id) {
        return { ...c, title: newTitle, messages: [...c.messages, userMsg], updatedAt: new Date() };
      }
      return c;
    });
    setChats(updatedChats);
    saveLocalChats(updatedChats);
    setInputValue("");

    // Generate AI response
    try {
      const { generateAIResponse } = await import('@/lib/ai');
      let aiResponseText = await generateAIResponse(text, activeWorkspace.id);
      
      // Parse for action block
      const jsonMatch = aiResponseText.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch) {
        try {
          const actionData = JSON.parse(jsonMatch[1]);
          setPendingAction(actionData);
          setIsActionDialogOpen(true);
          aiResponseText = aiResponseText.replace(/```json\n[\s\S]*?\n```/, '').trim();
        } catch (e) {}
      }

      const aiMsg: ChatMessage = { role: "assistant", content: aiResponseText };
      setChats(prev => {
        const updated = prev.map(c => {
          if (c.id === activeChat.id) {
            return { ...c, messages: [...c.messages, aiMsg] };
          }
          return c;
        });
        saveLocalChats(updated);
        return updated;
      });

      // Silently try to save to the backend
      import('@/lib/backend').then(({ db: backendDb }) => {
        if (!activeChat.id.startsWith('local-')) {
          backendDb.from('ai_messages').insert([
            { conversation_id: activeChat.id, role: 'user', content: text },
            { conversation_id: activeChat.id, role: 'assistant', content: aiResponseText }
          ]).then(() => {});
          if (isFirstUserMessage) {
            backendDb.from('ai_conversations').update({ title: newTitle }).eq('id', activeChat.id).then(() => {});
          }
        }
      }).catch(() => {});
    } catch (err: any) {
      toast({ title: "AI Error", description: err.message, variant: "destructive" });
      const errorMsg: ChatMessage = { role: "assistant", content: `Error: ${err.message}` };
      setChats(prev => {
        const updated = prev.map(c => {
          if (c.id === activeChat.id) {
            return { ...c, messages: [...c.messages, errorMsg] };
          }
          return c;
        });
        saveLocalChats(updated);
        return updated;
      });
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    try {
      if (pendingAction.action === 'create_task') {
        const { db } = await import('@/lib/db');
        await db.tasks.create({
          title: pendingAction.payload.title,
          description: pendingAction.payload.description,
          workspace_id: activeWorkspace?.id,
          project_id: pendingAction.payload.project_id || null, // Might fail if strict foreign key and null
          status: 'To Do'
        });
        toast({ description: "Task created successfully!" });
      } else if (pendingAction.action === 'schedule_meeting') {
        const { db } = await import('@/lib/db');
        const { db: backendDb } = await import('@/lib/backend');
        const { data: { user } } = await backendDb.auth.getUser();
        await db.calendar.create({
          title: pendingAction.payload.title,
          description: pendingAction.payload.description,
          start_time: pendingAction.payload.start_time || new Date().toISOString(),
          end_time: pendingAction.payload.end_time || new Date(Date.now() + 30*60000).toISOString(),
          workspace_id: activeWorkspace?.id,
          created_by: user?.id
        }, []);
        toast({ description: "Meeting scheduled successfully!" });
      } else if (pendingAction.action === 'create_reminder') {
        const { db: backendDb } = await import('@/lib/backend');
        const { data: { user } } = await backendDb.auth.getUser();
        await backendDb.from('reminders').insert({
          workspace_id: activeWorkspace?.id,
          user_id: user?.id,
          title: pendingAction.payload.title,
          description: pendingAction.payload.description || '',
          due_date: pendingAction.payload.due_date || new Date().toISOString().split('T')[0],
          due_time: pendingAction.payload.due_time || null,
          category: pendingAction.payload.category || 'Personal',
        });
        toast({ description: "Reminder created successfully!" });
      } else {
        toast({ description: "Unsupported action requested by AI.", variant: "destructive" });
      }
    } catch (e: any) {
      toast({ description: "Failed to execute action: " + e.message, variant: "destructive" });
    }
    setIsActionDialogOpen(false);
    setPendingAction(null);
  };

  const handleConnectProvider = (id: string, key: string) => {
    const updated = providers.map(p => {
      if (p.id === id) {
        return { ...p, connected: true, apiKey: key, enabled: true };
      }
      return p;
    });
    setProviders(updated);
    localStorage.setItem('onehive_ai_providers', JSON.stringify(updated));
    toast({ title: "Connection Successful", description: "AI Provider connected successfully." });
  };

  const toggleProvider = (id: string, enabled: boolean) => {
    const updated = providers.map(p => p.id === id ? { ...p, enabled } : p);
    setProviders(updated);
    localStorage.setItem('onehive_ai_providers', JSON.stringify(updated));
  };

  const disconnectProvider = (id: string) => {
    const updated = providers.map(p => p.id === id ? { ...p, connected: false, apiKey: "", enabled: false } : p);
    setProviders(updated);
    localStorage.setItem('onehive_ai_providers', JSON.stringify(updated));
  };

  useEffect(() => {
    const saved = localStorage.getItem('onehive_ai_providers');
    if (saved) {
      try {
        setProviders(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  const filteredChats = chats.filter(c => c.title.toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className="h-[calc(100vh-4rem)] md:h-[calc(100vh-6rem)] -m-4 md:-m-8 flex flex-col md:flex-row bg-background overflow-hidden border-t border-border/40">
      
      {/* Sidebar - Chat History */}
      <div className="w-full md:w-64 lg:w-72 border-r border-border/40 bg-background/50 flex flex-col h-full shrink-0">
        <div className="p-4 space-y-4">
          <Button onClick={handleNewChat} className="w-full justify-start gap-2 shadow-sm bg-primary/5 hover:bg-primary/10 text-primary border border-primary/20">
            <Plus className="w-4 h-4" /> New Chat
          </Button>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input 
              placeholder="Search chats..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 bg-background border-border/40 focus-visible:ring-1 focus-visible:ring-primary/50 shadow-sm"
            />
          </div>
        </div>
        
        <ScrollArea className="flex-1 px-3">
          <div className="space-y-1 pb-4">
            {filteredChats.map(chat => (
              <div 
                key={chat.id}
                className={`group flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${activeChatId === chat.id ? 'bg-primary/10 text-primary font-medium shadow-sm border border-primary/10' : 'hover:bg-primary/5 text-foreground/80 hover:text-foreground border border-transparent'}`}
                onClick={() => setActiveChatId(chat.id)}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <MessageSquare className={`w-4 h-4 shrink-0 ${activeChatId === chat.id ? 'text-primary' : 'text-muted-foreground group-hover:text-primary/70'}`} />
                  <span className="text-sm truncate">{chat.title}</span>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" className="w-6 h-6 opacity-0 group-hover:opacity-100 shrink-0 h-6 w-6 p-0 hover:bg-background/80">
                      <MoreHorizontal className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleRenameChat(chat.id); }}>
                      <Edit2 className="w-4 h-4 mr-2" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-red-500 focus:text-red-600 focus:bg-red-500/10" onClick={(e) => { e.stopPropagation(); handleDeleteChat(chat.id); }}>
                      <Trash2 className="w-4 h-4 mr-2" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </div>
        </ScrollArea>

        <div className="p-4 border-t border-border/40">
          <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
            <DialogTrigger asChild>
              <Button variant="ghost" className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/50">
                <Settings2 className="w-4 h-4" /> AI Integrations
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px] h-[80vh] flex flex-col">
              <DialogHeader>
                <DialogTitle>AI Integrations</DialogTitle>
              </DialogHeader>
              <ScrollArea className="flex-1 pr-4">
                <div className="space-y-6 py-4">
                  <div className="space-y-4">
                    <Label>Default AI Model</Label>
                    <Select value={defaultProviderId} onValueChange={setDefaultProviderId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select default model" />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.filter(p => p.enabled).map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-4">
                    <Label>Available Providers</Label>
                    <div className="grid gap-4">
                      {providers.map(provider => (
                        <div key={provider.id} className="flex flex-col gap-3 p-4 rounded-xl border border-border/50 bg-background/50">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Bot className="w-5 h-5 text-primary" />
                              <span className="font-medium text-foreground">{provider.name}</span>
                              {provider.connected && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                            </div>
                            <Switch 
                              checked={provider.enabled} 
                              disabled={!provider.connected}
                              onCheckedChange={(c) => toggleProvider(provider.id, c)}
                            />
                          </div>
                          {!provider.connected ? (
                            <div className="flex gap-2">
                              <Input 
                                type="password" 
                                placeholder="Enter API Key..." 
                                className="h-8 text-xs"
                                id={`api-key-${provider.id}`}
                              />
                              <Button 
                                size="sm" 
                                className="h-8 text-xs shrink-0"
                                onClick={() => {
                                  const input = document.getElementById(`api-key-${provider.id}`) as HTMLInputElement;
                                  if (input?.value) {
                                    handleConnectProvider(provider.id, input.value);
                                  } else {
                                    toast({ title: "Error", description: "Please enter an API key.", variant: "destructive" });
                                  }
                                }}
                              >
                                Connect
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-muted-foreground">Connected via API Key (••••••••)</span>
                                <Button 
                                  variant="ghost" 
                                  size="sm" 
                                  className="h-6 px-2 text-xs text-red-500 hover:text-red-600 hover:bg-red-500/10"
                                  onClick={() => disconnectProvider(provider.id)}
                                >
                                Disconnect
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </ScrollArea>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col relative bg-background">
        
        <div className="h-16 border-b border-border bg-background flex items-center px-6 gap-4 relative z-10 shrink-0 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center text-accent border border-accent/20 shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-foreground">{providers.find(p => p.id === defaultProviderId)?.name || "AI Assistant"}</h2>
            <p className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> Workspace Context Enabled
            </p>
          </div>
        </div>

        <ScrollArea className="flex-1 p-6 relative z-10">
          <div className="max-w-3xl mx-auto space-y-8 pb-4">
            {activeChat?.messages.map((msg, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
              >
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-sm border ${
                  msg.role === 'assistant' 
                    ? 'bg-accent/10 text-accent border-accent/20' 
                    : 'bg-background text-foreground border-border/50'
                }`}>
                  {msg.role === 'assistant' ? <Bot className="w-5 h-5" /> : 'U'}
                </div>
                <div className={`py-2 max-w-[85%] ${
                  msg.role === 'assistant' 
                    ? 'text-foreground whitespace-pre-wrap' 
                    : 'bg-primary text-primary-foreground px-5 py-3 rounded-2xl rounded-tr-sm shadow-md'
                }`}>
                  <p className="text-[15px] leading-relaxed">{msg.content}</p>
                </div>
              </motion.div>
            ))}
            <div ref={scrollRef} />

            {activeChat?.messages.length === 1 && (
              <div className="grid sm:grid-cols-2 gap-4 mt-8">
                {suggestions.map((s, i) => (
                  <motion.button
                    key={i}
                    onClick={() => handleSend(s.text)}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1 + 0.3 }}
                    className="p-5 rounded-2xl border border-border/50 bg-background hover:bg-primary/5 hover:border-primary/30 text-left transition-all flex flex-col gap-4 group shadow-sm hover:shadow-md relative overflow-hidden"
                  >
                    <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent group-hover:bg-accent group-hover:text-accent-foreground flex items-center justify-center transition-colors relative z-10 shadow-sm border border-accent/20 group-hover:border-transparent">
                      <s.icon className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-medium text-foreground/80 group-hover:text-foreground relative z-10">{s.text}</span>
                  </motion.button>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="p-6 bg-background relative z-10 shrink-0 border-t border-border">
          <div className="max-w-3xl mx-auto relative shadow-sm rounded-2xl bg-background border border-border/50 focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all">
            <Input 
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(inputValue);
                }
              }}
              placeholder="Message AI Assistant..." 
              className="h-16 pl-6 pr-16 rounded-2xl bg-transparent border-none focus-visible:ring-0 shadow-none text-base"
            />
            <Button 
              onClick={() => handleSend(inputValue)}
              size="icon" 
              className="absolute right-3 top-3 w-10 h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-all"
              disabled={!inputValue.trim()}
            >
              <Send className="w-5 h-5" />
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground mt-4 flex items-center justify-center gap-1.5 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-primary/70" /> AI can make mistakes. Verify important information.
          </p>
        </div>
      </div>

      <AlertDialog open={isActionDialogOpen} onOpenChange={setIsActionDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>AI Action Confirmation</AlertDialogTitle>
            <AlertDialogDescription>
              The AI wants to perform the following action:
              <br/><br/>
              <strong>Action:</strong> {pendingAction?.action}<br/>
              <pre className="mt-2 bg-muted p-2 rounded-md text-xs overflow-x-auto">
                {JSON.stringify(pendingAction?.payload, null, 2)}
              </pre>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingAction(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executePendingAction}>Execute Action</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

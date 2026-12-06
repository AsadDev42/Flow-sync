import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Bot,
  Sparkles,
  Send,
  Search,
  Plus,
  MessageSquare,
  MoreHorizontal,
  Edit2,
  Trash2,
  AlarmClock,
  Palmtree,
  Timer,
  Sun,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { db as backendDb } from "@/lib/backend";
import { askAssistant, assistantMode, type AssistantAction } from "@/lib/aiAssistant";
import type { AIConversation } from "@/lib/database.types";
import AiMessageBubble from "@/components/ai/AiMessageBubble";
import AssistantStatusBanner from "@/components/ai/AssistantStatusBanner";
import AiSuggestionChips from "@/components/ai/AiSuggestionChips";

interface UiMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  source?: "local-data" | "model";
}

const SUGGESTIONS = [
  { icon: AlarmClock, label: "Show overdue tasks", query: "Show overdue tasks" },
  { icon: Palmtree, label: "Who is on leave today?", query: "Who is on leave today?" },
  { icon: Timer, label: "How much time did I track this week?", query: "How much time did I track this week?" },
  { icon: Sun, label: "What needs my attention today?", query: "What needs my attention today?" },
];

const ACTION_LABELS: Record<AssistantAction["action"], string> = {
  create_task: "Create a task",
  create_reminder: "Create a reminder",
  schedule_meeting: "Schedule a meeting",
};

function humanizeKey(key: string): string {
  return key
    .replace(/_id$/, "")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

/** Readable one-line-per-field summary of an action payload (no raw JSON). */
function actionSummary(action: AssistantAction): { label: string; value: string }[] {
  return Object.entries(action.payload)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([key, value]) => {
      let display = String(value);
      if (key.endsWith("_date") || key.endsWith("_time")) {
        const d = new Date(value);
        if (!Number.isNaN(d.getTime())) {
          display = key.endsWith("_date")
            ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
            : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        }
      }
      return { label: humanizeKey(key), value: display };
    });
}

export default function AIAssistant() {
  const { toast } = useToast();
  const { activeWorkspace } = useWorkspace();
  const reduceMotion = useReducedMotion();
  const mode = assistantMode();

  const [userId, setUserId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [loadingConversations, setLoadingConversations] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);

  const [renameTarget, setRenameTarget] = useState<AIConversation | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AIConversation | null>(null);

  const [pendingAction, setPendingAction] = useState<AssistantAction | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const workspaceId = activeWorkspace?.id;
  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  // ── Load user + conversations (db.ai only — no localStorage) ─────────────
  const loadConversations = useCallback(async () => {
    if (!workspaceId) return;
    setLoadingConversations(true);
    setConversationsError(null);
    try {
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user) {
        setConversations([]);
        setConversationsError("You are not signed in, so conversations can't be loaded.");
        return;
      }
      setUserId(user.id);
      const rows = await db.ai.listConversations(user.id, workspaceId);
      setConversations(rows);
      setActiveId((prev) => (prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? null));
    } catch (err: any) {
      setConversationsError(err?.message ?? "Failed to load conversations.");
    } finally {
      setLoadingConversations(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // ── Load messages for the selected conversation ──────────────────────────
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    db.ai
      .listMessages(activeId)
      .then((rows) => {
        if (cancelled) return;
        setMessages(
          rows.map((m) => ({
            id: m.id,
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
            source: m.role === "user" ? undefined : mode === "model" ? "model" : "local-data",
          })),
        );
      })
      .catch((err: any) => {
        if (cancelled) return;
        setMessages([]);
        toast({
          title: "Couldn't load messages",
          description: err?.message ?? "Failed to load this conversation.",
          variant: "destructive",
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
    // mode is stable for the session; only the conversation drives reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, sending, reduceMotion]);

  // ── Conversations: create / rename / delete ──────────────────────────────
  const handleNewChat = async () => {
    if (!userId || !workspaceId) return;
    // Don't stack empty "New Chat" rows — if the selected one is still
    // empty, just focus the composer.
    const activeIsEmptyNew =
      activeConversation &&
      (activeConversation.title ?? "New Chat") === "New Chat" &&
      messages.length === 0;
    if (activeIsEmptyNew) {
      inputRef.current?.focus();
      return;
    }
    try {
      const created = await db.ai.createConversation({
        workspace_id: workspaceId,
        user_id: userId,
        title: "New Chat",
      });
      setConversations((prev) => [created, ...prev]);
      setActiveId(created.id);
      setMessages([]);
      inputRef.current?.focus();
    } catch (err: any) {
      toast({
        title: "Couldn't create chat",
        description: err?.message ?? "Failed to create a new conversation.",
        variant: "destructive",
      });
    }
  };

  const handleRename = async () => {
    if (!renameTarget) return;
    const title = renameValue.trim();
    if (!title) return;
    try {
      const updated = await db.ai.updateConversation(renameTarget.id, { title });
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? { ...c, title: updated.title } : c)));
    } catch (err: any) {
      toast({
        title: "Couldn't rename chat",
        description: err?.message ?? "Failed to rename the conversation.",
        variant: "destructive",
      });
    } finally {
      setRenameTarget(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await db.ai.deleteConversation(targetId);
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== targetId);
        if (activeId === targetId) {
          setActiveId(remaining[0]?.id ?? null);
          if (remaining.length === 0) setMessages([]);
        }
        return remaining;
      });
      toast({ description: "Conversation deleted." });
    } catch (err: any) {
      toast({
        title: "Couldn't delete chat",
        description: err?.message ?? "Failed to delete the conversation.",
        variant: "destructive",
      });
    }
  };

  // ── Sending ──────────────────────────────────────────────────────────────
  const handleSend = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending || !userId || !workspaceId) return;

    let conversationId = activeId;
    let conversation = activeConversation;

    // No conversation yet (e.g. first ever visit) — create a real row first.
    if (!conversationId) {
      try {
        const created = await db.ai.createConversation({
          workspace_id: workspaceId,
          user_id: userId,
          title: "New Chat",
        });
        setConversations((prev) => [created, ...prev]);
        setActiveId(created.id);
        conversationId = created.id;
        conversation = created;
      } catch (err: any) {
        toast({
          title: "Couldn't start a chat",
          description: err?.message ?? "Failed to create a conversation.",
          variant: "destructive",
        });
        return;
      }
    }

    const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
    const isFirstUserMessage = messages.filter((m) => m.role === "user").length === 0;

    const userMsg: UiMessage = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setSending(true);

    try {
      const persistedUser = await db.ai.addMessage({
        conversation_id: conversationId,
        user_id: userId,
        role: "user",
        content: text,
      });
      setMessages((prev) =>
        prev.map((m) => (m === userMsg ? { ...m, id: persistedUser.id } : m)),
      );

      if (isFirstUserMessage) {
        const title = text.length > 40 ? `${text.slice(0, 40)}…` : text;
        try {
          await db.ai.updateConversation(conversationId, { title });
          setConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? { ...c, title } : c)),
          );
        } catch {
          // Title is a nicety — a failed rename must not fail the send.
        }
      }

      const reply = await askAssistant(text, { workspaceId, userId, history });

      const assistantMsg: UiMessage = {
        role: "assistant",
        content: reply.text,
        source: reply.source,
      };
      const persistedAssistant = await db.ai.addMessage({
        conversation_id: conversationId,
        user_id: userId,
        role: "assistant",
        content: reply.text,
      });
      setMessages((prev) => [...prev, { ...assistantMsg, id: persistedAssistant.id }]);

      if (reply.action) {
        setPendingAction(reply.action);
      }
    } catch (err: any) {
      // Honest inline error, styled as an assistant message — never swallowed.
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err?.message ?? "Something went wrong while answering. Please try again.",
          source: mode === "model" ? "model" : "local-data",
        },
      ]);
    } finally {
      setSending(false);
    }
    void conversation;
  };

  // ── Action execution (only after explicit confirmation) ─────────────────
  const executePendingAction = async () => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action || !userId || !workspaceId) return;
    const payload = action.payload;
    try {
      if (action.action === "create_task") {
        let projectId: string | undefined = payload.project_id;
        if (!projectId) {
          const projects = await db.projects.list(workspaceId);
          if (!projects || projects.length === 0) {
            toast({
              title: "No project yet",
              description: "Create a project first",
              variant: "destructive",
            });
            return;
          }
          projectId = projects[0].id;
        }
        await db.tasks.create({
          title: payload.title,
          description: payload.description,
          workspace_id: workspaceId,
          project_id: projectId,
          status: "To Do",
        });
        toast({ description: "Task created successfully!" });
      } else if (action.action === "create_reminder") {
        await db.reminders.create({
          workspace_id: workspaceId,
          user_id: userId,
          title: payload.title,
          description: "",
          due_date: payload.due_date || new Date().toISOString().split("T")[0],
          category: "Personal",
        });
        toast({ description: "Reminder created successfully!" });
      } else if (action.action === "schedule_meeting") {
        const now = Date.now();
        await db.calendar.create(
          {
            title: payload.title,
            description: payload.description,
            start_time: payload.start_time || new Date(now).toISOString(),
            end_time: payload.end_time || new Date(now + 30 * 60000).toISOString(),
            workspace_id: workspaceId,
            created_by: userId,
          },
          [],
        );
        toast({ description: "Meeting scheduled successfully!" });
      } else {
        toast({ description: "Unsupported action requested by the assistant.", variant: "destructive" });
      }
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: err?.message ?? "Failed to execute the action.",
        variant: "destructive",
      });
    }
  };

  const filteredConversations = conversations.filter((c) =>
    (c.title ?? "New Chat").toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const statusLine =
    mode === "local-demo" ? "Demo assistant · workspace data" : "Model connected · workspace context";
  const footerNote =
    mode === "local-demo"
      ? "Answers are computed from workspace data in demo mode — no AI model is connected yet."
      : "Answers come from the connected model, grounded in workspace data. AI can make mistakes in model mode — verify important information.";

  const showEmptyState = activeId !== null && !loadingMessages && messages.length === 0 && !sending;

  return (
    <div className="h-[calc(100vh-4rem)] md:h-[calc(100vh-6rem)] -m-4 md:-m-8 flex flex-col md:flex-row bg-background overflow-hidden border-t border-border/40">
      {/* Sidebar — conversation list */}
      <div className="w-full md:w-64 lg:w-72 border-r border-border/40 bg-background/50 flex flex-col h-full shrink-0">
        <div className="p-4 space-y-4">
          <Button
            onClick={handleNewChat}
            className="w-full justify-start gap-2 shadow-sm bg-primary/5 hover:bg-primary/10 text-primary border border-primary/20"
          >
            <Plus className="w-4 h-4" /> New Chat
          </Button>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 bg-background border-border/40 focus-visible:ring-1 focus-visible:ring-primary/50 shadow-sm"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 px-3">
          <div className="space-y-1 pb-4">
            {loadingConversations ? (
              <div className="space-y-2 px-1 py-1" aria-label="Loading conversations">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-9 w-full rounded-lg" />
                ))}
              </div>
            ) : conversationsError ? (
              <div className="px-3 py-6 text-center space-y-3">
                <p className="text-sm text-destructive">{conversationsError}</p>
                <Button variant="outline" size="sm" onClick={loadConversations}>
                  Try again
                </Button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-3 py-8 text-center">
                <MessageSquare className="w-6 h-6 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No conversations yet</p>
                <p className="text-xs text-muted-foreground mt-1">Start a new chat to ask about your workspace.</p>
              </div>
            ) : filteredConversations.length === 0 ? (
              <p className="px-3 py-6 text-sm text-muted-foreground text-center">
                No chats match “{searchQuery}”.
              </p>
            ) : (
              filteredConversations.map((chat) => (
                <div
                  key={chat.id}
                  className={`group flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                    activeId === chat.id
                      ? "bg-primary/10 text-primary font-medium shadow-sm border border-primary/10"
                      : "hover:bg-primary/5 text-foreground/80 hover:text-foreground border border-transparent"
                  }`}
                  onClick={() => setActiveId(chat.id)}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <MessageSquare
                      className={`w-4 h-4 shrink-0 ${activeId === chat.id ? "text-primary" : "text-muted-foreground group-hover:text-primary/70"}`}
                    />
                    <span className="text-sm truncate">{chat.title ?? "New Chat"}</span>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-6 h-6 opacity-0 group-hover:opacity-100 shrink-0 p-0 hover:bg-background/80"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenameTarget(chat);
                          setRenameValue(chat.title ?? "");
                        }}
                      >
                        <Edit2 className="w-4 h-4 mr-2" /> Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive focus:bg-destructive/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(chat);
                        }}
                      >
                        <Trash2 className="w-4 h-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        <div className="p-4 border-t border-border/40">
          <AssistantStatusBanner mode={mode} />
        </div>
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col relative bg-background min-h-0">
        <div className="h-16 border-b border-border bg-background flex items-center px-6 gap-4 relative z-10 shrink-0 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-foreground">Flow-sync AI Assistant</h2>
            <p className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              {statusLine}
            </p>
          </div>
        </div>

        <ScrollArea className="flex-1 p-6 relative z-10">
          <div className="max-w-3xl mx-auto space-y-6 pb-4">
            {activeId === null && !loadingConversations ? (
              <div className="text-center py-16 space-y-3">
                <Bot className="w-10 h-10 mx-auto text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  No conversation selected. Start a new chat to ask about your workspace.
                </p>
                <Button onClick={handleNewChat} className="gap-2">
                  <Plus className="w-4 h-4" /> New Chat
                </Button>
              </div>
            ) : loadingMessages ? (
              <div className="space-y-4" aria-label="Loading messages">
                <Skeleton className="h-10 w-2/3 rounded-2xl" />
                <Skeleton className="h-10 w-1/2 rounded-2xl ml-auto" />
                <Skeleton className="h-10 w-3/5 rounded-2xl" />
              </div>
            ) : (
              <>
                {messages.map((msg, i) => (
                  <AiMessageBubble
                    key={msg.id ?? `local-${i}`}
                    role={msg.role}
                    content={msg.content}
                    source={msg.role === "assistant" ? msg.source : undefined}
                  />
                ))}

                {sending && (
                  <motion.div
                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="flex gap-3"
                    aria-label="Assistant is typing"
                  >
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border bg-primary/10 text-primary border-primary/20">
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1.5 py-3">
                      {[0, 1, 2].map((dot) => (
                        <motion.span
                          key={dot}
                          className="w-2 h-2 rounded-full bg-muted-foreground"
                          animate={reduceMotion ? { opacity: [0.4, 1, 0.4] } : { y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
                          transition={{ duration: 0.9, repeat: Infinity, delay: dot * 0.15, ease: "easeInOut" }}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}

                {showEmptyState && (
                  <div className="space-y-6 pt-4">
                    <div className="text-center space-y-2">
                      <h3 className="text-lg font-semibold text-foreground">Hi! How can I help you today?</h3>
                      <p className="text-sm text-muted-foreground">
                        Ask about tasks, leave, time tracking and meetings — or try one of these:
                      </p>
                    </div>
                    <AiSuggestionChips suggestions={SUGGESTIONS} onSelect={(q) => handleSend(q)} disabled={sending} />
                  </div>
                )}
                <div ref={scrollRef} />
              </>
            )}
          </div>
        </ScrollArea>

        <div className="p-6 bg-background relative z-10 shrink-0 border-t border-border">
          <div className="max-w-3xl mx-auto relative shadow-sm rounded-2xl bg-background border border-border/50 focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all">
            <Input
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(inputValue);
                }
              }}
              placeholder="Message Flow-sync AI Assistant..."
              className="h-16 pl-6 pr-16 rounded-2xl bg-transparent border-none focus-visible:ring-0 shadow-none text-base"
            />
            <Button
              onClick={() => handleSend(inputValue)}
              aria-label="Send to AI Assistant"
              size="icon"
              className="absolute right-3 top-3 w-10 h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-all"
              disabled={!inputValue.trim() || sending}
            >
              <Send className="w-5 h-5" />
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground mt-4 flex items-center justify-center gap-1.5 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-primary/70" /> {footerNote}
          </p>
        </div>
      </div>

      {/* Rename — proper Dialog (no window.prompt) */}
      <Dialog open={renameTarget !== null} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleRename();
              }
            }}
            placeholder="Chat name"
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleRename} disabled={!renameValue.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete — AlertDialog confirm (no window.confirm) */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title ?? "New Chat"}” and all of its messages will be permanently deleted. This can't be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AI action confirmation — executes only on confirm */}
      <AlertDialog open={pendingAction !== null} onOpenChange={(open) => !open && setPendingAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm assistant action</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>The assistant wants to do the following. Nothing happens until you confirm.</p>
                {pendingAction && (
                  <div className="rounded-lg border border-border bg-muted/50 p-3 space-y-1.5">
                    <p className="text-sm font-medium text-foreground">{ACTION_LABELS[pendingAction.action]}</p>
                    {actionSummary(pendingAction).map((row) => (
                      <p key={row.label} className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{row.label}:</span> {row.value}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingAction(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executePendingAction}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

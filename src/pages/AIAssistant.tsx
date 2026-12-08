import AssistantTaskDestination from "@/components/ai/AssistantTaskDestination";
import { localDateKey } from "@/lib/time";
import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  PanelLeft,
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
            ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? { timeZone: "UTC" } : {}) })
            : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        }
      }
      return { label: humanizeKey(key), value: display };
    });
}

export default function AIAssistant() {
  const { activeWorkspace, userRole, isLoadingWorkspaces } = useWorkspace();
  if (isLoadingWorkspaces) return <p role="status">Loading assistant access…</p>;
  if (userRole === "Client") return <section className="space-y-2 py-4">
    <h1 className="text-xl font-semibold">AI Assistant</h1>
    <p className="text-sm text-muted-foreground">The AI Assistant isn’t available to guest accounts.</p>
  </section>;
  return <WorkspaceAssistant key={activeWorkspace?.id ?? "no-workspace"} />;
}

function WorkspaceAssistant() {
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chatActionsId, setChatActionsId] = useState<string | null>(null);

  const [loadingConversations, setLoadingConversations] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [messageLoadAttempt, setMessageLoadAttempt] = useState(0);
  const [sending, setSending] = useState(false);

  const [renameTarget, setRenameTarget] = useState<AIConversation | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AIConversation | null>(null);

  const [pendingAction, setPendingAction] = useState<AssistantAction | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sendLock = useRef(false);
  const creatingChat = useRef(false);
  const newlyCreatedChat = useRef<string | null>(null);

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
    setMessagesError(null);
    if (!activeId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }
    if (newlyCreatedChat.current === activeId) {
      newlyCreatedChat.current = null;
      setLoadingMessages(false);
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
      .catch(() => {
        if (cancelled) return;
        setMessages([]);
        setMessagesError("Couldn’t load this chat. Retry to recover its messages.");
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
    // mode is stable for the session; only the conversation drives reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, messageLoadAttempt]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, sending, reduceMotion]);

  // ── Conversations: create / rename / delete ──────────────────────────────
  const handleNewChat = async () => {
    if (!userId || !workspaceId || loadingConversations || conversationsError || sending || sendLock.current || creatingChat.current) return;
    setHistoryOpen(false);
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
    creatingChat.current = true;
    try {
      const created = await db.ai.createConversation({
        workspace_id: workspaceId,
        user_id: userId,
        title: "New Chat",
      });
      newlyCreatedChat.current = created.id;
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
    } finally {
      creatingChat.current = false;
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
    if (!text || sendLock.current || creatingChat.current || loadingConversations || loadingMessages || conversationsError || messagesError || !userId || !workspaceId) return;

    sendLock.current = true;
    setSending(true);
    let conversationId = activeId;

    // No conversation yet (e.g. first ever visit) — create a real row first.
    if (!conversationId) {
      try {
        const created = await db.ai.createConversation({
          workspace_id: workspaceId,
          user_id: userId,
          title: "New Chat",
        });
        newlyCreatedChat.current = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveId(created.id);
        conversationId = created.id;
      } catch (err: any) {
        toast({
          title: "Couldn't start a chat",
          description: err?.message ?? "Failed to create a conversation.",
          variant: "destructive",
        });
        sendLock.current = false;
        setSending(false);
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
      sendLock.current = false;
      setSending(false);
    }
  };

  // ── Action execution (only after explicit confirmation) ─────────────────
  const executePendingAction = async (projectId?: string) => {
    const action = pendingAction;
    if (!action || !userId || !workspaceId) return false;
    if (action.action !== "create_task") setPendingAction(null);
    const payload = action.payload;
    try {
      if (action.action === "create_task") {
        if (!projectId) return false;
        await db.tasks.create({
          title: payload.title,
          description: payload.description,
          workspace_id: workspaceId,
          project_id: projectId,
          status: "To Do",
        });
        setPendingAction(null);
        toast({ description: "Task created successfully!" });
      } else if (action.action === "create_reminder") {
        await db.reminders.create({
          workspace_id: workspaceId,
          user_id: userId,
          title: payload.title,
          description: "",
          due_date: payload.due_date || localDateKey(new Date()),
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

  const canCompose = Boolean(workspaceId && userId) && !loadingConversations && !loadingMessages && !conversationsError && !messagesError && !sending;
  const showEmptyState = canCompose && messages.length === 0;
  const openChat = (id: string) => {
    if (sendLock.current) return;
    if (id !== activeId) {
      setMessages([]);
      setLoadingMessages(true);
      setInputValue("");
      setActiveId(id);
    }
    setHistoryOpen(false);
  };

  const historyPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-3 border-b border-border/60 p-4">
        <div className="pr-6 text-sm font-semibold text-foreground">Conversations</div>
        <Button onClick={handleNewChat} disabled={loadingConversations || Boolean(conversationsError) || sending || !userId} className="h-11 w-full justify-start gap-2 rounded-full">
          <Plus className="h-4 w-4" aria-hidden /> New chat
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input aria-label="Search chats" placeholder="Search chats…" value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="h-10 rounded-xl border-border/70 pl-9" />
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <nav aria-label="Conversation history" className="space-y-1 p-2.5">
          {loadingConversations && <div className="space-y-2 p-1" role="status" aria-label="Loading conversations">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-full rounded-xl" />)}
          </div>}
          {!loadingConversations && conversationsError && <div className="space-y-3 p-3">
            <p className="text-sm text-destructive">{conversationsError}</p>
            <Button variant="outline" size="sm" onClick={loadConversations}>Try again</Button>
          </div>}
          {!loadingConversations && !conversationsError && filteredConversations.length === 0 && (
            <p className="px-3 py-4 text-sm leading-relaxed text-muted-foreground">
              {searchQuery.trim() ? "No matching conversations." : "No conversations yet. Your chats will appear here."}
            </p>
          )}
          {!loadingConversations && !conversationsError && filteredConversations.map((chat) => {
            const title = chat.title ?? "New Chat";
            const current = activeId === chat.id;
            const showActions = chatActionsId === chat.id;
            return <div key={chat.id} className={`group min-w-0 rounded-xl border p-0.5 transition-colors ${current ? "border-primary/15 bg-primary/10" : "border-transparent hover:bg-muted/70"}`}>
              <div className="flex min-w-0 items-center gap-0.5">
                <button type="button" aria-current={current ? "true" : undefined} disabled={sending} onClick={() => { setChatActionsId(null); openChat(chat.id); }}
                  className={`flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${current ? "font-medium text-primary" : "text-foreground"}`}>
                  <MessageSquare className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{title}</span>
                </button>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${title}`} aria-expanded={showActions} disabled={sending} className="h-9 w-9 shrink-0 rounded-lg"
                  onClick={() => setChatActionsId(showActions ? null : chat.id)}>
                  <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
                </Button>
              </div>
              {showActions && <div role="group" aria-label={`Chat actions for ${title}`} className="flex flex-wrap gap-1 border-t border-border/60 px-1.5 py-1">
                <Button size="sm" variant="ghost" disabled={sending}
                  onClick={() => { setChatActionsId(null); setHistoryOpen(false); setRenameTarget(chat); setRenameValue(chat.title ?? ""); }}>
                  <Edit2 aria-hidden="true" className="mr-1 h-4 w-4" /> Rename
                </Button>
                <Button size="sm" variant="ghost" disabled={sending} className="text-destructive hover:text-destructive"
                  onClick={() => { setChatActionsId(null); setHistoryOpen(false); setDeleteTarget(chat); }}>
                  <Trash2 aria-hidden="true" className="mr-1 h-4 w-4" /> Delete
                </Button>
              </div>}
            </div>;
          })}
        </nav>
      </ScrollArea>
    </div>
  );

  return (
    <div className="flex h-full min-h-[360px] min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <aside aria-label="Chat history" className="hidden w-60 shrink-0 border-r border-border/60 bg-muted/25 lg:block xl:w-64">
        {historyPanel}
      </aside>
      <section aria-label="AI chat" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border/60 bg-card px-3 py-2.5 sm:gap-3 sm:px-5">
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open chat history" className="h-11 w-11 shrink-0 rounded-full lg:hidden">
                <PanelLeft className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[min(88vw,340px)] overflow-hidden p-0">
              <SheetTitle className="sr-only">Chat history</SheetTitle>
              <SheetDescription className="sr-only">Find, manage, or start conversations with the assistant.</SheetDescription>
              {historyPanel}
            </SheetContent>
          </Sheet>
          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:grid"><Sparkles aria-hidden className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">FlowSync AI Assistant</h1>
            <p className="truncate text-xs text-muted-foreground">{activeConversation?.title && activeConversation.title !== "New Chat" ? activeConversation.title : statusLine}</p>
          </div>
          <Button variant="outline" onClick={handleNewChat} disabled={loadingConversations || Boolean(conversationsError) || sending || !userId} aria-label="Start a new chat" className="h-10 shrink-0 gap-1.5 rounded-full px-2.5 lg:hidden">
            <Plus className="h-4 w-4" aria-hidden /><span className="hidden min-[380px]:inline">New</span>
          </Button>
        </header>

        <ScrollArea className="min-h-0 flex-1 bg-background/60">
          <div className="mx-auto max-w-3xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6">
            {loadingMessages || (loadingConversations && !activeId) ? (
              <div className="space-y-4" role="status" aria-label="Loading messages">
                <Skeleton className="h-10 w-2/3 rounded-2xl" />
                <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
                <Skeleton className="h-10 w-3/5 rounded-2xl" />
              </div>
            ) : messagesError || conversationsError ? (
              <div role="alert" className="space-y-3 rounded-xl border border-border bg-card p-4">
                <p className="text-sm text-foreground">{messagesError ?? "Couldn’t load your chats. Retry to continue."}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => {
                  if (messagesError) setMessageLoadAttempt(attempt => attempt + 1);
                  else void loadConversations();
                }}>Retry loading chat</Button>
              </div>
            ) : (
              <>
                <div role="log" aria-live="polite" aria-relevant="additions text" aria-label="Chat messages" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
                  {messages.map((msg, i) => (
                    <AiMessageBubble key={msg.id ?? `local-${i}`} role={msg.role} content={msg.content} source={msg.role === "assistant" ? msg.source : undefined} />
                  ))}
                </div>

                {sending && (
                  <motion.div initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.16 }}
                    role="status" className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card px-3 py-2 text-xs text-muted-foreground">
                    <Sparkles aria-hidden className="h-3.5 w-3.5 text-primary" /> Preparing an answer…
                  </motion.div>
                )}

                {showEmptyState && (
                  <div className="space-y-4 py-2 sm:space-y-6 sm:py-6">
                    <div className="rounded-2xl border border-primary/15 bg-primary/[0.06] p-4 sm:p-6">
                      <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Bot aria-hidden className="h-5 w-5" /></span>
                      <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Ask about your work</h2>
                      <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-muted-foreground">Find overdue tasks, check upcoming meetings, or see who’s on leave.</p>
                    </div>
                    <AiSuggestionChips suggestions={SUGGESTIONS} onSelect={handleSend} disabled={!canCompose} />
                  </div>
                )}
                <div ref={scrollRef} />
              </>
            )}
          </div>
        </ScrollArea>

        <footer className="shrink-0 border-t border-border/60 bg-card px-3 pb-2.5 pt-2.5 sm:px-5 sm:pb-3">
          <form onSubmit={(event) => { event.preventDefault(); void handleSend(inputValue); }} className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-border bg-background p-1.5 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15">
            <Textarea
              ref={inputRef} rows={1} value={inputValue} onChange={(event) => setInputValue(event.target.value)}
              aria-label="Message FlowSync AI Assistant" placeholder="Ask about your workspace…"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void handleSend(inputValue);
                }
              }}
              className="min-h-11 max-h-28 min-w-0 flex-1 resize-none border-0 bg-transparent px-2.5 py-2.5 text-base shadow-none focus-visible:ring-0"
            />
            <Button type="submit" aria-label="Send to AI Assistant" size="icon" className="h-11 w-11 shrink-0 rounded-xl" disabled={!inputValue.trim() || !canCompose}>
              <Send className="h-4 w-4" aria-hidden />
            </Button>
          </form>
          <p className="mx-auto mt-2 max-w-3xl text-xs leading-snug text-muted-foreground">{footerNote}</p>
        </footer>
      </section>

      {/* Rename — proper Dialog (no window.prompt) */}
      <Dialog open={renameTarget !== null} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
            <DialogDescription>This changes the name shown in your chat history.</DialogDescription>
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
            {pendingAction?.action === "create_task"
              ? <AssistantTaskDestination userId={userId} onConfirm={executePendingAction} />
              : <AlertDialogAction onClick={() => void executePendingAction()}>Confirm</AlertDialogAction>}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

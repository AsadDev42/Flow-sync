import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlarmClock, Bot, Check, Palmtree, Send, Sparkles, Sun, Timer, X } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { db as backendDb } from "@/lib/backend";
import { askAssistant, assistantMode, type AssistantAction } from "@/lib/aiAssistant";
import { localDateKey } from "@/lib/time";
import type { AiChatMessage } from "@/lib/ai";
import AiMessageBubble from "@/components/ai/AiMessageBubble";
import AiSuggestionChips, { type AiSuggestion } from "@/components/ai/AiSuggestionChips";

interface OverlayMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  source?: "local-data" | "model";
  action?: AssistantAction;
  actionState?: "pending" | "confirmed" | "dismissed";
}

const SUGGESTIONS: AiSuggestion[] = [
  { icon: AlarmClock, label: "Show overdue tasks", query: "Show overdue tasks" },
  { icon: Palmtree, label: "Who is on leave today?", query: "Who is on leave today?" },
  { icon: Timer, label: "How much time did I track this week?", query: "How much time did I track this week?" },
  { icon: Sun, label: "What needs my attention today?", query: "What needs my attention today?" },
];

function actionLabel(action: AssistantAction): string {
  const title = action.payload?.title ? `"${action.payload.title}"` : "";
  switch (action.action) {
    case "create_task":
      return `Create task ${title}`.trim();
    case "create_reminder":
      return `Create reminder ${title}`.trim();
    case "schedule_meeting":
      return `Schedule meeting ${title}`.trim();
    default:
      return "Run the proposed action";
  }
}

/**
 * Global ⌘K assistant overlay. Shares the Phase 4i engine (askAssistant)
 * and the same persisted conversation history as the /ai page: on open it
 * loads the user's most recent conversation for the workspace (creating
 * one if none exists) and persists every message through db.ai.
 */
export default function GlobalAIAssistant() {
  const { activeWorkspace } = useWorkspace();
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();
  const mode = assistantMode();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<OverlayMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ⌘K / Ctrl+K toggles the overlay from anywhere; Escape closes it.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // On open, load the shared persisted conversation (most recent for this
  // workspace), creating one titled "New Chat" when none exists yet.
  useEffect(() => {
    if (!isOpen || !activeWorkspace?.id) return;
    let cancelled = false;
    (async () => {
      setLoadingHistory(true);
      try {
        const { data: { user } } = await backendDb.auth.getUser();
        if (!user || cancelled) return;
        setUserId(user.id);
        const conversations = await db.ai.listConversations(user.id, activeWorkspace.id);
        let conversation = conversations[0];
        if (!conversation) {
          conversation = await db.ai.createConversation({
            workspace_id: activeWorkspace.id,
            user_id: user.id,
            title: "New Chat",
          });
        }
        if (cancelled) return;
        setConversationId(conversation.id);
        const stored = await db.ai.listMessages(conversation.id);
        if (cancelled) return;
        setMessages(
          stored.map((m) => ({
            id: m.id,
            role: m.role === "user" ? ("user" as const) : ("assistant" as const),
            content: m.content,
          })),
        );
      } catch {
        // History unavailable — the overlay still opens; sending will
        // surface its own error if the backend stays unreachable.
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeWorkspace?.id]);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    }
  }, [messages, sending, isOpen, reduceMotion]);

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || sending || !activeWorkspace?.id || !userId || !conversationId) return;

    const history: AiChatMessage[] = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { id: `local-user-${Date.now()}`, role: "user", content: text }]);
    setInput("");
    setSending(true);

    // Persist the user's message first; a persistence failure must not
    // block the reply, so it is isolated from the ask below.
    try {
      await db.ai.addMessage({ conversation_id: conversationId, user_id: userId, role: "user", content: text });
    } catch { /* reply still proceeds */ }

    try {
      const reply = await askAssistant(text, { workspaceId: activeWorkspace.id, userId, history });
      setMessages((prev) => [
        ...prev,
        {
          id: `local-assistant-${Date.now()}`,
          role: "assistant",
          content: reply.text,
          source: reply.source,
          action: reply.action,
          actionState: reply.action ? "pending" : undefined,
        },
      ]);
      try {
        await db.ai.addMessage({ conversation_id: conversationId, user_id: userId, role: "assistant", content: reply.text });
      } catch { /* shown in the overlay regardless */ }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-error-${Date.now()}`,
          role: "assistant",
          content: "Sorry — I couldn't answer that just now. Please try again.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const executeAction = async (msg: OverlayMessage) => {
    if (!msg.action || !activeWorkspace?.id || !userId) return;
    const { action, payload } = msg.action;
    try {
      if (action === "create_task") {
        let projectId = payload.project_id;
        if (!projectId) {
          const projects = await db.projects.list(activeWorkspace.id);
          projectId = projects?.[0]?.id;
        }
        await db.tasks.create({
          title: payload.title,
          description: payload.description,
          workspace_id: activeWorkspace.id,
          project_id: projectId,
          status: "To Do",
        });
        toast({ title: "Task created", description: payload.title });
      } else if (action === "create_reminder") {
        await db.reminders.create({
          workspace_id: activeWorkspace.id,
          user_id: userId,
          title: payload.title,
          description: "",
          due_date: payload.due_date || localDateKey(new Date()),
          category: "Personal",
        });
        toast({ title: "Reminder created", description: payload.title });
      } else if (action === "schedule_meeting") {
        const now = new Date();
        await db.calendar.create(
          {
            title: payload.title,
            description: payload.description,
            start_time: payload.start_time || now.toISOString(),
            end_time: payload.end_time || new Date(now.getTime() + 30 * 60000).toISOString(),
            workspace_id: activeWorkspace.id,
            created_by: userId,
          },
          [],
        );
        toast({ title: "Meeting scheduled", description: payload.title });
      } else {
        toast({ title: "Unsupported action", description: "That action can't be run from here.", variant: "destructive" });
        return;
      }
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, actionState: "confirmed" } : m)));
    } catch (e: any) {
      toast({ title: "Action failed", description: e?.message ?? "Could not complete that action.", variant: "destructive" });
    }
  };

  const dismissAction = (msg: OverlayMessage) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, actionState: "dismissed" } : m)));
  };

  const ready = !!conversationId && !!userId && !loadingHistory;

  return (
    <>
      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
          >
            <Button
              onClick={() => setIsOpen(true)}
              className="rounded-full shadow-lg bg-card border border-border hover:border-primary/50 hover:bg-accent transition-all px-6 h-12 text-foreground flex items-center gap-3"
            >
              <Sparkles className="w-4 h-4 text-primary" />
              <span className="font-medium">Ask AI</span>
              <kbd className="hidden sm:inline-flex items-center gap-1 bg-muted px-2 py-0.5 rounded text-[10px] font-mono text-muted-foreground ml-2">
                <span className="text-[12px]">⌘</span> K
              </kbd>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={reduceMotion ? { opacity: 0, x: "-50%" } : { opacity: 0, scale: 0.95, y: -20, x: "-50%" }}
              animate={reduceMotion ? { opacity: 1, x: "-50%" } : { opacity: 1, scale: 1, y: 0, x: "-50%" }}
              exit={reduceMotion ? { opacity: 0, x: "-50%" } : { opacity: 0, scale: 0.95, y: 10, x: "-50%" }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              className="fixed top-[12%] left-1/2 w-[90vw] max-w-[640px] max-h-[76vh] bg-card text-card-foreground rounded-[24px] border border-border shadow-xl z-50 flex flex-col overflow-hidden"
            >
              <div className="p-4 flex items-center gap-3 border-b border-border">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground leading-tight">Flow-sync AI</p>
                  <p className="text-xs text-muted-foreground">
                    {mode === "local-demo" ? "Demo · workspace data" : "Model connected"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsOpen(false)}
                  className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <ScrollArea className="flex-1 min-h-0">
                <div className="p-6 space-y-6">
                  {loadingHistory && messages.length === 0 && (
                    <div className="space-y-2" aria-label="Loading conversation">
                      <div className="h-4 bg-muted rounded animate-pulse w-3/4"></div>
                      <div className="h-4 bg-muted rounded animate-pulse w-full"></div>
                      <div className="h-4 bg-muted rounded animate-pulse w-1/2"></div>
                    </div>
                  )}

                  {!loadingHistory && messages.length === 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground leading-relaxed mb-4">
                        Hi! I answer from this workspace's live data — tasks, leave, time, meetings and reminders. Ask below, or start with a suggestion.
                      </p>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Suggestions</p>
                      <AiSuggestionChips suggestions={SUGGESTIONS} onSelect={(query) => send(query)} disabled={sending || !ready} />
                    </div>
                  )}

                  {messages.map((msg) => (
                    <div key={msg.id}>
                      <AiMessageBubble role={msg.role} content={msg.content} source={msg.source} />
                      {msg.action && msg.actionState === "pending" && (
                        <div className="ml-11 mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2">
                          <span className="text-xs font-medium text-foreground">{actionLabel(msg.action)}</span>
                          <span className="flex-1" />
                          <Button size="sm" className="h-7 text-xs" onClick={() => executeAction(msg)}>
                            <Check className="w-3.5 h-3.5 mr-1" /> Confirm
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => dismissAction(msg)}>
                            Dismiss
                          </Button>
                        </div>
                      )}
                      {msg.action && msg.actionState === "confirmed" && (
                        <p className="ml-11 mt-2 text-xs text-muted-foreground flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 text-primary" /> Done — {actionLabel(msg.action).toLowerCase()}
                        </p>
                      )}
                      {msg.action && msg.actionState === "dismissed" && (
                        <p className="ml-11 mt-2 text-xs text-muted-foreground">Action dismissed.</p>
                      )}
                    </div>
                  ))}

                  {sending && (
                    <div className="flex gap-3" aria-label="Assistant is typing">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border bg-primary/10 text-primary border-primary/20">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div className="flex items-center gap-1.5 py-2">
                        {[0, 1, 2].map((i) => (
                          <motion.span
                            key={i}
                            className="w-1.5 h-1.5 rounded-full bg-muted-foreground"
                            animate={
                              reduceMotion
                                ? { opacity: [0.3, 1, 0.3] }
                                : { y: [0, -3, 0], opacity: [0.4, 1, 0.4] }
                            }
                            transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  <div ref={scrollRef} />
                </div>
              </ScrollArea>

              <div className="p-4 border-t border-border flex items-center gap-2">
                <Input
                  placeholder="Ask AI or type a command..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      send(input);
                    }
                  }}
                  disabled={!ready}
                  className="flex-1 bg-transparent focus-visible:ring-1 focus-visible:ring-primary/40 shadow-none text-base placeholder:text-muted-foreground"
                  autoFocus
                />
                <Button
                  size="icon"
                  onClick={() => send(input)}
                  disabled={!input.trim() || sending || !ready}
                  className="shrink-0 rounded-xl"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

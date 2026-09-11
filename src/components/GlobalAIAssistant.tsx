import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bot, X, Send, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { generateAIResponse } from "@/lib/ai";
import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function GlobalAIAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const { activeWorkspace } = useWorkspace();
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hi! I'm your OneHive AI Assistant. How can I help you today?" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSend = async () => {
    if (!input.trim() || !activeWorkspace) return;
    
    const userMsg = input;
    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setInput("");
    setLoading(true);
    
    try {
      const reply = await generateAIResponse(userMsg, activeWorkspace.id);
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: "I'm sorry, I encountered an error processing your request." }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
          >
            <Button
              onClick={() => setIsOpen(true)}
              className="rounded-full shadow-lg bg-background border border-border hover:border-primary/50 hover:bg-accent/10 transition-all px-6 h-12 text-foreground flex items-center gap-3"
            >
              <Sparkles className="w-4 h-4 text-primary" />
              <span className="font-medium">Ask AI</span>
              <kbd className="hidden sm:inline-flex items-center gap-1 bg-black/5 dark:bg-white/5 px-2 py-0.5 rounded text-[10px] font-mono text-muted-foreground ml-2">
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
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="fixed top-[20%] left-1/2 -translate-x-1/2 w-[90vw] max-w-[640px] bg-card text-card-foreground rounded-[24px] border border-border shadow-xl z-50 flex flex-col overflow-hidden"
            >
              <div className="header-container p-4 flex items-center gap-3 border-b border-border/30">
                <Sparkles className="w-5 h-5 text-primary" />
                <Input 
                  placeholder="Ask AI or type a command..." 
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  className="flex-1 border-0 bg-transparent focus-visible:ring-0 shadow-none text-lg px-0 h-auto font-medium placeholder:text-muted-foreground/50"
                  autoFocus
                />
                <Button variant="ghost" size="icon" onClick={() => setIsOpen(false)} className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-full hover:bg-black/5 dark:hover:bg-white/5">
                  <X className="w-4 h-4" />
                </Button>
              </div>

              {messages.length > 1 && (
                <ScrollArea className="max-h-[400px] p-6">
                  <div className="space-y-6">
                    {messages.slice(1).map((msg, i) => (
                      <div key={i} className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          msg.role === 'assistant' 
                            ? 'bg-primary/10 text-primary border border-primary/20' 
                            : 'bg-secondary/10 text-secondary border border-secondary/20'
                        }`}>
                          {msg.role === 'assistant' ? <Sparkles className="w-4 h-4" /> : 'U'}
                        </div>
                        <div className={`text-sm leading-relaxed max-w-[85%] ${
                          msg.role === 'assistant' 
                            ? 'text-foreground' 
                            : 'text-foreground/80'
                        }`}>
                          {msg.content}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}

              {messages.length === 1 && (
                <div className="p-6">
                  <p className="text-xs font-semibold text-muted-foreground/70 uppercase tracking-wider mb-3">Suggestions</p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { text: "Create project for ABC Client", icon: "🚀" },
                      { text: "Show overdue tasks", icon: "⚠️" },
                      { text: "Find latest proposal", icon: "📄" },
                      { text: "Summarize today's activity", icon: "📝" }
                    ].map((suggestion, i) => (
                      <button 
                        key={i}
                        onClick={() => { setInput(suggestion.text); handleSend(); }}
                        className="text-left px-4 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm text-muted-foreground hover:text-foreground transition-all border border-transparent hover:border-border/50 flex items-center gap-3 group"
                      >
                        <span className="opacity-70 group-hover:opacity-100 transition-opacity">{suggestion.icon}</span>
                        {suggestion.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
